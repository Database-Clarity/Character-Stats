import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CurveSegment, Domain } from '../../core';
import { domainTicks } from './curveValueRange';
import {
    INLINE_DEFAULT_HEIGHT,
    INLINE_HEIGHT_RANGE,
    MODAL_DEFAULT_HEIGHT,
    MODAL_HEIGHT_RANGE,
    X_WIDTH_RANGE,
    adaptiveTickCount,
    applyPlotPreferences,
    builtInPlotPreferences,
    clampPlotHeight,
    clampXRange,
    clampXWidth,
    clearPlotDefault,
    domainXToPixel,
    extractPlotPreferences,
    formatAxisTick,
    formatPlotDelta,
    formatPlotNumber,
    isPlotViewAtDefault,
    isPlotZoomed,
    loadPlotDefault,
    matchesPlotPreferences,
    panXRange,
    pixelToDomainX,
    plotPointRuns,
    plotValueAxis,
    plotValueFraction,
    savePlotDefault,
    segmentBoundaryXs,
    subscribePlotDefault,
    transformPlotPoints,
    visiblePlotPoints,
    yAxisMargin,
    zoomXRange,
    type PlotPoint,
    type PlotViewPreferences,
    type PlotViewState,
} from './curvePlotView';
import { Modal } from './Modal';

function PlotSurface({
    plot,
    domain,
    compare,
    fieldLabel,
    reciprocalLabel,
    segments,
    view,
    ghostX,
    series,
    actions,
    onZoomRange,
    onResetZoom,
}: {
    plot: readonly PlotPoint[];
    domain: Domain;
    compare: boolean;
    fieldLabel: string;
    reciprocalLabel?: string;
    segments?: readonly CurveSegment[];
    view: PlotViewState;
    /** A boundary being typed: drawn as a ghost line, never written until committed. */
    ghostX?: number | undefined;
    /** The series key and toggles, in the middle of the bar under the plot. */
    series: ReactNode;
    /** The view actions (or a hint), at the end of the bar under the plot. */
    actions: ReactNode;
    onZoomRange(next: [number, number]): void;
    onResetZoom(): void;
}) {
    const canvasRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(800);
    const [hover, setHover] = useState<{ domainX: number; x: number; y: number } | null>(null);
    type PlotDrag = {
        startPx: number;
        currentPx: number;
        pointerId: number;
    };
    const [drag, setDrag] = useState<PlotDrag | null>(null);
    const dragStart = useRef<PlotDrag | null>(null);
    const frame = useRef<number | null>(null);
    const pointer = useRef({ x: 0, y: 0, id: 0 });
    const [sampleX, setSampleX] = useState<number>();
    const [sampleText, setSampleText] = useState<string>();
    function cancelFrame() {
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
    }
    useEffect(() => cancelFrame, []);

    useEffect(() => {
        const element = canvasRef.current;
        if (!element || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            if (entry) setWidth(Math.max(1, entry.contentRect.width));
        });
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const reciprocal = Boolean(reciprocalLabel && view.reciprocal);
    const height = view.height;
    const plotTop = 12;
    const plotBottom = Math.max(plotTop + 1, height - 24);
    const plotHeight = Math.max(1, plotBottom - plotTop);
    const { visible, xRange, left, right, plotWidth, x, y, ticks, decimals, xTicks, boundaries } =
        useMemo(() => {
            const plotted = transformPlotPoints(plot, reciprocal);
            const xRange = clampXRange(domain, view.xRange[0], view.xRange[1]);
            const visible = visiblePlotPoints(plotted, xRange);
            const tickCount = adaptiveTickCount(plotHeight, 28, 3, 10);
            // The value axis always spans working and saved values (shown or not), so toggling
            // the saved overlay never rescales the plotted line (N1).
            const { min, max, ticks, decimals } = plotValueAxis(
                visible,
                true,
                view.includeZero,
                tickCount,
            );
            // The y gutter is sized once from the whole domain (one extra decimal of headroom),
            // so zooming never moves the plot's left edge (J23).
            const full = plotValueAxis(plotted, true, view.includeZero, tickCount);
            const left = Math.max(
                yAxisMargin(full.ticks, full.decimals + 1),
                yAxisMargin(ticks, 0),
            );
            const right = Math.max(left + 1, width - 16);
            const plotWidth = right - left;
            const boundaries = view.showBoundaries
                ? segmentBoundaryXs(segments, xRange, domain[0])
                : [];
            const xTicks = [
                ...new Set([
                    ...domainTicks(xRange, adaptiveTickCount(plotWidth, 90, 2, 10)),
                    ...boundaries.filter(
                        (boundary) => boundary === xRange[0] || boundary === xRange[1],
                    ),
                ]),
            ];
            return {
                visible,
                xRange,
                left,
                right,
                plotWidth,
                ticks,
                decimals,
                xTicks,
                boundaries,
                x: (n: number) => domainXToPixel(n, xRange, left, plotWidth),
                y: (n: number) => plotBottom - plotValueFraction(n, min, max) * plotHeight,
            };
        }, [
            plot,
            reciprocal,
            domain,
            view.xRange,
            view.includeZero,
            view.showBoundaries,
            compare,
            width,
            plotHeight,
            plotBottom,
            segments,
        ]);

    const point = hover === null ? undefined : visible.find((p) => p.x === hover.domainX);
    const rawPoint =
        hover === null || !reciprocal ? undefined : plot.find((p) => p.x === hover.domainX);
    const dragActive = drag !== null && Math.abs(drag.currentPx - drag.startPx) >= 6;
    const dragLeft = dragActive
        ? Math.max(left, Math.min(right, Math.min(drag.startPx, drag.currentPx)))
        : 0;
    const dragRight = dragActive
        ? Math.max(left, Math.min(right, Math.max(drag.startPx, drag.currentPx)))
        : 0;
    const dragRange = dragActive
        ? clampXRange(
              domain,
              pixelToDomainX(dragLeft, left, plotWidth, xRange),
              pixelToDomainX(dragRight, left, plotWidth, xRange),
          )
        : null;

    const canZoom = domain[1] > domain[0];
    const valueFormat = reciprocal
        ? { maxDecimals: 4, invalidLabel: 'undefined' }
        : { invalidLabel: 'invalid' };
    const delta =
        compare && point
            ? formatPlotDelta(point.current, point.saved, reciprocal ? 4 : undefined)
            : undefined;
    const tooltipWidth = compare || reciprocal ? 240 : 156;
    const tooltipLeft =
        hover === null
            ? 0
            : hover.x + 12 + tooltipWidth > width
              ? Math.max(0, hover.x - tooltipWidth - 12)
              : Math.max(0, Math.min(width - tooltipWidth, hover.x + 12));

    const axes = useMemo(
        () => (
            <>
                {xTicks.map((tick) => {
                    const tx = x(tick);
                    const anchor = tx - left < 18 ? 'start' : right - tx < 18 ? 'end' : 'middle';
                    return (
                        <g key={`x-${tick}`}>
                            <line
                                x1={tx}
                                x2={tx}
                                y1={plotTop}
                                y2={plotBottom}
                                stroke="var(--line)"
                            />
                            <text x={tx} y={height - 6} textAnchor={anchor}>
                                {tick}
                            </text>
                        </g>
                    );
                })}
                {ticks.map((tick) => (
                    <g key={`y-${tick}`}>
                        <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
                        <text x={left - 8} y={y(tick) + 4} textAnchor="end">
                            {formatAxisTick(tick, decimals)}
                        </text>
                    </g>
                ))}
                {boundaries.map((boundary) => (
                    <line
                        key={`seg-${boundary}`}
                        x1={x(boundary)}
                        x2={x(boundary)}
                        y1={plotTop}
                        y2={plotBottom}
                        stroke="var(--line-strong-hover)"
                        strokeDasharray="3 3"
                    />
                ))}
            </>
        ),
        [xTicks, x, left, right, plotTop, plotBottom, height, ticks, decimals, y, boundaries],
    );
    const paths = useMemo(
        () => (
            <>
                {(['saved', 'current'] as const).flatMap((key) =>
                    key === 'saved' && !compare
                        ? []
                        : plotPointRuns(visible, key).map((run) => (
                              <polyline
                                  key={key + run[0]!.x}
                                  points={run
                                      .map((point) => x(point.x) + ',' + y(point.y))
                                      .join(' ')}
                                  fill="none"
                                  stroke={key === 'saved' ? 'var(--info)' : 'var(--accent)'}
                                  strokeDasharray={key === 'saved' ? '5 4' : undefined}
                                  strokeWidth={key === 'current' ? 2 : 1}
                                  vectorEffect="non-scaling-stroke"
                              />
                          )),
                )}
                {view.showPoints &&
                    visible.map((p) => (
                        <g key={`pt-${p.x}`}>
                            {compare && typeof p.saved === 'number' && Number.isFinite(p.saved) && (
                                <circle cx={x(p.x)} cy={y(p.saved)} r={2.5} fill="var(--info)" />
                            )}
                            {typeof p.current === 'number' && Number.isFinite(p.current) && (
                                <circle
                                    cx={x(p.x)}
                                    cy={y(p.current)}
                                    r={2.5}
                                    fill="var(--accent)"
                                />
                            )}
                        </g>
                    ))}
            </>
        ),
        [compare, visible, view.showPoints, x, y],
    );
    const sample = Math.max(xRange[0], Math.min(xRange[1], sampleX ?? xRange[0]));
    const sampled = visible.find((point) => point.x === sample);

    return (
        <div className={`plot-stage${view.xWidthPercent < 100 ? ' is-squished' : ''}`}>
            <div
                className="plot-canvas"
                ref={canvasRef}
                style={{ width: `${view.xWidthPercent}%`, height }}
            >
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    style={{ height }}
                    className={canZoom ? 'is-zoomable' : undefined}
                    tabIndex={0}
                    onKeyDown={(event) => {
                        // ←/→ scrub the sample readout while the plot has focus.
                        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                        event.preventDefault();
                        const step = event.key === 'ArrowRight' ? 1 : -1;
                        setSampleX(Math.max(xRange[0], Math.min(xRange[1], sample + step)));
                    }}
                    role="img"
                    aria-label={`${fieldLabel}${reciprocal ? ` (${reciprocalLabel})` : ''} curve plot ${xRange[0]} to ${xRange[1]}; working copy${compare ? ' and saved overlay' : ''}`}
                    onPointerDown={(e) => {
                        if (e.button !== 0 || !canZoom || dragStart.current) return;
                        const box = e.currentTarget.getBoundingClientRect();
                        const px = e.clientX - box.left,
                            py = e.clientY - box.top;
                        if (px < left || px > right || py < plotTop || py > plotBottom) return;
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                        const next = { startPx: px, currentPx: px, pointerId: e.pointerId };
                        dragStart.current = next;
                        setDrag(next);
                    }}
                    onPointerMove={(e) => {
                        const box = e.currentTarget.getBoundingClientRect();
                        pointer.current = {
                            x: e.clientX - box.left,
                            y: e.clientY - box.top,
                            id: e.pointerId,
                        };
                        if (frame.current !== null) return;
                        frame.current = requestAnimationFrame(() => {
                            frame.current = null;
                            const { x: px, y: py, id } = pointer.current;
                            const start = dragStart.current;
                            if (
                                !start &&
                                (px < left || px > right || py < plotTop || py > plotBottom)
                            ) {
                                setHover(null);
                                return;
                            }
                            setHover({
                                x: px,
                                y: py,
                                domainX: pixelToDomainX(px, left, plotWidth, xRange),
                            });
                            if (start?.pointerId === id) setDrag({ ...start, currentPx: px });
                        });
                    }}
                    onPointerUp={(e) => {
                        const start = dragStart.current;
                        if (!start || e.pointerId !== start.pointerId) return;
                        const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
                        e.currentTarget.releasePointerCapture?.(e.pointerId);
                        cancelFrame();
                        dragStart.current = null;
                        setDrag(null);
                        if (Math.abs(px - start.startPx) >= 6) {
                            const startX = pixelToDomainX(start.startPx, left, plotWidth, xRange);
                            const endX = pixelToDomainX(px, left, plotWidth, xRange);
                            if (startX !== endX) {
                                setHover(null);
                                onZoomRange(clampXRange(domain, startX, endX));
                            }
                        }
                    }}
                    onLostPointerCapture={() => {
                        cancelFrame();
                        dragStart.current = null;
                        setDrag(null);
                    }}
                    onPointerLeave={() => {
                        if (!dragStart.current) {
                            cancelFrame();
                            setHover(null);
                        }
                    }}
                    onDoubleClick={() => {
                        if (isPlotZoomed(xRange, domain)) onResetZoom();
                    }}
                >
                    {axes}
                    {dragActive && (
                        <rect
                            className="plot-selection"
                            x={dragLeft}
                            y={plotTop}
                            width={Math.max(1, dragRight - dragLeft)}
                            height={plotHeight}
                        />
                    )}
                    {paths}
                    {ghostX !== undefined && ghostX >= xRange[0] && ghostX <= xRange[1] && (
                        <line
                            className="plot-ghost"
                            x1={x(ghostX)}
                            x2={x(ghostX)}
                            y1={plotTop}
                            y2={plotBottom}
                            stroke="var(--warning)"
                            strokeDasharray="4 3"
                        />
                    )}
                    {point && !dragActive && (
                        <g>
                            <line
                                x1={x(point.x)}
                                x2={x(point.x)}
                                y1={plotTop}
                                y2={plotBottom}
                                stroke="var(--text-2)"
                                strokeDasharray="2 3"
                            />
                            {typeof point.current === 'number' &&
                                Number.isFinite(point.current) && (
                                    <>
                                        <line
                                            x1={left}
                                            x2={right}
                                            y1={y(point.current)}
                                            y2={y(point.current)}
                                            stroke="var(--text-2)"
                                            strokeDasharray="2 3"
                                        />
                                        <circle
                                            cx={x(point.x)}
                                            cy={y(point.current)}
                                            r={4}
                                            fill="var(--accent)"
                                            stroke="var(--surface-inset)"
                                            strokeWidth={1.5}
                                        />
                                    </>
                                )}
                            {compare &&
                                typeof point.saved === 'number' &&
                                Number.isFinite(point.saved) && (
                                    <circle
                                        cx={x(point.x)}
                                        cy={y(point.saved)}
                                        r={3.5}
                                        fill="var(--info)"
                                        stroke="var(--surface-inset)"
                                        strokeWidth={1.5}
                                    />
                                )}
                        </g>
                    )}
                </svg>
                {hover && dragRange && (
                    <span
                        className="plot-tooltip"
                        style={{
                            left: tooltipLeft,
                            top: Math.max(0, hover.y - 30),
                        }}
                    >
                        Zoom x {dragRange[0]}–{dragRange[1]}
                    </span>
                )}
                {point && hover && !dragRange && (
                    <span
                        className="plot-tooltip"
                        style={{
                            left: tooltipLeft,
                            top: Math.max(0, hover.y - 30),
                        }}
                    >
                        x {point.x} · {reciprocal ? '1/y' : 'y'}{' '}
                        {formatPlotNumber(point.current, valueFormat)}
                        {compare ? (
                            <>
                                {' '}
                                · saved {formatPlotNumber(point.saved, valueFormat)}
                                {delta !== undefined && ` (${delta})`}
                            </>
                        ) : (
                            reciprocal && rawPoint && <> · y {formatPlotNumber(rawPoint.current)}</>
                        )}
                    </span>
                )}
            </div>
            {/* One bar under the plot: the probe (fine pointers type x: x [ 50 ] → y 3.000; coarse
                pointers keep a full-width slider), the series key and toggles, then the view
                actions. Every slot is reserved, so no state change moves the bar. */}
            <div className="plot-bar">
                <div className="plot-probe">
                    <label className="plot-sample-typed">
                        <span className="mono">x</span>
                        <input
                            type="text"
                            inputMode="numeric"
                            className="mono"
                            aria-label={fieldLabel + ' sample stat value'}
                            value={sampleText ?? String(sample)}
                            onFocus={(event) => event.currentTarget.select()}
                            onChange={(event) => {
                                setSampleText(event.target.value);
                                const next = Number(event.target.value);
                                if (
                                    /^\d+$/.test(event.target.value.trim()) &&
                                    next >= xRange[0] &&
                                    next <= xRange[1]
                                )
                                    setSampleX(next);
                            }}
                            onBlur={() => setSampleText(undefined)}
                            onKeyDown={(event) => {
                                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                                    event.preventDefault();
                                    setSampleText(undefined);
                                    const step = event.key === 'ArrowUp' ? 1 : -1;
                                    setSampleX(
                                        Math.max(xRange[0], Math.min(xRange[1], sample + step)),
                                    );
                                }
                            }}
                        />
                    </label>
                    <label className="plot-sample-range">
                        <span className="plot-sample-x mono">x {sample}</span>
                        <input
                            type="range"
                            min={xRange[0]}
                            max={xRange[1]}
                            value={sample}
                            aria-label={fieldLabel + ' sample stat value slider'}
                            aria-valuetext={
                                sample + ': ' + formatPlotNumber(sampled?.current, valueFormat)
                            }
                            onChange={(event) => setSampleX(Number(event.target.value))}
                        />
                    </label>
                    <output className="mono plot-probe-value">
                        <span className="muted" aria-hidden="true">
                            →{' '}
                        </span>
                        <span className="muted">{reciprocal ? '1/y' : 'y'}</span>{' '}
                        {formatPlotNumber(sampled?.current, valueFormat)}
                        {compare && (
                            <span className="info">
                                {' '}
                                · saved {formatPlotNumber(sampled?.saved, valueFormat)}
                            </span>
                        )}
                    </output>
                </div>
                <div className="plot-series">{series}</div>
                <div className="plot-actions">{actions}</div>
            </div>
        </div>
    );
}

function PlotControls({
    fieldLabel,
    reciprocalLabel,
    domain,
    view,
    defaults,
    hasSavedDefault,
    heightRange,
    hasSegments,
    onChange,
    onReset,
    onSetDefault,
    onClearDefault,
}: {
    fieldLabel: string;
    reciprocalLabel?: string;
    domain: Domain;
    view: PlotViewState;
    defaults: PlotViewPreferences;
    hasSavedDefault: boolean;
    heightRange: readonly [number, number];
    hasSegments: boolean;
    onChange(next: PlotViewState): void;
    onReset(): void;
    onSetDefault(): void;
    onClearDefault(): void;
}) {
    const xRange = clampXRange(domain, view.xRange[0], view.xRange[1]);
    const [fromDraft, setFromDraft] = useState(String(xRange[0]));
    const [toDraft, setToDraft] = useState(String(xRange[1]));

    useEffect(() => {
        setFromDraft(String(xRange[0]));
        setToDraft(String(xRange[1]));
    }, [xRange[0], xRange[1]]);

    const canZoom = domain[1] > domain[0];
    const zoomed = isPlotZoomed(xRange, domain);
    const span = xRange[1] - xRange[0];
    const panStep = Math.max(1, Math.round(span * 0.25));

    function commitRange(rawFrom: string, rawTo: string) {
        const parsedFrom = rawFrom.trim() === '' ? domain[0] : Number(rawFrom);
        const parsedTo = rawTo.trim() === '' ? domain[1] : Number(rawTo);
        const next = clampXRange(domain, parsedFrom, parsedTo);
        setFromDraft(String(next[0]));
        setToDraft(String(next[1]));
        onChange({ ...view, xRange: next });
    }

    const widthId = useId(),
        heightId = useId(),
        noteId = useId();
    return (
        <div className="plot-controls" role="group" aria-label={`${fieldLabel} plot view controls`}>
            <div className="plot-form">
                <label htmlFor={widthId}>Width</label>
                <input
                    id={widthId}
                    type="range"
                    aria-label={`${fieldLabel} X-axis width`}
                    min={X_WIDTH_RANGE[0]}
                    max={X_WIDTH_RANGE[1]}
                    step={5}
                    value={view.xWidthPercent}
                    onChange={(e) =>
                        onChange({ ...view, xWidthPercent: clampXWidth(Number(e.target.value)) })
                    }
                />
                <span className="mono plot-form-value">{view.xWidthPercent}%</span>
                <label htmlFor={heightId}>Height</label>
                <input
                    id={heightId}
                    type="range"
                    aria-label={`${fieldLabel} plot height`}
                    min={heightRange[0]}
                    max={heightRange[1]}
                    step={10}
                    value={view.height}
                    onChange={(e) =>
                        onChange({
                            ...view,
                            height: clampPlotHeight(Number(e.target.value), heightRange),
                        })
                    }
                />
                <span className="mono plot-form-value">{view.height}px</span>
                {canZoom && (
                    <>
                        <span className="plot-form-label">X range</span>
                        <div className="plot-range-group">
                            <span className="plot-range-inputs">
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    aria-label={`${fieldLabel} X range start`}
                                    min={domain[0]}
                                    max={domain[1]}
                                    step={1}
                                    value={fromDraft}
                                    onChange={(e) => setFromDraft(e.target.value)}
                                    onBlur={() => commitRange(fromDraft, toDraft)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitRange(fromDraft, toDraft);
                                    }}
                                />
                                <span className="muted" aria-hidden="true">
                                    –
                                </span>
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    aria-label={`${fieldLabel} X range end`}
                                    min={domain[0]}
                                    max={domain[1]}
                                    step={1}
                                    value={toDraft}
                                    onChange={(e) => setToDraft(e.target.value)}
                                    onBlur={() => commitRange(fromDraft, toDraft)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') commitRange(fromDraft, toDraft);
                                    }}
                                />
                            </span>
                            <span className="plot-range-steps">
                                <button
                                    type="button"
                                    className="plot-mini-button"
                                    aria-label="Zoom out"
                                    disabled={!zoomed}
                                    onClick={() =>
                                        onChange({ ...view, xRange: zoomXRange(domain, xRange, 2) })
                                    }
                                >
                                    −
                                </button>
                                <button
                                    type="button"
                                    className="plot-mini-button"
                                    aria-label="Zoom in"
                                    disabled={span <= 1}
                                    onClick={() =>
                                        onChange({
                                            ...view,
                                            xRange: zoomXRange(domain, xRange, 0.5),
                                        })
                                    }
                                >
                                    +
                                </button>
                                <button
                                    type="button"
                                    className="plot-mini-button"
                                    aria-label="Pan left"
                                    disabled={xRange[0] <= domain[0]}
                                    onClick={() =>
                                        onChange({
                                            ...view,
                                            xRange: panXRange(domain, xRange, -panStep),
                                        })
                                    }
                                >
                                    ‹
                                </button>
                                <button
                                    type="button"
                                    className="plot-mini-button"
                                    aria-label="Pan right"
                                    disabled={xRange[1] >= domain[1]}
                                    onClick={() =>
                                        onChange({
                                            ...view,
                                            xRange: panXRange(domain, xRange, panStep),
                                        })
                                    }
                                >
                                    ›
                                </button>
                            </span>
                        </div>
                    </>
                )}
            </div>
            <div className="plot-options">
                <label className="check">
                    <input
                        type="checkbox"
                        checked={view.includeZero}
                        onChange={(e) => onChange({ ...view, includeZero: e.target.checked })}
                    />
                    Start y-axis at 0
                </label>
                <label className="check">
                    <input
                        type="checkbox"
                        checked={view.showPoints}
                        onChange={(e) => onChange({ ...view, showPoints: e.target.checked })}
                    />
                    Show points
                </label>
                {hasSegments && (
                    <label className="check">
                        <input
                            type="checkbox"
                            checked={view.showBoundaries}
                            onChange={(e) =>
                                onChange({ ...view, showBoundaries: e.target.checked })
                            }
                        />
                        Show segment boundaries
                    </label>
                )}
            </div>
            <div className="plot-defaults">
                <button
                    type="button"
                    className="plot-reset-button"
                    disabled={isPlotViewAtDefault(view, domain, defaults, Boolean(reciprocalLabel))}
                    onClick={onReset}
                >
                    Reset view
                </button>
                <span className="plot-defaults-end">
                    <button
                        type="button"
                        className="plot-reset-button"
                        aria-describedby={noteId}
                        disabled={matchesPlotPreferences(view, defaults, Boolean(reciprocalLabel))}
                        onClick={onSetDefault}
                    >
                        Save as my default
                    </button>
                    <button
                        type="button"
                        className="plot-reset-button"
                        disabled={!hasSavedDefault}
                        onClick={onClearDefault}
                    >
                        Clear my default
                    </button>
                </span>
                <span className="plot-defaults-note" id={noteId}>
                    Your default applies to every plot in this browser.
                </span>
            </div>
        </div>
    );
}

/**
 * The curve plot with one bar under it: the `x → y` probe, the series (`― Working`, a `Saved`
 * toggle for the overlay that is drawn once the curve differs from the branch, an optional `1/y`
 * toggle) and the actions (a reserved Reset zoom, View for the anchored settings drawer, Enlarge).
 */
export default function CurvePlot({
    plot,
    domain,
    compare,
    fieldLabel = 'Curve',
    reciprocalLabel,
    segments,
    ghostX,
    savedState = 'none',
    showSaved = true,
    onShowSavedChange,
}: {
    plot: PlotPoint[];
    domain: Domain;
    /** Draw the saved overlay (the curve differs and Saved is on). */
    compare: boolean;
    fieldLabel?: string;
    reciprocalLabel?: string;
    segments?: readonly CurveSegment[];
    ghostX?: number | undefined;
    savedState?: 'none' | 'same' | 'differs';
    showSaved?: boolean;
    onShowSavedChange?(show: boolean): void;
}) {
    const hasReciprocal = Boolean(reciprocalLabel);
    const builtInInline = builtInPlotPreferences(INLINE_DEFAULT_HEIGHT);
    const builtInModal = builtInPlotPreferences(MODAL_DEFAULT_HEIGHT);

    const [savedInlineDefault, setSavedInlineDefault] = useState<PlotViewPreferences | null>(() =>
        loadPlotDefault('inline'),
    );
    const [savedModalDefault, setSavedModalDefault] = useState<PlotViewPreferences | null>(() =>
        loadPlotDefault('modal'),
    );
    const inlineDefaults = savedInlineDefault ?? builtInInline;
    const modalDefaults = savedModalDefault ?? builtInModal;
    const inlineDefaultsRef = useRef(inlineDefaults);
    inlineDefaultsRef.current = inlineDefaults;
    const modalDefaultsRef = useRef(modalDefaults);
    modalDefaultsRef.current = modalDefaults;

    const [inlineView, setInlineView] = useState<PlotViewState>(() =>
        applyPlotPreferences(domain, loadPlotDefault('inline') ?? builtInInline),
    );
    const [showInlineControls, setShowInlineControls] = useState(false);
    const settingsId = useId();
    const viewButton = useRef<HTMLButtonElement>(null);
    const viewPanel = useRef<HTMLDivElement>(null);
    // The drawer closes on Escape (below) and on a press anywhere outside it. On phones the
    // settings open in the flow under the plot (position: static): a press outside them is usually
    // the start of a scroll, so they stay open until View or Escape closes them.
    useEffect(() => {
        if (!showInlineControls) return;
        // On phones the settings open in the flow under the plot: bring them into view.
        if (viewPanel.current && getComputedStyle(viewPanel.current).position === 'static')
            viewPanel.current.scrollIntoView({ block: 'nearest' });
        const close = (event: PointerEvent) => {
            const target = event.target as Node;
            if (viewPanel.current?.contains(target) || viewButton.current?.contains(target)) return;
            if (viewPanel.current && getComputedStyle(viewPanel.current).position === 'static')
                return;
            setShowInlineControls(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [showInlineControls]);
    const [expanded, setExpanded] = useState(false);
    const [modalView, setModalView] = useState<PlotViewState>(() =>
        applyPlotPreferences(domain, loadPlotDefault('modal') ?? builtInModal),
    );

    useEffect(
        () =>
            subscribePlotDefault('inline', (nextSaved) => {
                const prevDefaults = inlineDefaultsRef.current;
                const nextDefaults = nextSaved ?? builtInPlotPreferences(INLINE_DEFAULT_HEIGHT);
                setSavedInlineDefault(nextSaved);
                setInlineView((prev) =>
                    matchesPlotPreferences(prev, prevDefaults, hasReciprocal)
                        ? { ...nextDefaults, xRange: prev.xRange }
                        : prev,
                );
            }),
        [hasReciprocal],
    );

    useEffect(
        () =>
            subscribePlotDefault('modal', (nextSaved) => {
                const prevDefaults = modalDefaultsRef.current;
                const nextDefaults = nextSaved ?? builtInPlotPreferences(MODAL_DEFAULT_HEIGHT);
                setSavedModalDefault(nextSaved);
                setModalView((prev) =>
                    matchesPlotPreferences(prev, prevDefaults, hasReciprocal)
                        ? { ...nextDefaults, xRange: prev.xRange }
                        : prev,
                );
            }),
        [hasReciprocal],
    );

    useEffect(() => {
        setInlineView((prev) => ({
            ...prev,
            xRange: clampXRange(domain, prev.xRange[0], prev.xRange[1]),
        }));
        setModalView((prev) => ({
            ...prev,
            xRange: clampXRange(domain, prev.xRange[0], prev.xRange[1]),
        }));
    }, [domain[0], domain[1]]);

    const hasSegments = (segments?.length ?? 0) > 1;
    const inlineZoomed = isPlotZoomed(inlineView.xRange, domain);
    const inlineCustom = !isPlotViewAtDefault(inlineView, domain, inlineDefaults, hasReciprocal);

    function openEnlarged() {
        const xRange = clampXRange(domain, inlineView.xRange[0], inlineView.xRange[1]);
        const inlineModified = !matchesPlotPreferences(inlineView, inlineDefaults, hasReciprocal);
        if (savedModalDefault && !inlineModified) {
            setModalView({ ...savedModalDefault, xRange });
        } else {
            setModalView({
                ...inlineView,
                height: clampPlotHeight(
                    Math.max(modalDefaults.height, inlineView.height),
                    MODAL_HEIGHT_RANGE,
                ),
                xRange,
            });
        }
        setExpanded(true);
    }

    function saveInlineAsDefault() {
        const next = extractPlotPreferences(inlineView, INLINE_HEIGHT_RANGE, {
            hasReciprocal,
            previousReciprocal: savedInlineDefault?.reciprocal ?? false,
        });
        savePlotDefault('inline', next);
    }

    function saveModalAsDefault() {
        const next = extractPlotPreferences(modalView, MODAL_HEIGHT_RANGE, {
            hasReciprocal,
            previousReciprocal: savedModalDefault?.reciprocal ?? false,
        });
        savePlotDefault('modal', next);
    }

    const savedOn = savedState === 'differs' && showSaved;
    const reciprocalToggle = (
        view: PlotViewState,
        setView: (update: (prev: PlotViewState) => PlotViewState) => void,
    ) =>
        reciprocalLabel && (
            <button
                type="button"
                className="plot-toggle"
                aria-pressed={view.reciprocal}
                aria-label={`${fieldLabel} ${reciprocalLabel}`}
                onClick={() => setView((prev) => ({ ...prev, reciprocal: !prev.reciprocal }))}
            >
                1/y
            </button>
        );

    return (
        <div
            className="plot"
            onKeyDown={(event) => {
                if (event.key === 'Escape' && showInlineControls) {
                    event.stopPropagation();
                    setShowInlineControls(false);
                    viewButton.current?.focus();
                }
            }}
        >
            <PlotSurface
                plot={plot}
                domain={domain}
                compare={compare}
                fieldLabel={fieldLabel}
                {...(reciprocalLabel ? { reciprocalLabel } : {})}
                {...(segments ? { segments } : {})}
                view={inlineView}
                ghostX={ghostX}
                onZoomRange={(xRange) => setInlineView((prev) => ({ ...prev, xRange }))}
                onResetZoom={() =>
                    setInlineView((prev) => ({ ...prev, xRange: [domain[0], domain[1]] }))
                }
                series={
                    <>
                        <span className={`plot-key${savedOn ? ' is-compared' : ''}`}>
                            <span className="success" aria-hidden="true">
                                ―
                            </span>{' '}
                            Working
                        </span>
                        {/* Both labels share one grid cell, so the slot is as wide as the longer
                            one and switching between them moves nothing. */}
                        <span
                            className="plot-saved-slot"
                            style={savedState === 'none' ? { visibility: 'hidden' } : undefined}
                        >
                            <button
                                type="button"
                                className="plot-toggle plot-saved-toggle"
                                aria-pressed={savedOn}
                                {...(savedState === 'differs'
                                    ? {}
                                    : {
                                          disabled: true,
                                          'aria-hidden': true,
                                          style: { visibility: 'hidden' as const },
                                      })}
                                onClick={() => onShowSavedChange?.(!showSaved)}
                            >
                                <span className="info" aria-hidden="true">
                                    ┄
                                </span>
                                Saved
                            </button>
                            <span
                                className="plot-saved-same"
                                {...(savedState === 'same'
                                    ? {}
                                    : {
                                          'aria-hidden': true,
                                          style: { visibility: 'hidden' as const },
                                      })}
                            >
                                Saved (identical)
                            </span>
                        </span>
                        {reciprocalToggle(inlineView, setInlineView)}
                    </>
                }
                actions={
                    <>
                        <button
                            type="button"
                            className="plot-action-button plot-reset-zoom"
                            {...(inlineZoomed
                                ? {}
                                : {
                                      disabled: true,
                                      'aria-hidden': true,
                                      style: { visibility: 'hidden' as const },
                                  })}
                            onClick={() =>
                                setInlineView((prev) => ({
                                    ...prev,
                                    xRange: [domain[0], domain[1]],
                                }))
                            }
                        >
                            Reset zoom
                        </button>
                        <button
                            type="button"
                            className="plot-action-button plot-view-button"
                            ref={viewButton}
                            aria-controls={settingsId}
                            aria-expanded={showInlineControls}
                            data-custom={inlineCustom || undefined}
                            aria-label={`${fieldLabel} plot view settings${inlineCustom ? ' (changed)' : ''}`}
                            onClick={() => setShowInlineControls((open) => !open)}
                        >
                            View <span aria-hidden="true">{showInlineControls ? '▴' : '▾'}</span>
                        </button>
                        <button
                            type="button"
                            className="plot-action-button"
                            aria-label={`Enlarge ${fieldLabel} plot`}
                            onClick={openEnlarged}
                        >
                            Enlarge
                        </button>
                    </>
                }
            />
            <div
                id={settingsId}
                ref={viewPanel}
                className="plot-view-panel"
                role="group"
                aria-label={`${fieldLabel} plot view settings`}
                hidden={!showInlineControls}
            >
                {showInlineControls && (
                    <PlotControls
                        fieldLabel={fieldLabel}
                        {...(reciprocalLabel ? { reciprocalLabel } : {})}
                        domain={domain}
                        view={inlineView}
                        defaults={inlineDefaults}
                        hasSavedDefault={savedInlineDefault !== null}
                        heightRange={INLINE_HEIGHT_RANGE}
                        hasSegments={hasSegments}
                        onChange={setInlineView}
                        onReset={() => setInlineView(applyPlotPreferences(domain, inlineDefaults))}
                        onSetDefault={saveInlineAsDefault}
                        onClearDefault={() => clearPlotDefault('inline')}
                    />
                )}
            </div>
            {expanded && (
                <Modal
                    title={`${fieldLabel}${reciprocalLabel && modalView.reciprocal ? ` — ${reciprocalLabel}` : ''} (${domain[0]}–${domain[1]})`}
                    className="plot-modal"
                    focusInput={false}
                    onClose={() => setExpanded(false)}
                >
                    <PlotControls
                        fieldLabel={fieldLabel}
                        {...(reciprocalLabel ? { reciprocalLabel } : {})}
                        domain={domain}
                        view={modalView}
                        defaults={modalDefaults}
                        hasSavedDefault={savedModalDefault !== null}
                        heightRange={MODAL_HEIGHT_RANGE}
                        hasSegments={hasSegments}
                        onChange={setModalView}
                        onReset={() => setModalView(applyPlotPreferences(domain, modalDefaults))}
                        onSetDefault={saveModalAsDefault}
                        onClearDefault={() => clearPlotDefault('modal')}
                    />
                    <PlotSurface
                        plot={plot}
                        domain={domain}
                        compare={compare}
                        fieldLabel={fieldLabel}
                        {...(reciprocalLabel ? { reciprocalLabel } : {})}
                        {...(segments ? { segments } : {})}
                        view={modalView}
                        onZoomRange={(xRange) => setModalView((prev) => ({ ...prev, xRange }))}
                        onResetZoom={() =>
                            setModalView((prev) => ({ ...prev, xRange: [domain[0], domain[1]] }))
                        }
                        series={
                            <>
                                <span className="plot-key is-compared">
                                    <span className="success" aria-hidden="true">
                                        ―
                                    </span>{' '}
                                    Working
                                </span>
                                <span
                                    className="plot-key is-compared"
                                    style={compare ? undefined : { visibility: 'hidden' }}
                                >
                                    <span className="info" aria-hidden="true">
                                        ┄
                                    </span>{' '}
                                    Saved
                                </span>
                                {hasSegments && modalView.showBoundaries && (
                                    <span className="plot-key is-compared">
                                        <span aria-hidden="true">┆</span> Segment boundary
                                    </span>
                                )}
                                {reciprocalToggle(modalView, setModalView)}
                            </>
                        }
                        actions={
                            <span className="muted plot-hint">
                                {domain[1] > domain[0]
                                    ? 'Drag to zoom · Double-click to reset · Hover for x / y'
                                    : 'Hover for x / y'}
                            </span>
                        }
                    />
                </Modal>
            )}
        </div>
    );
}
