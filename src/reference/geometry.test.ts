import { describe, expect, it } from 'vitest';
import { dropIndex, placePopover } from './geometry';

describe('dragging a line', () => {
    const boxes = [0, 40, 80, 120].map((top) => ({ top, height: 40 }));

    it('lands past every line whose middle it crosses', () => {
        expect(dropIndex(boxes, 1, 0)).toBe(1);
        expect(dropIndex(boxes, 1, 15)).toBe(1);
        expect(dropIndex(boxes, 1, 25)).toBe(2);
        expect(dropIndex(boxes, 1, 500)).toBe(3);
        expect(dropIndex(boxes, 2, -25)).toBe(1);
        expect(dropIndex(boxes, 2, -500)).toBe(0);
    });
});

describe('placing a tooltip', () => {
    it('uses the fewest columns that fit below, then above', () => {
        expect(placePopover([300, 200], 400, 800)).toEqual({ columns: 1, side: 'below' });
        expect(placePopover([700, 380, 300], 400, 800)).toEqual({ columns: 2, side: 'below' });
        expect(placePopover([700, 500], 400, 800)).toEqual({ columns: 1, side: 'above' });
    });

    it('takes the roomier side, as short as possible, when it fits nowhere', () => {
        expect(placePopover([900, 600], 300, 500)).toEqual({ columns: 2, side: 'above' });
    });
});
