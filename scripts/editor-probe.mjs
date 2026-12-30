#!/usr/bin/env node
/**
 * Editor round-trip and layout probe (V2 / V1), run against a dev server with local dev data:
 *
 *   npm run dev -- --port 5190 --strictPort
 *   node scripts/editor-probe.mjs --base http://localhost:5190/editor/ [--viewports xl,l,m,s390,s360,s320] [--screenshots <dir>]
 *
 * For every viewport it opens every stat, every tab and every item (stepping with the editor
 * header's Next item button), every group editor and the context panel, then asserts:
 *   - V2: rendering never writes, so the Changes count is still 0;
 *   - V1: no input clips its stored value (scrollWidth > clientWidth);
 *   - no horizontal page scroll, no console errors or warnings;
 *   - on touch viewports, controls meet their role-specific size thresholds;
 *   - every stat button shows its icon (at least 14×14px), and from 360px wide every stat button
 *     sits inside the stat strip with its whole label (no "Movemer");
 *   - item names, types, resolved identities, titles and context summaries wrap without clipping;
 *   - plot settings and help notes stay within their visible bounds;
 *   - the outline, item menus and selector choices open whole and on screen, and on touch a tap on
 *     a selector opens its sheet without choosing anything or raising the keyboard.
 * `--screenshots <dir>` saves one PNG per viewport, stat and tab (with its first item open) for a
 * visual pass afterwards.
 * Playwright is not a project dependency: install it anywhere and point PLAYWRIGHT_DIR at the
 * folder that holds its node_modules (or have it resolvable from here). Set CHROMIUM_PATH to use
 * an already downloaded Chromium build. Exits 1 when any check fails.
 */
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = Object.fromEntries(
    process.argv
        .slice(2)
        .flatMap((arg, index, all) =>
            arg.startsWith('--') ? [[arg.slice(2), all[index + 1] ?? '']] : [],
        ),
);
const base = args.base || 'http://localhost:5190/editor/';
const VIEWPORTS = {
    wide: { width: 1906, height: 1006, touch: false },
    xl: { width: 1440, height: 900, touch: false },
    l: { width: 1024, height: 768, touch: false },
    m: { width: 820, height: 1180, touch: true },
    s430: { width: 430, height: 932, touch: true },
    s412: { width: 412, height: 915, touch: true },
    s390: { width: 390, height: 844, touch: true },
    s360: { width: 360, height: 780, touch: true },
    s320: { width: 320, height: 640, touch: true },
};
const names = (args.viewports || 'xl,l,m,s390,s360,s320').split(',');
const screenshots = args.screenshots || '';
if (screenshots) mkdirSync(screenshots, { recursive: true });
const fileSafe = (text) =>
    text
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase();

const require = createRequire(
    process.env.PLAYWRIGHT_DIR
        ? pathToFileURL(`${process.env.PLAYWRIGHT_DIR.replace(/[\\/]$/, '')}/`).href
        : import.meta.url,
);
const { chromium } = require('playwright');

const failures = [];
const fail = (viewport, where, message) => failures.push({ viewport, where, message });

async function checks(page, viewport, where, touch) {
    const result = await page.evaluate((touch) => {
        const doc = document.documentElement;
        const visible = (element) =>
            !!element &&
            element.getClientRects().length > 0 &&
            getComputedStyle(element).visibility !== 'hidden' &&
            !element.closest('[hidden], .sr-only');
        const text = (element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();
        const cut = (element, slack = 2) => element.scrollWidth > element.clientWidth + slack;
        // Stat strip: every button shows its icon; from 360px every button and label fits whole.
        const stats = [];
        const sidebar = document.querySelector('.sidebar');
        const strip = sidebar?.getBoundingClientRect();
        for (const button of document.querySelectorAll('.sidebar > button[data-stat-name]')) {
            if (!visible(button)) continue;
            const name = button.dataset.statName;
            const icon = [...button.querySelectorAll('img, svg, .stat-icon')].find(
                (element) => getComputedStyle(element).display !== 'none',
            );
            const iconBox = icon?.getBoundingClientRect();
            if (!icon || !visible(icon) || iconBox.width < 14 || iconBox.height < 14)
                stats.push(
                    `stat ${name} has no visible icon${iconBox ? ` (${Math.round(iconBox.width)}×${Math.round(iconBox.height)})` : ''}`,
                );
            if (window.innerWidth < 360 || !strip) continue;
            const box = button.getBoundingClientRect();
            if (box.right > strip.right + 1 || box.left < strip.left - 1)
                stats.push(`stat ${name} is clipped by the stat strip`);
            const label = button.querySelector('.stat-label') ?? button.querySelector('span');
            if (label && visible(label)) {
                const labelBox = label.getBoundingClientRect();
                if (
                    cut(label, 0) ||
                    labelBox.right > box.right + 0.5 ||
                    labelBox.left < box.left - 0.5
                )
                    stats.push(
                        `stat label "${text(label)}" is cut (${label.scrollWidth}px in ${label.clientWidth}px)`,
                    );
            }
        }
        // The end of an ability name often identifies its subclass.
        const truncated = [];
        for (const element of document.querySelectorAll(
            '.row-identity-name, .row-identity-type, .hash-identity-slot .identity-text > span, ' +
                '.editor-title .identity-text > span, .editor-title > strong, .editor-header .context-summary-text',
        )) {
            if (!visible(element) || !element.clientWidth) continue;
            if (cut(element) || element.scrollHeight > element.clientHeight + 2)
                truncated.push(`${element.className} "${text(element)}" is clipped`);
        }
        // Clipped icons: no image inside .identity-icon / .hash-identity may overflow its container.
        for (const icon of document.querySelectorAll('.hash-identity .identity-icon')) {
            if (!visible(icon)) continue;
            const img = icon.querySelector('img, svg');
            if (!img || !visible(img)) continue;
            const hostBox = icon.getBoundingClientRect();
            const imgBox = img.getBoundingClientRect();
            const parentBox = icon.closest('.hash-identity')?.getBoundingClientRect();
            if (
                imgBox.top < hostBox.top - 1 ||
                imgBox.bottom > hostBox.bottom + 1 ||
                imgBox.left < hostBox.left - 1 ||
                imgBox.right > hostBox.right + 1 ||
                (parentBox &&
                    (imgBox.top < parentBox.top - 1 || imgBox.bottom > parentBox.bottom + 1))
            ) {
                truncated.push(
                    `clipped identity icon (${Math.round(imgBox.width)}×${Math.round(imgBox.height)} in ${Math.round(hostBox.width)}×${Math.round(hostBox.height)})`,
                );
            }
        }
        const workspace = document.querySelector('.workspace');
        const clipped = [];
        for (const input of document.querySelectorAll(
            'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden])',
        )) {
            if (!input.getClientRects().length || !input.value) continue;
            if (getComputedStyle(input).visibility === 'hidden') continue;
            if (input.scrollWidth > input.clientWidth + 1)
                clipped.push(`${input.getAttribute('aria-label') ?? input.id} = ${input.value}`);
        }
        // A select has no scrollWidth for its text: measure the chosen option ("Expressior").
        const measure = document.createElement('canvas').getContext('2d');
        for (const select of document.querySelectorAll('select')) {
            const option = select.selectedOptions[0];
            if (!visible(select) || !option?.text) continue;
            const style = getComputedStyle(select);
            measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
            const needed =
                measure.measureText(option.text).width +
                parseFloat(style.paddingLeft) +
                parseFloat(style.paddingRight) +
                16;
            if (needed > select.clientWidth + 1)
                clipped.push(
                    `${select.getAttribute('aria-label') ?? select.id} = ${option.text} (select ${select.clientWidth}px)`,
                );
        }
        const small = [];
        if (touch)
            for (const element of document.querySelectorAll(
                'button, select, summary, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), [role=menuitem]',
            )) {
                if (!element.getClientRects().length) continue;
                const style = getComputedStyle(element);
                if (style.visibility === 'hidden' || element.closest('.sr-only, [hidden]'))
                    continue;
                const box = element.getBoundingClientRect();
                // Off-screen skip links and inline help glyphs (44px padding hit area) are fine.
                if (box.right < 0 || box.bottom < 0) continue;
                // Issue text in a fixed meta or status line is a full-width line of text, not a
                // control row; the issue is also in the Validation list.
                if (
                    element.classList.contains('status-text-button') &&
                    element.closest('.field-meta, .curve-status, .text-entry-footer')
                )
                    continue;
                const hit = element.classList.contains('field-help')
                    ? box.width + 28
                    : Math.min(box.width, box.height);
                const minHit =
                    element.closest('.reference-chip') ||
                    element.classList.contains('context-summary')
                        ? 27.5
                        : 31.5;
                if (hit < minHit)
                    small.push(
                        `${element.tagName.toLowerCase()}.${String(element.className).split(' ')[0]} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 24)}" ${Math.round(box.width)}×${Math.round(box.height)}`,
                    );
            }
        const changes = document.querySelector('[aria-label^="Changes: "]');
        return {
            overflow: Math.max(
                doc.scrollWidth - doc.clientWidth,
                workspace ? workspace.scrollWidth - workspace.clientWidth : 0,
            ),
            clipped,
            small,
            stats,
            truncated,
            changes: Number(changes?.getAttribute('aria-label')?.replace('Changes: ', '') ?? NaN),
        };
    }, touch);
    if (result.overflow > 0) fail(viewport, where, `horizontal overflow ${result.overflow}px`);
    for (const value of result.clipped) fail(viewport, where, `clipped value ${value}`);
    for (const target of [...new Set(result.small)].slice(0, 5))
        fail(viewport, where, `small target ${target}`);
    for (const problem of result.stats) fail(viewport, where, problem);
    for (const problem of result.truncated) fail(viewport, where, problem);
    if (result.changes !== 0) fail(viewport, where, `Changes is ${result.changes}, expected 0`);
}

/** The popup must be on screen in full and on top, not clipped by a pane or under a bar. */
async function wholePopup(page, viewport, where, popup) {
    if (!(await popup.isVisible().catch(() => false))) return fail(viewport, where, 'did not open');
    // Sheets slide in.
    await page.waitForTimeout(250);
    const problem = await popup.evaluate((element) => {
        const box = element.getBoundingClientRect();
        if (
            box.left < 0 ||
            box.top < 0 ||
            box.right > innerWidth + 1 ||
            box.bottom > innerHeight + 1
        )
            return `runs off screen (${[box.left, box.top, box.right, box.bottom].map(Math.round)})`;
        const corners = [
            [box.left + 14, box.top + 14],
            [box.right - 14, box.bottom - 8],
        ];
        return corners.every(([x, y]) => element.contains(document.elementFromPoint(x, y)))
            ? undefined
            : 'is clipped or covered';
    });
    if (problem) fail(viewport, where, problem);
}

async function popups(page, name, touch) {
    const press = (locator) => (touch ? locator.tap() : locator.click());
    const outline = page.locator('.outline-trigger:visible');
    if (await outline.count()) {
        await press(outline);
        const popup = page.locator('.outline-sheet, .outline-popover:not([hidden])').first();
        await page.waitForTimeout(100);
        await wholePopup(page, name, 'Outline', popup);
        await page.keyboard.press('Escape');
    }
    await page.locator('.sidebar > button[data-stat-name="Class"]').click();
    await page.locator('.tabs button', { hasText: 'Overrides' }).first().click();
    const menu = page.locator('.menu-popup, .action-sheet').first();
    await press(
        page.locator('.item-row .menu-trigger:visible, .entity-list .menu-trigger:visible').first(),
    );
    await page.waitForTimeout(100);
    await wholePopup(page, name, 'Item menu', menu);
    await page.keyboard.press('Escape');
    await page.locator('.row-select').first().click();
    const selector = page.locator('.selector-combobox > input:visible').first();
    await selector.scrollIntoViewIfNeeded();
    const before = await selector.inputValue();
    await press(selector);
    await page.waitForTimeout(100);
    const choices = page.locator(touch ? '.selector-sheet' : '.selector-listbox').first();
    await wholePopup(page, name, 'Selector', choices);
    if (touch && (await choices.count())) {
        const state = await page.evaluate(() => {
            const body = document.querySelector('.selector-sheet .sheet-body');
            const chosen = body?.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
            const box = body?.getBoundingClientRect();
            return {
                typing: document.activeElement?.matches('input, textarea') ?? false,
                chosen: !!chosen && chosen.top >= box.top - 1 && chosen.bottom <= box.bottom + 1,
            };
        });
        if (state.typing) fail(name, 'Selector', 'opening the choices raised the keyboard');
        if (!state.chosen) fail(name, 'Selector', 'the current choice is not in view');
    }
    await page.keyboard.press('Escape');
    if ((await selector.inputValue()) !== before)
        fail(
            name,
            'Selector',
            `opening it changed "${before}" to "${await selector.inputValue()}"`,
        );
    const back = page.locator('.list-back:visible');
    if (await back.count()) await back.first().click();
}

const shot = (page, label) =>
    page.screenshot({ path: join(screenshots, `${fileSafe(label)}.png`) });

const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
);
const summary = {};
for (const name of names) {
    const viewport = VIEWPORTS[name];
    if (!viewport) throw new Error(`Unknown viewport ${name}`);
    const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        hasTouch: viewport.touch,
        isMobile: viewport.touch && viewport.width < 700,
    });
    const page = await context.newPage();
    const consoleMessages = [];
    page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type()))
            consoleMessages.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', (error) => consoleMessages.push(`pageerror: ${error.message}`));
    await page.goto(base);
    await page.getByRole('button', { name: 'Use local dev data' }).click();
    const skip = page.getByRole('button', { name: 'Continue without restoring' });
    if (await skip.isVisible({ timeout: 1500 }).catch(() => false)) await skip.click();
    await page.waitForSelector('.sidebar > button[data-stat-name]');
    // The first manifest load blocks editing; wait for it (or continue without it on errors).
    await page.waitForFunction(
        () =>
            !!document.querySelector(
                '.manifest-status.ready, .manifest-status.error, .manifest-status.disabled',
            ) ||
            [...document.querySelectorAll('button')].some((button) =>
                button.textContent?.includes('Continue without manifest'),
            ),
        null,
        { timeout: 120000 },
    );
    const withoutManifest = page.getByRole('button', { name: 'Continue without manifest' });
    if (await withoutManifest.isVisible().catch(() => false)) await withoutManifest.click();
    // The closed chart passed checks even when View opened behind the outline rail.
    const plot = page.locator('.curve-plot-col').first();
    const view = plot.getByRole('button', { name: /plot view settings/ });
    await view.click();
    const panel = plot.locator('.plot-view-panel');
    await panel.waitFor();
    const clippedSettings = await plot.evaluate((column) => {
        const bounds = column.getBoundingClientRect();
        return [...column.querySelectorAll('.plot-bar, .plot-controls, button, input')]
            .filter((element) => {
                const box = element.getBoundingClientRect();
                return box.width && (box.left < bounds.left - 1 || box.right > bounds.right + 1);
            })
            .map((element) => element.getAttribute('aria-label') || element.textContent);
    });
    if (clippedSettings.length) fail(name, 'Plot settings', clippedSettings.join(', '));
    if (screenshots) await shot(page, `${name}-plot-settings`);
    await view.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    const help = page.locator('.curve .field-help').first();
    await help.click();
    const note = page.locator('.field-help-popover:visible').first();
    await note.waitFor();
    const readable = await note.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return (
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.top >= 0 &&
            box.bottom <= innerHeight &&
            element.contains(document.elementFromPoint(box.left + 5, box.top + 5))
        );
    });
    if (!readable) fail(name, 'Field help', 'Note is clipped or obscured');
    await help.press('Escape');
    await note.waitFor({ state: 'hidden' });
    await popups(page, name, viewport.touch);
    let visited = 0;
    const stats = await page.$$eval('.sidebar > button[data-stat-name]', (buttons) =>
        buttons.map((button) => button.dataset.statName),
    );
    for (const stat of stats) {
        await page.locator(`.sidebar > button[data-stat-name="${stat}"]`).click();
        await page.waitForTimeout(150);
        const tabs = await page.$$eval('.tabs button', (buttons) =>
            buttons.map((button) => button.textContent.trim()),
        );
        for (const tab of tabs) {
            if (process.env.PROBE_VERBOSE) console.error(`${name} ${stat} › ${tab}`);
            await page.locator('.tabs button', { hasText: tab }).first().click();
            await page.waitForTimeout(150);
            await checks(page, name, `${stat} › ${tab}`, viewport.touch);
            if (screenshots) await shot(page, `${name}-${stat}-${tab}`);
            visited++;
            const first = page.locator('.row-select').first();
            if (!(await first.count())) continue;
            await first.click();
            await page.waitForTimeout(120);
            if (screenshots) await shot(page, `${name}-${stat}-${tab}-item`);
            for (let step = 0; step < 400; step++) {
                const where = `${stat} › ${tab} › ${await page
                    .locator('.editor-title')
                    .first()
                    .innerText()
                    .catch(() => '?')}`;
                await checks(page, name, where.replace(/\s+/g, ' '), viewport.touch);
                visited++;
                const next = page.getByRole('button', { name: 'Next item' }).first();
                if (!(await next.count()) || (await next.isDisabled())) break;
                await next.click();
                await page.waitForTimeout(80);
            }
            // Group editors (grouped lists only).
            const back = page.locator('.list-back:visible');
            if (await back.count()) await back.first().click();
            const edits = page.locator('.cooldown-group-edit:visible');
            const groupCount = Math.min(await edits.count(), 3);
            for (let index = 0; index < groupCount; index++) {
                await page.locator('.cooldown-group-edit:visible').nth(index).click();
                await page.waitForTimeout(120);
                await checks(page, name, `${stat} › ${tab} › group ${index + 1}`, viewport.touch);
                visited++;
                if (await back.count()) await back.first().click();
            }
        }
    }
    for (const message of consoleMessages) fail(name, 'console', message);
    summary[name] = { visited };
    await context.close();
}
await browser.close();
console.log(JSON.stringify({ summary, failures: failures.length }, null, 2));
// One line per distinct problem: count, first location and the message.
const kinds = new Map();
for (const { viewport, where, message } of failures) {
    const key = `${viewport} · ${message}`;
    const entry = kinds.get(key) ?? { count: 0, first: where };
    entry.count++;
    kinds.set(key, entry);
}
for (const [key, { count, first }] of kinds) console.log(`FAIL ×${count} ${key} (first: ${first})`);
process.exitCode = failures.length ? 1 : 0;
