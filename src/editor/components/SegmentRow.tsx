import { useEffect, useRef, useState } from 'react';
import type { CurveSegment, Domain, NumericConstraints } from '../../core';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { ConfirmDialog } from './ConfirmDialog';
import { boundaryDraft, type BoundaryDraft } from './curveBoundaries';
import { changedSegmentKeys } from './curveChanges';
import { convertSegmentType, insertLinearPoint, segmentBounds } from './curveValuesConversion';
import { ItemMenu } from './ItemMenu';
import { numberStep } from './numberStep';
import { NumberInput } from './NumberInput';
import { numericInputMode } from './valueState';

/**
 * A stat-value boundary typed as text. Typing only changes the draft (shown as a ghost line on
 * the plot through `onDraft`); Enter, Tab or blur commit it, Escape restores, and an invalid or
 * out-of-range draft stays visible with its reason in the curve status line (never clamped).
 */
export function BoundaryInput({
    label,
    value,
    validate,
    onCommit,
    onDraft,
    onStatus,
    changed,
    inputRef,
}: {
    label: string;
    value: number;
    validate(value: number): string | undefined;
    onCommit(value: number): void;
    onDraft?(x: number | undefined): void;
    onStatus?(message: string | undefined): void;
    changed?: boolean;
    inputRef?: (element: HTMLInputElement | null) => void;
}) {
    const [state, setState] = useState<BoundaryDraft>({ text: null });
    const report = useRef({ onDraft, onStatus });
    report.current = { onDraft, onStatus };
    function dispatch(event: Parameters<typeof boundaryDraft>[1]) {
        const next = boundaryDraft(state, event, value, validate);
        setState(
            next.error === undefined ? { text: next.text } : { text: next.text, error: next.error },
        );
        if (next.commit !== undefined) onCommit(next.commit);
    }
    const draftX =
        state.text !== null && /^\d+$/.test(state.text.trim()) ? Number(state.text) : undefined;
    useEffect(() => {
        report.current.onDraft?.(draftX);
    }, [draftX]);
    useEffect(() => {
        report.current.onStatus?.(state.error);
    }, [state.error]);
    useEffect(
        () => () => {
            report.current.onDraft?.(undefined);
            report.current.onStatus?.(undefined);
        },
        [],
    );
    return (
        <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            className="mono boundary-input"
            aria-label={label}
            aria-invalid={state.error ? true : undefined}
            data-changed={changed || undefined}
            value={state.text ?? String(value)}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => dispatch({ type: 'type', text: event.target.value })}
            onKeyDown={(event) => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    dispatch({ type: 'commit' });
                } else if (event.key === 'Escape' && state.text !== null) {
                    event.preventDefault();
                    event.stopPropagation();
                    dispatch({ type: 'restore' });
                }
            }}
            onBlur={() => {
                if (state.text !== null) dispatch({ type: 'commit' });
            }}
        />
    );
}

/**
 * One compact segment row: index, type, stat range, value and actions on shared grid tracks (the
 * column labels are rendered once by `SegmentList`). Boundaries are edited through
 * `BoundaryInput`; the first and last Linear point x are those boundaries, so only interior x are
 * typed in the points table.
 */
export default function SegmentRow({
    fieldLabel,
    segment,
    saved,
    index,
    domain,
    precision,
    itemConstraints,
    from,
    to,
    onChange,
    onSplit,
    onRemove,
    canRemove,
}: {
    fieldLabel: string;
    segment: CurveSegment;
    saved: unknown;
    index: number;
    domain: Domain;
    precision: number;
    itemConstraints: NumericConstraints;
    /** The From cell: derived text when linked to the previous segment, otherwise an input. */
    from: React.ReactNode;
    /** The To cell: the boundary input shared with the next segment. */
    to: React.ReactNode;
    onChange(segment: CurveSegment): void;
    onSplit?: (() => void) | undefined;
    onRemove(): void;
    canRemove: boolean;
}) {
    const [conversion, setConversion] = useState<CurveSegment>();
    const pointInputs = useRef(new Map<number, HTMLInputElement>());
    const bounds = segmentBounds(segment);
    const changed = changedSegmentKeys(saved, segment);
    const name = `${fieldLabel} segment ${index + 1}`;
    const valueInput = (
        valueLabel: string,
        value: number,
        key: string,
        onValue: (next: number) => void,
    ) => (
        <NumberInput
            data-changed={changed.has(key) || undefined}
            aria-label={`${name} ${valueLabel}`}
            inputMode={numericInputMode(itemConstraints, false)}
            step={numberStep(value, { precision })}
            constraints={itemConstraints}
            steppers={false}
            value={Number.isFinite(value) ? value : ''}
            onCommit={(next) => {
                if (next !== undefined) onValue(next);
            }}
        />
    );
    function setPoint(pointIndex: number, axis: 0 | 1, next: number) {
        if (segment.Type !== 'Linear') return;
        onChange({
            ...segment,
            Points: segment.Points.map((point, i) =>
                i === pointIndex ? (axis === 0 ? [next, point[1]] : [point[0], next]) : point,
            ),
        });
    }
    const inserted = segment.Type === 'Linear' ? insertLinearPoint(segment.Points) : undefined;
    const multiPoint = segment.Type === 'Linear' && segment.Points.length > 2;
    const addPoint = segment.Type === 'Linear' && (
        <span className="segment-point-add">
            <button
                type="button"
                className="slot-action segment-point-button"
                disabled={!inserted}
                onClick={() => {
                    if (!inserted) return;
                    const added = inserted.findIndex((point, i) => point !== segment.Points[i]);
                    onChange({ ...segment, Points: inserted });
                    requestAnimationFrame(() => {
                        const input = pointInputs.current.get(added);
                        input?.focus();
                        input?.select();
                    });
                }}
            >
                + Point
            </button>
            {!inserted && (
                <span className="muted segment-point-note">
                    No integer stat fits between these points
                </span>
            )}
        </span>
    );
    return (
        <div
            className={`curve-segment${multiPoint ? ' has-points' : ''}`}
            data-segment={index}
            data-segment-type={segment.Type}
        >
            <span className="mono segment-index" aria-hidden="true">
                {index + 1}
            </span>
            <select
                className="segment-type"
                aria-label={`${name} type`}
                value={segment.Type}
                disabled={!bounds || bounds[0] < domain[0] || bounds[1] > domain[1]}
                data-changed={changed.has('Type') || undefined}
                onChange={(event) => {
                    const result = convertSegmentType(
                        segment,
                        event.target.value as CurveSegment['Type'],
                        precision,
                        domain,
                    );
                    if (!result) return;
                    if (result.lossless) onChange(result.segment);
                    else setConversion(result.segment);
                }}
            >
                <option>Constant</option>
                <option disabled={bounds?.[0] === bounds?.[1] && segment.Type !== 'Linear'}>
                    Linear
                </option>
                <option>Expression</option>
            </select>
            <div className="segment-range" role="group" aria-label={`${name} stat range`}>
                {from}
                <span className="segment-range-sep muted" aria-hidden="true">
                    –
                </span>
                {to}
            </div>
            <div className="segment-value">
                {segment.Type === 'Constant' &&
                    valueInput('Value', segment.Value, 'Value', (Value) =>
                        onChange({ ...segment, Value }),
                    )}
                {segment.Type === 'Expression' && (
                    <AutoResizeTextarea
                        className="mono segment-expression"
                        placeholder="Expression"
                        rows={1}
                        spellCheck={false}
                        data-changed={changed.has('Expression') || undefined}
                        aria-label={`${name} Expression`}
                        value={typeof segment.Expression === 'string' ? segment.Expression : ''}
                        onChange={(event) =>
                            onChange({ ...segment, Expression: event.target.value })
                        }
                    />
                )}
                {segment.Type === 'Linear' && !multiPoint && (
                    <span className="segment-linear-pair">
                        {valueInput('start value', segment.Points[0]![1], 'Points.0.y', (y) =>
                            setPoint(0, 1, y),
                        )}
                        <span className="segment-arrow muted" aria-hidden="true">
                            →
                        </span>
                        {valueInput('end value', segment.Points[1]![1], 'Points.1.y', (y) =>
                            setPoint(1, 1, y),
                        )}
                        {addPoint}
                    </span>
                )}
                {segment.Type === 'Linear' && multiPoint && (
                    <>
                        <div className="points-table" role="group" aria-label={`${name} points`}>
                            {segment.Points.map((point, pointIndex) => {
                                const end =
                                    pointIndex === 0 || pointIndex === segment.Points.length - 1;
                                return (
                                    <div className="point-row" key={pointIndex}>
                                        {end ? (
                                            <span
                                                className="mono segment-derived"
                                                aria-label={`${name} point ${pointIndex} stat value`}
                                            >
                                                {point[0]}
                                            </span>
                                        ) : (
                                            <NumberInput
                                                ref={(input) => {
                                                    if (input)
                                                        pointInputs.current.set(pointIndex, input);
                                                    else pointInputs.current.delete(pointIndex);
                                                }}
                                                data-changed={
                                                    changed.has(`Points.${pointIndex}.x`) ||
                                                    undefined
                                                }
                                                aria-label={`${name} point ${pointIndex} stat value`}
                                                inputMode={numericInputMode(
                                                    { min: domain[0] },
                                                    true,
                                                )}
                                                step={1}
                                                steppers={false}
                                                constraints={{ min: domain[0], max: domain[1] }}
                                                value={Number.isFinite(point[0]) ? point[0] : ''}
                                                onCommit={(next) => {
                                                    if (next !== undefined)
                                                        setPoint(pointIndex, 0, next);
                                                }}
                                            />
                                        )}
                                        {valueInput(
                                            `point ${pointIndex} Value`,
                                            point[1],
                                            `Points.${pointIndex}.y`,
                                            (y) => setPoint(pointIndex, 1, y),
                                        )}
                                        <button
                                            type="button"
                                            className="icon-button array-remove"
                                            disabled={end || segment.Points.length <= 2}
                                            aria-label={`Remove point ${pointIndex} of ${name}`}
                                            onClick={() =>
                                                onChange({
                                                    ...segment,
                                                    Points: segment.Points.filter(
                                                        (_, i) => i !== pointIndex,
                                                    ),
                                                })
                                            }
                                        >
                                            ×
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                        {addPoint}
                    </>
                )}
            </div>
            {/* Split and Remove sit inline; a narrow (phone) column swaps them for one ⋯ menu.
                Both slots are always rendered, so the action track never changes width. */}
            <div className="segment-actions">
                <button
                    type="button"
                    className="segment-action segment-split"
                    aria-label={`${name} split segment`}
                    disabled={!onSplit}
                    {...(onSplit
                        ? {}
                        : {
                              tabIndex: -1,
                              'aria-hidden': true,
                              style: { visibility: 'hidden' as const },
                          })}
                    onClick={onSplit}
                >
                    Split
                </button>
                <button
                    type="button"
                    className="segment-action segment-remove"
                    aria-label={`Remove ${name}`}
                    disabled={!canRemove}
                    {...(canRemove
                        ? {}
                        : {
                              tabIndex: -1,
                              'aria-hidden': true,
                              style: { visibility: 'hidden' as const },
                          })}
                    onClick={onRemove}
                >
                    ×
                </button>
                <span
                    className="segment-menu"
                    style={onSplit || canRemove ? undefined : { visibility: 'hidden' }}
                >
                    <ItemMenu
                        label={`${name} actions`}
                        actions={[
                            {
                                label: 'Split segment',
                                disabled: !onSplit,
                                onSelect: () => onSplit?.(),
                            },
                            {
                                label: 'Remove segment',
                                danger: true,
                                disabled: !canRemove,
                                onSelect: onRemove,
                            },
                        ]}
                    />
                </span>
            </div>
            {conversion && (
                <ConfirmDialog
                    title="Change segment type"
                    message="This conversion changes one or more samples, or replaces an invalid segment."
                    confirmLabel="Change type"
                    onClose={() => setConversion(undefined)}
                    onConfirm={() => {
                        onChange(conversion);
                        setConversion(undefined);
                    }}
                />
            )}
        </div>
    );
}
