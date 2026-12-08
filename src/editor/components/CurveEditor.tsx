import { useId, useMemo, useState } from 'react';
import { expandCurve, isRecord, validateField, type Curve, type FieldSpec } from '../../core';
import { Collapse, FieldHelp, FieldName, fieldHelpText } from './EditorPrimitives';
import CurveModeToggle from './CurveModeToggle';
import CurvePlot from './CurvePlot';
import SegmentList from './SegmentList';
import {
    alternateCurveFormats,
    isEditableSegment,
    convertCurve,
    type CurveMode,
} from './curveValuesConversion';
import { numericDefault } from '../state/editing';
import { numberStep } from './numberStep';
import { NumberInput } from './NumberInput';
import { changedValueIndices } from './curveChanges';
import { numericInputMode } from './valueState';

export function CurveEditor({
    spec,
    value,
    saved,
    file,
    path,
    onChange,
}: {
    spec: FieldSpec;
    value: unknown;
    saved: unknown;
    file: string;
    path: string;
    onChange(value: unknown): void;
}) {
    const id = useId(),
        domain = spec.domain!;
    const [showSaved, setCompare] = useState(false),
        [message, setMessage] = useState('');
    const hasSaved =
        isRecord(saved) && (Array.isArray(saved.Values) || Array.isArray(saved.Segments));
    const compare = hasSaved && showSaved;
    function update(next: unknown) {
        if (isRecord(next) && isRecord(value) && alternateCurveFormats.has(value))
            alternateCurveFormats.set(next, alternateCurveFormats.get(value));
        onChange(next);
    }
    function samples(input: unknown): number[] {
        try {
            return expandCurve(input as Curve, domain);
        } catch {
            return [];
        }
    }
    const current = useMemo(() => samples(value), [value, domain]),
        original = useMemo(() => (compare ? samples(saved) : []), [compare, saved, domain]);
    const precision =
        isRecord(value) && typeof value.Round === 'number' ? value.Round : (spec.precision ?? 3);
    const segmented = isRecord(value) && Array.isArray(value.Segments);
    const segments = segmented ? (value.Segments as unknown[]) : [];
    const plotSegments = useMemo(
        () => (segmented ? (value.Segments as unknown[]).filter(isEditableSegment) : undefined),
        [segmented, value],
    );
    const plot = useMemo(
        () =>
            Array.from({ length: domain[1] - domain[0] + 1 }, (_, i) => ({
                x: domain[0] + i,
                current: current[i],
                saved: original[i],
            })),
        [domain, current, original],
    );
    const issues = validateField(spec, value);
    const raw = isRecord(value) && Array.isArray(value.Values) ? value.Values : undefined;
    const cells = raw
        ? Array.from(
              { length: Math.max(domain[1] - domain[0] + 1, raw.length) },
              (_, index) => raw[index],
          )
        : current;
    const ready = segmented || raw !== undefined;
    const changedValues = changedValueIndices(
        saved,
        isRecord(value) && Array.isArray(value.Values) ? value.Values : [],
    );

    function setSegments(next: unknown[]) {
        update({
            Domain: domain,
            ...(isRecord(value) && typeof value.Round === 'number' ? { Round: value.Round } : {}),
            Segments: next,
        });
    }

    function mode(next: CurveMode) {
        try {
            const result = convertCurve(value, next, domain, [
                isRecord(value) ? alternateCurveFormats.get(value) : undefined,
                saved,
            ]);
            if (!('curve' in result)) {
                setMessage(`Cannot convert to Segments without losing precision: ${result.reason}`);
                return;
            }
            alternateCurveFormats.set(result.curve, value);
            onChange(result.curve);
            setMessage('');
        } catch (error) {
            setMessage(`Fix the curve before converting: ${(error as Error).message}`);
        }
    }

    function setRound(round: number | undefined) {
        if (!isRecord(value)) return;
        const next = { ...value };
        if (round === undefined) delete next.Round;
        else next.Round = round;
        update(next);
    }

    return (
        <Collapse
            storageKey={`${file}:${path}`}
            className="curve"
            title={
                <>
                    <strong id={id}>
                        <FieldName spec={spec} />
                    </strong>
                    <span className="mono muted">
                        {domain[0]}–{domain[1]}
                    </span>
                    <FieldHelp
                        label={spec.label ?? spec.key}
                        text={`${fieldHelpText(spec)} Plot: drag across it to zoom the x-axis, hover for x and y, and use View for display settings.`}
                    />
                </>
            }
        >
            {!ready && (
                <button
                    onClick={() =>
                        setSegments([
                            {
                                Type: 'Constant',
                                From: domain[0],
                                To: domain[1],
                                Value: numericDefault(spec, true),
                            },
                        ])
                    }
                >
                    Create curve
                </button>
            )}
            {ready && (
                <CurveModeToggle
                    segmented={segmented}
                    round={isRecord(value) ? String(value.Round ?? '') : ''}
                    compare={compare}
                    hasSaved={hasSaved}
                    roundChanged={
                        isRecord(value) &&
                        value.Round !== (isRecord(saved) ? saved.Round : undefined)
                    }
                    fieldLabel={spec.label ?? spec.key}
                    onModeChange={mode}
                    onRoundChange={setRound}
                    onCompareChange={setCompare}
                />
            )}
            <p className="help curve-description sr-only">{fieldHelpText(spec)}</p>
            <CurvePlot
                plot={plot}
                domain={domain}
                compare={compare}
                fieldLabel={spec.label ?? spec.key}
                {...(spec.reciprocalLabel ? { reciprocalLabel: spec.reciprocalLabel } : {})}
                {...(plotSegments ? { segments: plotSegments } : {})}
                {...(hasSaved ? { onCompareChange: setCompare } : {})}
            />
            {segmented ? (
                <SegmentList
                    file={file}
                    path={path}
                    fieldLabel={spec.label ?? spec.key}
                    segments={segments}
                    saved={isRecord(saved) && Array.isArray(saved.Segments) ? saved.Segments : []}
                    domain={domain}
                    precision={precision}
                    itemConstraints={spec.items ?? {}}
                    onChange={setSegments}
                />
            ) : (
                <div className="raw-values">
                    {cells.map((n, i) => (
                        <label key={i}>
                            {domain[0] + i}
                            <NumberInput
                                data-changed={changedValues.has(i) || undefined}
                                step={numberStep(n, { ...spec, precision })}
                                aria-label={`${spec.label ?? spec.key} value ${domain[0] + i}`}
                                inputMode={numericInputMode(spec.items, false)}
                                constraints={spec.items}
                                aria-invalid={!Number.isFinite(n) || undefined}
                                value={Number.isFinite(n) ? Number(n) : ''}
                                onChangeValue={(raw) =>
                                    update({
                                        Values: cells.map((v, j) => (i === j ? Number(raw) : v)),
                                    })
                                }
                            />
                        </label>
                    ))}
                </div>
            )}
            {/* Reserved status line: a half-finished edit never inserts an issue block (J21). */}
            <p
                className={`curve-status ${message || issues.length ? 'error' : 'muted'}`}
                role="status"
                title={message || issues.map((issue) => issue.message).join(' · ') || undefined}
            >
                {message ||
                    (issues.length
                        ? `${issues[0]!.message}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ''}`
                        : segmented
                          ? `Covers ${domain[0]}–${domain[1]} · ${segments.length} segment${segments.length === 1 ? '' : 's'}`
                          : `${domain[1] - domain[0] + 1} values`)}
            </p>
            <details className="view-json">
                <summary>View JSON</summary>
                <pre>{JSON.stringify(value, null, 2)}</pre>
            </details>
        </Collapse>
    );
}
