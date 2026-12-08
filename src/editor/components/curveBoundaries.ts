import type { CurveSegment, Domain } from '../../core';
import { isEditableSegment, segmentBounds } from './curveValuesConversion';

type Point = [number, number];

/** A point copied from a neighbour when a Linear segment grows: the editor asks to verify it. */
export interface HoldPoint {
    /** The new end x of the grown segment. */
    x: number;
    y: number;
    /** The x the value was copied from (the old end of the segment). */
    fromX: number;
}

export type BoundaryResult =
    | { left: CurveSegment; right?: CurveSegment; hold?: HoldPoint & { side: 'left' | 'right' } }
    | { error: string };

/** Trims float noise from an interpolated value (curves round to at most 12 digits on expansion). */
const clean = (value: number) => Number(value.toPrecision(15));

/** The y of a sorted Linear polyline at `x` (an existing point, or interpolated on its line). */
function linearAt(points: readonly Point[], x: number): number {
    const index = points.findIndex((point) => point[0] >= x);
    if (index < 0) return points.at(-1)![1];
    const point = points[index]!;
    if (point[0] === x || index === 0) return point[1];
    const previous = points[index - 1]!;
    const progress = (x - previous[0]) / (point[0] - previous[0]);
    return clean((1 - progress) * previous[1] + progress * point[1]);
}

/** Moves a segment's end to `to` (inclusive). Linear shrinks by interpolation, grows by a hold point. */
function withEnd(segment: CurveSegment, to: number): { segment: CurveSegment; hold?: HoldPoint } {
    if (segment.Type !== 'Linear') return { segment: { ...segment, To: to } };
    const points = segment.Points;
    const last = points.at(-1)!;
    if (to === last[0]) return { segment };
    if (to < last[0]) {
        const kept = points.filter(([x]) => x < to);
        return { segment: { ...segment, Points: [...kept, [to, linearAt(points, to)]] } };
    }
    // Growing: keep the old end as an interior point and hold its value to the new end.
    return {
        segment: { ...segment, Points: [...points, [to, last[1]]] },
        hold: { x: to, y: last[1], fromX: last[0] },
    };
}

/** Moves a segment's start to `from` (inclusive), with the same rules as `withEnd`. */
function withStart(
    segment: CurveSegment,
    from: number,
): { segment: CurveSegment; hold?: HoldPoint } {
    if (segment.Type !== 'Linear') return { segment: { ...segment, From: from } };
    const points = segment.Points;
    const first = points[0]!;
    if (from === first[0]) return { segment };
    if (from > first[0]) {
        const kept = points.filter(([x]) => x > from);
        return { segment: { ...segment, Points: [[from, linearAt(points, from)], ...kept] } };
    }
    return {
        segment: { ...segment, Points: [[from, first[1]], ...points] },
        hold: { x: from, y: first[1], fromX: first[0] },
    };
}

/**
 * Valid values for the boundary after `left` (its last stat value, inclusive). A Linear segment
 * needs two distinct x, so it keeps at least one step on each side. `right` is the next segment
 * when the two are contiguous; without it the end is limited by the curve domain.
 */
export function boundaryLimits(
    left: CurveSegment,
    right: CurveSegment | undefined,
    domain: Domain,
): [number, number] | undefined {
    const leftBounds = segmentBounds(left);
    if (!leftBounds) return undefined;
    const min = leftBounds[0] + (left.Type === 'Linear' ? 1 : 0);
    if (!right) return [min, domain[1]];
    const rightBounds = segmentBounds(right);
    if (!rightBounds) return undefined;
    return [min, rightBounds[1] - 1 - (right.Type === 'Linear' ? 1 : 0)];
}

/** Limits message, shown for out-of-range drafts (they are never clamped). */
export function boundaryLimitMessage(
    limits: [number, number],
    left: CurveSegment,
    right?: CurveSegment,
): string {
    const linear = left.Type === 'Linear' || right?.Type === 'Linear';
    return `x must be ${limits[0]}–${limits[1]}${linear ? ' (Linear needs 2 points)' : ''}`;
}

/**
 * Commits a new end for `left` (and so a new start for a contiguous `right`). Out-of-range or
 * non-integer values return an error and change nothing.
 */
export function moveBoundary(
    left: CurveSegment,
    right: CurveSegment | undefined,
    to: number,
    domain: Domain,
): BoundaryResult {
    const limits = boundaryLimits(left, right, domain);
    if (!limits) return { error: 'Fix this segment before moving its boundary' };
    if (!Number.isSafeInteger(to) || to < limits[0] || to > limits[1])
        return { error: boundaryLimitMessage(limits, left, right) };
    const end = withEnd(left, to);
    if (!right)
        return { left: end.segment, ...(end.hold ? { hold: { ...end.hold, side: 'left' } } : {}) };
    const start = withStart(right, to + 1);
    const hold = end.hold
        ? { ...end.hold, side: 'left' as const }
        : start.hold
          ? { ...start.hold, side: 'right' as const }
          : undefined;
    return { left: end.segment, right: start.segment, ...(hold ? { hold } : {}) };
}

/**
 * Moves the start of a segment that has no contiguous segment on its left (the first segment, or
 * one after a gap). Limited by the curve domain and the segment's own end.
 */
export function moveStart(segment: CurveSegment, from: number, domain: Domain): BoundaryResult {
    const bounds = segmentBounds(segment);
    if (!bounds) return { error: 'Fix this segment before moving its start' };
    const max = bounds[1] - (segment.Type === 'Linear' ? 1 : 0);
    if (!Number.isSafeInteger(from) || from < domain[0] || from > max)
        return {
            error: `x must be ${domain[0]}–${max}${segment.Type === 'Linear' ? ' (Linear needs 2 points)' : ''}`,
        };
    const start = withStart(segment, from);
    return {
        left: start.segment,
        ...(start.hold ? { hold: { ...start.hold, side: 'left' } } : {}),
    };
}

/**
 * Removes segment `index` and gives its range to the previous segment (or to the next one when it
 * is the first), using the grow rules, so coverage never gets a gap.
 */
export function removeSegment(
    segments: readonly unknown[],
    index: number,
): { segments: unknown[]; hold?: HoldPoint & { segment: number } } {
    const at = (i: number) => {
        const segment = segments[i];
        return isEditableSegment(segment) ? segment : undefined;
    };
    const removed = at(index);
    const bounds = removed && segmentBounds(removed);
    const next = segments.filter((_, i) => i !== index);
    if (!bounds) return { segments: next };
    const previous = index > 0 ? at(index - 1) : undefined;
    const previousBounds = previous && segmentBounds(previous);
    if (previous && previousBounds && previousBounds[1] + 1 === bounds[0]) {
        const grown = withEnd(previous, bounds[1]);
        next[index - 1] = grown.segment;
        return {
            segments: next,
            ...(grown.hold ? { hold: { ...grown.hold, segment: index - 1 } } : {}),
        };
    }
    const following = at(index + 1);
    const followingBounds = following && segmentBounds(following);
    if (index === 0 && following && followingBounds && bounds[1] + 1 === followingBounds[0]) {
        const grown = withStart(following, bounds[0]);
        next[0] = grown.segment;
        return { segments: next, ...(grown.hold ? { hold: { ...grown.hold, segment: 0 } } : {}) };
    }
    return { segments: next };
}

/** True when the segments are in ascending order of their start (unsorted data is never sorted on load). */
export function segmentsSorted(segments: readonly unknown[]): boolean {
    let previous = -Infinity;
    for (const segment of segments) {
        const bounds = isEditableSegment(segment) ? segmentBounds(segment) : undefined;
        if (!bounds) continue;
        if (bounds[0] < previous) return false;
        previous = bounds[0];
    }
    return true;
}

/** The segments in ascending order of their start (the explicit "Sort segments" action). */
export function sortSegments(segments: readonly unknown[]): unknown[] {
    const start = (segment: unknown) =>
        (isEditableSegment(segment) ? segmentBounds(segment)?.[0] : undefined) ?? Infinity;
    return [...segments].sort((a, b) => start(a) - start(b));
}

/**
 * The boundary input's text model: typing only changes the draft, and only Enter, Tab or blur
 * commit it (`commit` is set). Escape restores the stored value. A draft that is not a whole
 * number or is out of range stays a draft with an error and is never clamped.
 */
export interface BoundaryDraft {
    text: string | null;
    error?: string;
}
export type BoundaryEvent =
    { type: 'type'; text: string } | { type: 'commit' } | { type: 'restore' };

export function boundaryDraft(
    state: BoundaryDraft,
    event: BoundaryEvent,
    stored: number,
    validate: (value: number) => string | undefined,
): BoundaryDraft & { commit?: number } {
    if (event.type === 'type') return { text: event.text };
    if (event.type === 'restore' || state.text === null) return { text: null };
    const text = state.text.trim();
    const value = Number(text);
    if (text === '' || !/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(value))
        return { text: state.text, error: 'Enter a whole stat value · Esc restores' };
    if (value === stored) return { text: null };
    const error = validate(value);
    return error ? { text: state.text, error } : { text: null, commit: value };
}
