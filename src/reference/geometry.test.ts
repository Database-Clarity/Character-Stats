import { describe, expect, it } from 'vitest';
import { dropIndex, popoverSide } from './geometry';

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
    it('opens below, and above only when it does not fit and there is more room', () => {
        expect(popoverSide(500, 600, 700)).toBe('below');
        expect(popoverSide(500, 400, 700)).toBe('above');
        expect(popoverSide(900, 400, 300)).toBe('below');
    });
});
