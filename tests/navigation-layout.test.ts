import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

const forms = await readFile(new URL('../src/editor/styles/forms.css', import.meta.url), 'utf8');
const editorStyles = await readFile(new URL('../src/editor/styles.css', import.meta.url), 'utf8');
const base = await readFile(new URL('../src/editor/styles/base.css', import.meta.url), 'utf8');
const overlays = await readFile(
    new URL('../src/editor/styles/overlays.css', import.meta.url),
    'utf8',
);

const rule = (css: string, selector: RegExp) => css.match(selector)?.[1] ?? '';

describe('field outline layout', () => {
    it('keeps a fixed outline rail at XL and wraps long labels instead of truncating them', () => {
        expect(rule(forms, /\.long-page\.has-outline-rail\s*\{([^}]*)\}/)).toContain(
            'grid-template-columns: var(--outline-rail) minmax(0, 1fr)',
        );
        const buttonStyles = rule(forms, /\.outline\s*>\s*button\s*\{([^}]*)\}/);
        expect(buttonStyles).toContain('white-space: normal');
        expect(buttonStyles).toContain('overflow-wrap: anywhere');
        expect(buttonStyles).not.toContain('text-overflow: ellipsis');
    });

    it('opens the outline below XL as a bounded popover over the page', () => {
        const popover = rule(forms, /\.outline-popover\s*\{([^}]*)\}/);
        expect(popover).toContain('position: absolute');
        expect(popover).toContain('max-height: min(60vh, 420px)');
    });
});

describe('zero-jump shell contract', () => {
    it('lays the top bar out on fixed tracks without wrapping', () => {
        const topbar = rule(base, /\.topbar\s*\{([^}]*)\}/);
        expect(topbar).toContain('display: grid');
        expect(topbar).not.toContain('flex-wrap: wrap');
        expect(editorStyles).not.toMatch(/\.topbar\s*\{[^}]*flex-wrap:\s*wrap/);
    });

    it('gives counters a fixed width and marks changed tabs without growing them', () => {
        expect(rule(base, /\.count-badge\s*\{([^}]*)\}/)).toContain(
            'min-inline-size: calc(3ch + 8px)',
        );
        const dot = rule(base, /\.tabs button\[data-changed\]::after\s*\{([^}]*)\}/);
        expect(dot).toContain('position: absolute');
    });

    it('keeps scrollbars from changing pane widths and anchors dialogs to the top', () => {
        expect(rule(base, /\.scroll-pane\s*\{([^}]*)\}/)).toContain('scrollbar-gutter: stable');
        const dialog = rule(overlays, /\ndialog\s*\{([^}]*)\}/);
        expect(dialog).toContain('margin-block: min(12dvh, 96px) auto');
        expect(rule(overlays, /\.picker-results\s*\{([^}]*)\}/)).toContain('block-size:');
    });

    it('uses one geometry per width class and sizes touch targets from one token set', () => {
        expect(editorStyles).toMatch(
            /@media \(max-width: 1279px\)\s*\{\s*:root\s*\{\s*--rail: 64px;/,
        );
        expect(editorStyles).toMatch(/@media \(max-width: 699px\), \(max-height: 500px\)/);
        expect(editorStyles).toMatch(
            /@media \(pointer: coarse\)\s*\{\s*:root\s*\{[^}]*--hit: 36px/,
        );
        expect(editorStyles).toMatch(
            /@media \(pointer: coarse\)[\s\S]*?input,\s*select,\s*textarea\s*\{\s*font-size: 16px/,
        );
    });
});
