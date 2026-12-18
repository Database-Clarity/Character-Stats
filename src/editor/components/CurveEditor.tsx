import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import { expandCurve, isRecord, validateField, type Curve, type FieldSpec } from '../../core';
import { Collapse, FieldHelp, FieldName, StatusText, fieldHelpText } from './EditorPrimitives';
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
import { addHoldNote, dismissHoldNote, holdNoteText, useHoldNotes } from '../state/holdNotes';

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
    const fieldLabel = spec.label ?? spec.key;
    const [showSaved, setShowSaved] = useState(true),
        [message, setMessage] = useState(''),
        [boundaryStatus, setBoundaryStatus] = useState<string>(),
        [ghostX, setGhostX] = useState<number>(),
        [showJson, setShowJson] = useState(false);
    const hasSaved =
        isRecord(saved) && (Array.isArray(saved.Values) || Array.isArray(saved.Segments));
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
    // Saved values always feed the plot, so the value axis is the union of working and saved values
    // whether or not the overlay is drawn (N1). The overlay is automatic once the curve differs.
    const current = useMemo(() => samples(value), [value, domain]),
        original = useMemo(() => (hasSaved ? samples(saved) : []), [hasSaved, saved, domain]);
    const differs =
        hasSaved &&
        (current.length !== original.length ||
            current.some((sample, index) => !Object.is(sample, original[index])));
    const compare = differs && showSaved;
    const holdNotes = useHoldNotes().filter((note) => note.file === file && note.path === path);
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
    // Value cells are sized from the longest stored number, so no value is ever cut off.
    const valueChars = cells.reduce<number>(
        (longest, n) => Math.max(longest, Number.isFinite(n) ? String(n).length : 1),
        1,
    );
    const changedValues = changedValueIndices(
        saved,
        isRecord(value) && Array.isArray(value.Values) ? value.Values : [],
    );

    // A verify note ends once its hold point is edited or removed (or the segment changes shape).
    useEffect(() => {
        for (const note of holdNotes) {
            const segment = segments[note.segment];
            const kept =
                isEditableSegment(segment) &&
                segment.Type === 'Linear' &&
                segment.Points.some(([x, y]) => x === note.x && y === note.y);
            if (!kept) dismissHoldNote(note.key);
        }
    });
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
            <p className="help curve-description sr-only">{fieldHelpText(spec)}</p>
            {/* Two columns from a 760px card (a sticky plot beside the segment table), stacked
                below. The edit column ends with the reserved status line and the JSON toggle. */}
            <div className="curve-layout" data-curve-path={path}>
                <div className="curve-layout-grid">
                    <div className="curve-plot-col">
                        <CurvePlot
                            plot={plot}
                            domain={domain}
                            compare={compare}
                            fieldLabel={fieldLabel}
                            {...(spec.reciprocalLabel
                                ? { reciprocalLabel: spec.reciprocalLabel }
                                : {})}
                            {...(plotSegments ? { segments: plotSegments } : {})}
                            {...(ghostX !== undefined ? { ghostX } : {})}
                            savedState={!hasSaved ? 'none' : differs ? 'differs' : 'same'}
                            showSaved={showSaved}
                            onShowSavedChange={setShowSaved}
                        />
                    </div>
                    <div className="curve-edit-col">
                        {ready && (
                            <CurveModeToggle
                                segmented={segmented}
                                round={isRecord(value) ? String(value.Round ?? '') : ''}
                                roundChanged={
                                    isRecord(value) &&
                                    value.Round !== (isRecord(saved) ? saved.Round : undefined)
                                }
                                fieldLabel={spec.label ?? spec.key}
                                onModeChange={mode}
                                onRoundChange={setRound}
                            />
                        )}

                        {segmented ? (
                            <SegmentList
                                file={file}
                                path={path}
                                fieldLabel={fieldLabel}
                                segments={segments}
                                saved={
                                    isRecord(saved) && Array.isArray(saved.Segments)
                                        ? saved.Segments
                                        : []
                                }
                                domain={domain}
                                precision={precision}
                                itemConstraints={spec.items ?? {}}
                                onChange={setSegments}
                                onDraftBoundary={setGhostX}
                                onStatus={setBoundaryStatus}
                                onHold={(segment, hold) =>
                                    addHoldNote({
                                        file,
                                        path,
                                        fieldLabel,
                                        segment,
                                        x: hold.x,
                                        y: hold.y,
                                        fromX: hold.fromX,
                                    })
                                }
                            />
                        ) : (
                            <div
                                className="raw-values"
                                style={{ '--value-ch': valueChars } as CSSProperties}
                            >
                                {cells.map((n, i) => (
                                    <label key={i}>
                                        <span className="mono raw-index">{domain[0] + i}</span>
                                        <NumberInput
                                            data-changed={changedValues.has(i) || undefined}
                                            step={numberStep(n, { ...spec, precision })}
                                            steppers={false}
                                            aria-label={`${fieldLabel} value ${domain[0] + i}`}
                                            inputMode={numericInputMode(spec.items, false)}
                                            constraints={spec.items}
                                            aria-invalid={!Number.isFinite(n) || undefined}
                                            value={Number.isFinite(n) ? Number(n) : ''}
                                            onChangeValue={(raw) =>
                                                update({
                                                    Values: cells.map((v, j) =>
                                                        i === j ? Number(raw) : v,
                                                    ),
                                                })
                                            }
                                        />
                                    </label>
                                ))}
                            </div>
                        )}
                        {/* Reserved status line: a half-finished edit never inserts an issue block
                            (J21). Priority: a boundary draft's reason, a conversion message, the
                            first issue, a hold point to verify, then coverage. */}
                        <div className="curve-foot">
                            <div
                                className={`curve-status ${boundaryStatus || message || issues.length ? 'error' : holdNotes.length ? 'warning' : 'muted'}`}
                                role="status"
                            >
                                <StatusText
                                    className="curve-status-text"
                                    tone={
                                        boundaryStatus || message || issues.length
                                            ? 'error'
                                            : holdNotes.length
                                              ? 'warning'
                                              : undefined
                                    }
                                    text={
                                        boundaryStatus ||
                                        message ||
                                        (issues.length
                                            ? `${issues[0]!.message}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ''}`
                                            : holdNotes[0]
                                              ? `Segment ${holdNotes[0].segment + 1}: ${holdNoteText(holdNotes[0])}`
                                              : segmented
                                                ? `Covers ${domain[0]}–${domain[1]} · ${segments.length} segment${segments.length === 1 ? '' : 's'}`
                                                : `${domain[1] - domain[0] + 1} values`)
                                    }
                                />
                                {!boundaryStatus && !message && !issues.length && holdNotes[0] && (
                                    <span className="curve-status-actions">
                                        <button
                                            type="button"
                                            className="plot-action-button"
                                            onClick={() => {
                                                const note = holdNotes[0]!;
                                                const input = document.querySelector<HTMLElement>(
                                                    `[data-curve-path="${CSS.escape(path)}"] [data-segment="${note.segment}"] input`,
                                                );
                                                input?.focus();
                                            }}
                                        >
                                            Go
                                        </button>
                                        <button
                                            type="button"
                                            className="plot-action-button"
                                            onClick={() => dismissHoldNote(holdNotes[0]!.key)}
                                        >
                                            Dismiss
                                        </button>
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                className="curve-json-toggle"
                                aria-expanded={showJson}
                                aria-controls={`${id}-json`}
                                aria-label={`${fieldLabel} stored JSON`}
                                onClick={() => setShowJson((open) => !open)}
                            >
                                JSON
                            </button>
                        </div>
                        <pre
                            id={`${id}-json`}
                            className="curve-json"
                            hidden={!showJson}
                            tabIndex={showJson ? 0 : undefined}
                        >
                            {showJson ? JSON.stringify(value, null, 2) : ''}
                        </pre>
                    </div>
                </div>
            </div>
        </Collapse>
    );
}
