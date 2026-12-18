import { describe, expect, it } from 'vitest';
import { activeOutline, outlineTop } from './outlineSpy';

describe('outline scroll-spy', () => {
    it('returns -1 for an empty outline', () => {
        expect(activeOutline([], 100, false)).toBe(-1);
        expect(activeOutline([], 100, true)).toBe(-1);
    });

    it('returns the first section when every section starts below the reading line', () => {
        expect(activeOutline([200, 400, 600], 24, false)).toBe(0);
    });

    it('returns the last section whose top is at or above the reading line', () => {
        const tops = [0, 300, 600, 900];
        expect(activeOutline(tops, 24, false)).toBe(0);
        expect(activeOutline(tops, 299, false)).toBe(0);
        expect(activeOutline(tops, 300, false)).toBe(1);
        expect(activeOutline(tops, 650, false)).toBe(2);
        expect(activeOutline(tops, 5000, false)).toBe(3);
    });

    it('handles sections scrolled above the viewport (negative tops)', () => {
        expect(activeOutline([-900, -400, 10, 500], 24, false)).toBe(2);
        expect(activeOutline([-900, -400, 30, 500], 24, false)).toBe(1);
    });

    it('selects the last section at the end of the page, even when it starts below the line', () => {
        expect(activeOutline([-900, -400, 200, 260], 24, true)).toBe(3);
        expect(activeOutline([0], 24, true)).toBe(0);
    });

    it('resolves sections that share a row to the first of them', () => {
        // A two-column sheet: sections 1 and 2 start on the same row.
        const tops = [-300, 10, 10.5, 400];
        expect(activeOutline(tops, 24, false)).toBe(1);
        expect(activeOutline([-300, 10, 11, 12, 400], 24, false)).toBe(1);
        expect(activeOutline([0, 0], 24, false)).toBe(0);
    });

    it('does not merge sections more than a pixel apart', () => {
        expect(activeOutline([-300, 10, 13, 400], 24, false)).toBe(2);
    });

    it('resolves a shared final row to its first section at the end of the page', () => {
        // A two-column sheet whose last row holds sections 2 and 3.
        expect(activeOutline([-900, -400, 200, 200.5], 24, true)).toBe(2);
        expect(activeOutline([-900, 200, 200, 201], 24, true)).toBe(1);
        expect(activeOutline([-900, -400, 200, 205], 24, true)).toBe(3);
    });

    it('keeps collapsed-sheet entries from claiming the top of the page', () => {
        // Sections 1-3 sit in a collapsed sheet whose summary is at 500: all three report 500.
        const tops = [-300, 500, 500, 500, 700];
        expect(activeOutline(tops, 24, false)).toBe(0);
        expect(activeOutline(tops, 600, false)).toBe(1);
    });
});

/** A minimal stand-in for a DOM element: a tag, an optional `open` flag and a top. */
interface FakeNode {
    tagName: string;
    open?: boolean;
    parentElement: FakeNode | null;
    getBoundingClientRect(): { top: number };
}
const node = (tagName: string, top: number, parent: FakeNode | null, open?: boolean): FakeNode => ({
    tagName,
    ...(open === undefined ? {} : { open }),
    parentElement: parent,
    getBoundingClientRect: () => ({ top }),
});
const measure = (section: FakeNode) => outlineTop(section as unknown as Element);

describe('outline section tops', () => {
    it('measures a section that is not inside a closed disclosure directly', () => {
        const page = node('DIV', 0, null);
        expect(measure(node('DIV', 120, page))).toBe(120);
        const openSheet = node('DETAILS', 80, page, true);
        expect(measure(node('DIV', 140, node('DIV', 0, openSheet)))).toBe(140);
    });

    it('measures the closed sheet instead of a hidden section inside it', () => {
        const page = node('DIV', 0, null);
        const sheet = node('DETAILS', 480, page, false);
        expect(measure(node('DIV', 0, node('DIV', 0, sheet)))).toBe(480);
    });

    it('measures the outermost closed disclosure when they nest', () => {
        const page = node('DIV', 0, null);
        const outer = node('DETAILS', 300, page, false);
        const inner = node('DETAILS', 0, node('DIV', 0, outer), false);
        expect(measure(node('DIV', 0, inner))).toBe(300);
    });
});
