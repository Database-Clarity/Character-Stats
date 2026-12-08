import { describe, expect, it } from 'vitest';
import { expandCurve, type CurveSegment, type Domain } from '../../core';
import {
    boundaryDraft,
    boundaryLimits,
    moveBoundary,
    moveStart,
    removeSegment,
    segmentsSorted,
    sortSegments,
} from './curveBoundaries';

const domain: Domain = [0, 100];
const constant = (From: number, To: number, Value = 1): CurveSegment => ({
    Type: 'Constant',
    From,
    To,
    Value,
});
const linear = (...Points: [number, number][]): CurveSegment => ({ Type: 'Linear', Points });
const expand = (segments: CurveSegment[]) =>
    expandCurve({ Domain: domain, Segments: segments }, domain);

describe('boundary draft', () => {
    const validate = (value: number) => (value > 90 ? 'x must be 1–90' : undefined);

    it('never commits while typing: 55 passes through 5', () => {
        let state = boundaryDraft({ text: null }, { type: 'type', text: '5' }, 60, validate);
        expect(state).toEqual({ text: '5' });
        state = boundaryDraft(state, { type: 'type', text: '55' }, 60, validate);
        expect(state.commit).toBeUndefined();
        expect(boundaryDraft(state, { type: 'commit' }, 60, validate)).toEqual({
            text: null,
            commit: 55,
        });
    });

    it('restores on Escape and keeps invalid drafts without clamping', () => {
        expect(boundaryDraft({ text: '55' }, { type: 'restore' }, 60, validate)).toEqual({
            text: null,
        });
        expect(boundaryDraft({ text: '95' }, { type: 'commit' }, 60, validate)).toEqual({
            text: '95',
            error: 'x must be 1–90',
        });
        expect(boundaryDraft({ text: '5.5' }, { type: 'commit' }, 60, validate).error).toMatch(
            /whole stat value/,
        );
        // Committing the stored value is a no-op.
        expect(boundaryDraft({ text: '60' }, { type: 'commit' }, 60, validate)).toEqual({
            text: null,
        });
    });
});

describe('boundary limits by neighbour type', () => {
    it('lets Constant and Expression neighbours shrink to one stat', () => {
        expect(boundaryLimits(constant(0, 50), constant(51, 100), domain)).toEqual([0, 99]);
        const expression: CurveSegment = { Type: 'Expression', From: 51, To: 100, Expression: 'x' };
        expect(boundaryLimits(constant(0, 50), expression, domain)).toEqual([0, 99]);
    });

    it('keeps two distinct x on a Linear side', () => {
        expect(boundaryLimits(linear([0, 1], [50, 2]), constant(51, 100), domain)).toEqual([1, 99]);
        expect(boundaryLimits(constant(0, 50), linear([51, 1], [100, 2]), domain)).toEqual([0, 98]);
        expect(boundaryLimits(linear([0, 1], [50, 2]), linear([51, 1], [100, 2]), domain)).toEqual([
            1, 98,
        ]);
    });

    it('rejects values outside the limits without changing anything', () => {
        const result = moveBoundary(linear([0, 1], [50, 2]), constant(51, 100), 0, domain);
        expect(result).toEqual({ error: 'x must be 1–99 (Linear needs 2 points)' });
        expect(moveBoundary(constant(0, 50), constant(51, 100), 100, domain)).toEqual({
            error: 'x must be 0–99',
        });
    });
});

describe('moving a boundary', () => {
    it('moves Constant and Expression ends and starts together', () => {
        expect(moveBoundary(constant(0, 50, 1), constant(51, 100, 2), 40, domain)).toEqual({
            left: constant(0, 40, 1),
            right: constant(41, 100, 2),
        });
    });

    it('shrinks a Linear segment by interpolating on its existing line (the curve stays exact)', () => {
        const left = linear([0, 0], [100, 10]);
        const result = moveBoundary(left, undefined, 60, domain);
        expect(result).toEqual({ left: linear([0, 0], [60, 6]) });
        const shrunk = moveBoundary(
            linear([0, 0], [50, 5], [100, 10]),
            constant(101, 101),
            75,
            [0, 101],
        );
        expect('left' in shrunk && shrunk.left).toEqual(linear([0, 0], [50, 5], [75, 7.5]));
        // The shrunk side keeps exactly the values it had.
        const before = expand([linear([0, 0], [100, 10])]).slice(0, 61);
        const after = expandCurve(
            { Domain: [0, 60], Segments: [linear([0, 0], [60, 6])] },
            [0, 60],
        );
        expect(after).toEqual(before);
    });

    it('shrinks the right Linear segment from its start', () => {
        const result = moveBoundary(constant(0, 40, 3), linear([41, 4.1], [100, 10]), 50, domain);
        expect(result).toMatchObject({
            left: constant(0, 50, 3),
            right: linear([51, 5.1], [100, 10]),
        });
    });

    it('grows a Linear segment with a hold point and flags it', () => {
        const result = moveBoundary(linear([0, 0], [60, 6]), constant(61, 100, 9), 70, domain);
        expect(result).toEqual({
            left: linear([0, 0], [60, 6], [70, 6]),
            right: constant(71, 100, 9),
            hold: { side: 'left', x: 70, y: 6, fromX: 60 },
        });
        // The old range keeps its values.
        if ('left' in result)
            expect(
                expandCurve({ Domain: [0, 70], Segments: [result.left] }, [0, 70]).slice(0, 61),
            ).toEqual(
                expandCurve({ Domain: [0, 60], Segments: [linear([0, 0], [60, 6])] }, [0, 60]),
            );
        const right = moveBoundary(constant(0, 60, 1), linear([61, 6], [100, 10]), 50, domain);
        expect(right).toEqual({
            left: constant(0, 50, 1),
            right: linear([51, 6], [61, 6], [100, 10]),
            hold: { side: 'right', x: 51, y: 6, fromX: 61 },
        });
    });

    it('moves a first segment start within the domain', () => {
        expect(moveStart(constant(5, 50), 0, domain)).toEqual({ left: constant(0, 50) });
        expect(moveStart(linear([5, 1], [50, 2]), 50, domain)).toEqual({
            error: 'x must be 0–49 (Linear needs 2 points)',
        });
    });
});

describe('removing and sorting segments', () => {
    it('gives the removed range to the previous segment, or the next for the first', () => {
        expect(removeSegment([constant(0, 40), constant(41, 100, 2)], 1)).toEqual({
            segments: [constant(0, 100)],
        });
        expect(removeSegment([constant(0, 40), linear([41, 1], [100, 2])], 0)).toEqual({
            segments: [linear([0, 1], [41, 1], [100, 2])],
            hold: { segment: 0, x: 0, y: 1, fromX: 41 },
        });
    });

    it('detects unsorted data and sorts only on request', () => {
        const unsorted = [constant(51, 100), constant(0, 50)];
        expect(segmentsSorted(unsorted)).toBe(false);
        expect(sortSegments(unsorted)).toEqual([constant(0, 50), constant(51, 100)]);
        expect(segmentsSorted([constant(0, 50), { Type: 'Bad' }, constant(51, 100)])).toBe(true);
    });
});
