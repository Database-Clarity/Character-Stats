import { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { convertSegmentType, insertLinearPoint, segmentBounds } from './curveValuesConversion';
import type { CurveSegment, Domain, NumericConstraints } from '../../core';
import { Collapse } from './EditorPrimitives';
import { numberStep } from './numberStep';
import { NumberInput } from './NumberInput';
import { changedSegmentKeys } from './curveChanges';
import { numericInputMode } from './valueState';

export default function SegmentRow({
    file,
    path,
    fieldLabel,
    segment,
    saved,
    index,
    segmentCount,
    domain,
    precision,
    itemConstraints,
    onChange,
    onMoveUp,
    onSplit,
    onMoveDown,
    onRemove,
}: {
    file: string;
    path: string;
    fieldLabel: string;
    segment: CurveSegment;
    saved: unknown;
    index: number;
    segmentCount: number;
    domain: Domain;
    precision: number;
    itemConstraints: NumericConstraints;
    onChange(segment: CurveSegment): void;
    onMoveUp(): void;
    onSplit?: (() => void) | undefined;
    onMoveDown(): void;
    onRemove(): void;
}) {
    const [conversion, setConversion] = useState<CurveSegment>();
    const inserted = segment.Type === 'Linear' ? insertLinearPoint(segment.Points) : undefined;
    const bounds = segmentBounds(segment);
    const changed = changedSegmentKeys(saved, segment);
    return (
        <Collapse
            storageKey={`${file}:${path}:segment:${index}`}
            className="segment"
            title={
                <>
                    <span>Segment {index + 1}</span>
                    <span className="muted mono">{segment.Type}</span>
                </>
            }
        >
            <div className="segment-row">
                <label>
                    Type
                    <select
                        aria-label={`${fieldLabel} segment ${index + 1} type`}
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
                </label>
                {segment.Type !== 'Linear' && (
                    <>
                        {(['From', 'To'] as const).map((key) => (
                            <label key={key}>
                                {key}
                                <NumberInput
                                    inputMode="numeric"
                                    data-changed={changed.has(key) || undefined}
                                    aria-label={`${fieldLabel} segment ${index + 1} ${key} stat value`}
                                    value={Number.isFinite(segment[key]) ? segment[key] : ''}
                                    step={numberStep(segment[key], { precision }, true)}
                                    constraints={{ min: domain[0], max: domain[1] }}
                                    onChangeValue={(raw) =>
                                        onChange({
                                            ...segment,
                                            [key]: Number(raw),
                                        })
                                    }
                                />
                            </label>
                        ))}
                        {segment.Type === 'Constant' ? (
                            <label>
                                Value
                                <NumberInput
                                    data-changed={changed.has('Value') || undefined}
                                    aria-label={`${fieldLabel} segment ${index + 1} Value`}
                                    inputMode={numericInputMode(itemConstraints, false)}
                                    step={numberStep(segment.Value, { precision })}
                                    constraints={itemConstraints}
                                    value={Number.isFinite(segment.Value) ? segment.Value : ''}
                                    onChangeValue={(raw) =>
                                        onChange({
                                            ...segment,
                                            Value: Number(raw),
                                        })
                                    }
                                />
                            </label>
                        ) : (
                            <label className="expression">
                                Expression
                                <input
                                    data-changed={changed.has('Expression') || undefined}
                                    aria-label={`${fieldLabel} segment ${index + 1} Expression`}
                                    value={
                                        typeof segment.Expression === 'string'
                                            ? segment.Expression
                                            : ''
                                    }
                                    onChange={(event) =>
                                        onChange({
                                            ...segment,
                                            Expression: event.target.value,
                                        })
                                    }
                                />
                            </label>
                        )}
                    </>
                )}
                <div className="toolbar segment-actions">
                    <button disabled={!onSplit} onClick={onSplit}>
                        Split segment
                    </button>
                    <button
                        className="icon-button"
                        aria-label={`Move segment ${index + 1} up`}
                        disabled={!index}
                        onClick={onMoveUp}
                    >
                        ↑
                    </button>
                    <button
                        className="icon-button"
                        aria-label={`Move segment ${index + 1} down`}
                        disabled={index === segmentCount - 1}
                        onClick={onMoveDown}
                    >
                        ↓
                    </button>
                    <button
                        className="icon-button danger"
                        aria-label={`Remove segment ${index + 1}`}
                        onClick={onRemove}
                    >
                        ×
                    </button>
                </div>
            </div>
            {segment.Type === 'Linear' && (
                <div className="points-grid">
                    {segment.Points.map((point, pointIndex) => (
                        <div className="point-row" key={pointIndex}>
                            <span className="mono muted">{pointIndex}</span>
                            {([0, 1] as const).map((axis) => (
                                <label key={axis}>
                                    {axis === 0 ? 'x' : 'y'}
                                    <NumberInput
                                        data-changed={
                                            changed.has(
                                                `Points.${pointIndex}.${axis === 0 ? 'x' : 'y'}`,
                                            ) || undefined
                                        }
                                        aria-label={`${fieldLabel} segment ${index + 1} point ${pointIndex} ${axis === 0 ? 'stat value' : 'Value'}`}
                                        inputMode={
                                            axis === 0
                                                ? numericInputMode({ min: domain[0] }, true)
                                                : numericInputMode(itemConstraints, false)
                                        }
                                        step={numberStep(point[axis], { precision }, axis === 0)}
                                        constraints={
                                            axis === 0
                                                ? { min: domain[0], max: domain[1] }
                                                : itemConstraints
                                        }
                                        value={Number.isFinite(point[axis]) ? point[axis] : ''}
                                        onChangeValue={(raw) =>
                                            onChange({
                                                ...segment,
                                                Points: segment.Points.map((currentPoint, i) =>
                                                    i === pointIndex
                                                        ? axis === 0
                                                            ? [Number(raw), currentPoint[1]]
                                                            : [currentPoint[0], Number(raw)]
                                                        : currentPoint,
                                                ),
                                            })
                                        }
                                    />
                                </label>
                            ))}
                            <button
                                className="icon-button danger"
                                disabled={segment.Points.length <= 2}
                                aria-label={`Remove point ${pointIndex}`}
                                onClick={() =>
                                    onChange({
                                        ...segment,
                                        Points: segment.Points.filter((_, i) => i !== pointIndex),
                                    })
                                }
                            >
                                ×
                            </button>
                        </div>
                    ))}
                    <button
                        disabled={!inserted}
                        title={inserted ? undefined : 'No integer stat fits between these points.'}
                        onClick={() => {
                            if (inserted) onChange({ ...segment, Points: inserted });
                        }}
                    >
                        + Insert point
                    </button>
                </div>
            )}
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
        </Collapse>
    );
}
