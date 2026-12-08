import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname);
const sheets = [
    'styles.css',
    ...readdirSync(join(root, 'styles'))
        .filter((name) => name.endsWith('.css'))
        .map((name) => `styles/${name}`),
];
const read = (sheet: string) => readFileSync(join(root, sheet), 'utf8').replace(/\r\n/g, '\n');

/** Lines outside the `:root { … }` blocks of a stylesheet. */
function outsideRoot(css: string): { line: number; text: string }[] {
    const result: { line: number; text: string }[] = [];
    let inRoot = false;
    css.split('\n').forEach((text, index) => {
        if (text.startsWith(':root')) inRoot = true;
        if (!inRoot) result.push({ line: index + 1, text });
        else if (text.startsWith('}')) inRoot = false;
    });
    return result;
}

/** The declarations of the first rule whose selector list is exactly `selector`. */
function rule(css: string, selector: string): string {
    const start = css.indexOf(`}\n${selector} {`);
    if (start < 0) return '';
    return css.slice(start, css.indexOf('}', start + 1) + 1);
}

describe('editor design tokens', () => {
    it.each(sheets)('%s uses tokens instead of raw hex colours outside :root', (sheet) => {
        const raw = outsideRoot(read(sheet)).filter(({ text }) => /#[0-9a-f]{3,8}\b/i.test(text));
        expect(raw).toEqual([]);
    });

    it('keeps editable controls on --line-control and buttons off it', () => {
        const base = read('styles/base.css');
        const button = rule(base, 'button');
        expect(button).toContain('var(--line-strong)');
        expect(button).not.toContain('--line-control');
        expect(rule(base, 'input,\ntextarea,\nselect')).toContain('var(--line-control)');
    });
});
