import { useRef } from 'react';
import type { CurveSegment, Domain, NumericConstraints } from '../../core';
import {
    isEditableSegment,
    segmentBounds,
    splitCurveSegment,
    uncoveredSegmentRange,
} from './curveValuesConversion';
import {
    moveBoundary,
    moveStart,
    removeSegment,
    segmentsSorted,
    sortSegments,
    type HoldPoint,
} from './curveBoundaries';
import { changedSegmentKeys } from './curveChanges';
import { numericDefault } from '../state/editing';
import SegmentRow, { BoundaryInput } from './SegmentRow';

/**
 * The segment table: one header row, then a compact row per segment on the same grid tracks.
 * Contiguous segments share one boundary: segment N's To input also sets segment N+1's From
 * (shown as derived text in a box as wide as an input), so the two can never overlap or leave a gap. A
 * boundary commits only on Enter, Tab or blur (`BoundaryInput`); growing a Linear segment adds a
 * hold point that `onHold` reports as a session-only "verify" note.
 */
export default function SegmentList({
    path,
    fieldLabel,
    segments,
    saved,
    domain,
    precision,
    itemConstraints,
    onChange,
    onHold,
    onDraftBoundary,
    onStatus,
}: {
    file: string;
    path: string;
    fieldLabel: string;
    segments: unknown[];
    saved: unknown[];
    domain: Domain;
    precision: number;
    itemConstraints: NumericConstraints;
    onChange(segments: unknown[]): void;
    onHold(segment: number, hold: HoldPoint): void;
    onDraftBoundary(x: number | undefined): void;
    onStatus(message: string | undefined): void;
}) {
    const root = useRef<HTMLDivElement>(null);
    const toInputs = useRef(new Map<number, HTMLInputElement>());
    const uncovered = uncoveredSegmentRange(segments, domain);
    const sorted = segmentsSorted(segments);
    const editable = (index: number) => {
        const segment = segments[index];
        return isEditableSegment(segment) ? segment : undefined;
    };
    /** The next segment when it starts right after this one ends (a shared boundary). */
    function contiguousRight(index: number): CurveSegment | undefined {
        const left = editable(index),
            right = editable(index + 1);
        const leftBounds = left && segmentBounds(left),
            rightBounds = right && segmentBounds(right);
        return leftBounds && rightBounds && rightBounds[0] === leftBounds[1] + 1
            ? right
            : undefined;
    }
    function replace(updates: Record<number, CurveSegment>) {
        onChange(segments.map((segment, i) => updates[i] ?? segment));
    }
    function focusBoundary(index: number) {
        requestAnimationFrame(() => {
            const input = toInputs.current.get(index);
            input?.focus();
            input?.select();
        });
    }
    return (
        <div className="segment-list" ref={root}>
            {/* One header for every row: the rows share these grid tracks. */}
            <div className="segment-head" aria-hidden="true">
                <span className="segment-head-index">#</span>
                <span className="segment-head-type">Type</span>
                <span className="segment-head-range">Stat range</span>
                <span className="segment-head-value">Value / expression</span>
            </div>
            {segments.map((segment, index) => {
                if (!isEditableSegment(segment))
                    return (
                        <div key={index} className="curve-segment segment-invalid">
                            <span className="error">Segment {index + 1} has an invalid shape.</span>
                            <button
                                onClick={() => onChange(segments.filter((_, i) => i !== index))}
                            >
                                Remove segment {index + 1}
                            </button>
                        </div>
                    );
                const bounds = segmentBounds(segment);
                const right = contiguousRight(index);
                const linkedLeft = index > 0 && contiguousRight(index - 1) === segment;
                const changed = changedSegmentKeys(saved[index], segment);
                const portions = splitCurveSegment(segment);
                const name = `${fieldLabel} segment ${index + 1}`;
                const from = !bounds ? (
                    <span className="muted segment-derived">—</span>
                ) : linkedLeft ? (
                    <span className="mono segment-derived" aria-label={`${name} From`}>
                        {bounds[0]}
                    </span>
                ) : (
                    <BoundaryInput
                        label={`${name} From stat value`}
                        value={bounds[0]}
                        changed={changed.has('From') || changed.has('Points.0.x')}
                        validate={(value) => {
                            const result = moveStart(segment, value, domain);
                            return 'error' in result ? result.error : undefined;
                        }}
                        onDraft={onDraftBoundary}
                        onStatus={onStatus}
                        onCommit={(value) => {
                            const result = moveStart(segment, value, domain);
                            if ('error' in result) return;
                            replace({ [index]: result.left });
                            if (result.hold) onHold(index, result.hold);
                        }}
                    />
                );
                const to = !bounds ? (
                    <span className="muted segment-derived">—</span>
                ) : (
                    <BoundaryInput
                        label={`${name} To stat value`}
                        value={bounds[1]}
                        changed={
                            changed.has('To') ||
                            (segment.Type === 'Linear' &&
                                changed.has(`Points.${segment.Points.length - 1}.x`))
                        }
                        inputRef={(input) => {
                            if (input) toInputs.current.set(index, input);
                            else toInputs.current.delete(index);
                        }}
                        validate={(value) => {
                            const result = moveBoundary(segment, right, value, domain);
                            return 'error' in result ? result.error : undefined;
                        }}
                        onDraft={onDraftBoundary}
                        onStatus={onStatus}
                        onCommit={(value) => {
                            const result = moveBoundary(segment, right, value, domain);
                            if ('error' in result) return;
                            replace({
                                [index]: result.left,
                                ...(right && result.right ? { [index + 1]: result.right } : {}),
                            });
                            if (result.hold)
                                onHold(
                                    result.hold.side === 'left' ? index : index + 1,
                                    result.hold,
                                );
                        }}
                    />
                );
                return (
                    <SegmentRow
                        key={index}
                        fieldLabel={fieldLabel}
                        segment={segment}
                        saved={saved[index]}
                        index={index}
                        domain={domain}
                        precision={precision}
                        itemConstraints={itemConstraints}
                        from={from}
                        to={to}
                        onChange={(next) => replace({ [index]: next })}
                        onSplit={
                            portions
                                ? () => {
                                      const next = [...segments];
                                      next.splice(index, 1, ...portions);
                                      onChange(next);
                                      // Split focuses the new boundary with its text selected.
                                      focusBoundary(index);
                                  }
                                : undefined
                        }
                        canRemove={segments.length > 1}
                        onRemove={() => {
                            const result = removeSegment(segments, index);
                            onChange(result.segments);
                            if (result.hold) onHold(result.hold.segment, result.hold);
                        }}
                    />
                );
            })}
            {(uncovered || !sorted) && (
                <div className="segment-add">
                    {uncovered && (
                        <>
                            <button
                                aria-describedby={`${path}-segment-add-note`}
                                onClick={() => {
                                    const value = numericDefault(
                                        {
                                            key: '',
                                            kind: 'numberArray',
                                            items: itemConstraints,
                                            description: '',
                                        },
                                        true,
                                    );
                                    onChange([
                                        ...segments,
                                        {
                                            Type: 'Constant',
                                            From: uncovered[0],
                                            To: uncovered[1],
                                            Value: value,
                                        },
                                    ]);
                                    // Every add action focuses what it created (M5).
                                    requestAnimationFrame(() => {
                                        const added =
                                            root.current?.querySelectorAll('.curve-segment');
                                        added?.[added.length - 1]
                                            ?.querySelector<HTMLElement>('select, input')
                                            ?.focus();
                                    });
                                }}
                            >
                                + Add segment
                            </button>
                            <span
                                className="muted segment-add-note"
                                id={`${path}-segment-add-note`}
                            >
                                {`Adds x ${uncovered[0]}–${uncovered[1]} (not covered yet)`}
                            </span>
                        </>
                    )}
                    {!sorted && (
                        <button type="button" onClick={() => onChange(sortSegments(segments))}>
                            Sort segments
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}
