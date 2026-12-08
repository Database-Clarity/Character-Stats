import { useEffect, useRef, type KeyboardEvent } from 'react';
import { statIds, type StatId } from './data';
import type { DisplayLineMeta, ReferenceLayout } from './draft';
import { StatIcon, StatTooltipCard } from './StatTooltipCard';
import type { TooltipModel } from './tooltip';

interface Props {
    models: Record<StatId, TooltipModel>;
    layout?: ReferenceLayout | undefined;
    lineMetaByStat?: Record<StatId, (DisplayLineMeta | undefined)[]> | undefined;
    compare: boolean;
    /** Shows each tooltip's summary text. */
    summary: boolean;
    /** The stat whose popover is open: the pinned, hovered, or keyboard-focused one. */
    open: StatId | null;
    pinned: StatId | null;
    /** The stat button with keyboard focus, which keeps the roving tab stop. */
    focused: StatId | null;
    onPin: (stat: StatId | null) => void;
    onHover: (stat: StatId | null) => void;
    onFocusStat: (stat: StatId | null) => void;
    /** Readies a weapon from the Mobility tooltip. */
    onHold: (hash: number) => void;
    /** Narrow screens dock the strip at the bottom and show the pinned tooltip in a sheet. */
    sheet: boolean;
}

// Hover intent: wait before the first popover so a pointer passing over the strip opens nothing,
// switch at once while one is open, and close shortly after the pointer leaves.
const OPEN_DELAY = 120;
const CLOSE_DELAY = 80;

/** A stat's value as speech: Mobility can differ between the two activities. */
const spokenValue = ({ value, pvpValue }: TooltipModel) =>
    pvpValue === undefined ? String(value) : `${value} in PvE, ${pvpValue} in PvP`;

/** The seven stats as a character header shows them, each with its tooltip attached. */
export function StatStrip(props: Props) {
    const { models, layout, lineMetaByStat, compare, summary, open, pinned, focused, sheet } =
        props;
    const { onPin, onHover, onFocusStat, onHold } = props;
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    const timer = useRef<number | undefined>(undefined);
    const clearTimer = () => window.clearTimeout(timer.current);
    useEffect(() => clearTimer, []);

    useEffect(() => {
        const onKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            clearTimer();
            onPin(null);
            onHover(null);
            onFocusStat(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onPin, onHover, onFocusStat]);

    const enter = (stat: StatId) => {
        clearTimer();
        if (open !== null) return onHover(stat);
        timer.current = window.setTimeout(() => onHover(stat), OPEN_DELAY);
    };
    const leave = () => {
        clearTimer();
        timer.current = window.setTimeout(() => onHover(null), CLOSE_DELAY);
    };

    const onArrow = (event: KeyboardEvent, index: number) => {
        const last = statIds.length - 1;
        const next = {
            ArrowLeft: index ? index - 1 : last,
            ArrowRight: index === last ? 0 : index + 1,
            Home: 0,
            End: last,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        buttons.current[next]?.focus();
        if (pinned) onPin(statIds[next]!);
    };

    return (
        <section
            className="strip"
            role="toolbar"
            aria-label="Character stats"
            onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') leave();
            }}
        >
            {statIds.map((stat, index) => {
                const model = models[stat];
                const shown = !sheet && open === stat;
                return (
                    <div
                        className="strip-slot"
                        key={stat}
                        // Focus may move into the popover: its tooltip stays open for that.
                        onBlur={(event) => {
                            if (!event.currentTarget.contains(event.relatedTarget))
                                onFocusStat(null);
                        }}
                    >
                        <button
                            type="button"
                            className="strip-stat"
                            ref={(node) => {
                                buttons.current[index] = node;
                            }}
                            tabIndex={stat === (pinned ?? focused ?? statIds[0]) ? 0 : -1}
                            aria-label={`${stat} ${spokenValue(model)}${model.hidden ? ', hidden stat' : ''}`}
                            aria-pressed={pinned === stat}
                            aria-describedby={shown ? 'stat-popover' : undefined}
                            data-open={shown}
                            onPointerEnter={(event) => {
                                if (event.pointerType === 'mouse') enter(stat);
                            }}
                            onFocus={(event) => {
                                if (event.currentTarget.matches(':focus-visible'))
                                    onFocusStat(stat);
                            }}
                            onKeyDown={(event) => onArrow(event, index)}
                            onClick={() => onPin(pinned === stat ? null : stat)}
                        >
                            <StatIcon stat={stat} size={20} />
                            {model.pvpValue === undefined ? (
                                <b className={model.enhanced ? 'gold' : undefined}>{model.value}</b>
                            ) : (
                                <b className="split">
                                    <span data-activity="PvE">{model.value}</span>
                                    <i>/</i>
                                    <span data-activity="PvP">{model.pvpValue}</span>
                                </b>
                            )}
                            <span className="label">{stat}</span>
                        </button>
                        {shown && (
                            <div
                                className="popover"
                                role="tooltip"
                                id="stat-popover"
                                data-enhanced={model.enhanced}
                                // The pointer may rest on the popover: it holds a control.
                                onPointerEnter={(event) => {
                                    if (event.pointerType === 'mouse') enter(stat);
                                }}
                            >
                                <StatTooltipCard
                                    model={model}
                                    compare={compare}
                                    summary={summary}
                                    layout={layout}
                                    lineMeta={lineMetaByStat?.[stat]}
                                    onHold={onHold}
                                />
                            </div>
                        )}
                    </div>
                );
            })}
            <small>
                {pinned
                    ? `${pinned} pinned · Esc or click it again to release`
                    : 'Hover a stat for its tooltip · click to pin · ← → to move'}
            </small>
        </section>
    );
}

/**
 * Touch layout: the pinned tooltip in a sheet above the docked stat bar, as tall as the tooltip
 * needs up to a share of the screen. The bar switches stats and closes the sheet; the card's own
 * close button does too.
 */
export function TooltipSheet({
    models,
    layout,
    lineMetaByStat,
    compare,
    summary,
    stat,
    onPin,
    onHold,
}: Pick<
    Props,
    'models' | 'layout' | 'lineMetaByStat' | 'compare' | 'summary' | 'onPin' | 'onHold'
> & {
    stat: StatId;
}) {
    const model = models[stat];
    return (
        <div className="sheet" role="region" aria-label="Stat tooltip">
            <p className="sr-only" aria-live="polite">
                {`${stat} ${spokenValue(model)} tooltip`}
            </p>
            <div className="sheet-body">
                <StatTooltipCard
                    key={stat}
                    model={model}
                    compare={compare}
                    summary={summary}
                    layout={layout}
                    lineMeta={lineMetaByStat?.[stat]}
                    onHold={onHold}
                    onClose={() => onPin(null)}
                />
            </div>
        </div>
    );
}
