import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { statIds, type StatId } from './data';
import type { DisplayLineMeta, ReferenceLayout } from './draft';
import { placePopover } from './geometry';
import { StatIcon, StatTooltipCard } from './StatTooltipCard';
import type { TooltipModel } from './tooltip';

interface Props {
    models: Record<StatId, TooltipModel>;
    layout?: ReferenceLayout | undefined;
    lineMetaByStat?: Record<StatId, (DisplayLineMeta | undefined)[]> | undefined;
    /** The stat whose popover is open: the pinned, hovered, or keyboard-focused one. */
    open: StatId | null;
    pinned: StatId | null;
    /** The stat button with keyboard focus, which keeps the roving tab stop. */
    focused: StatId | null;
    /** Stats whose tooltip has been opened. The others carry a dot. */
    seen: ReadonlySet<StatId>;
    onPin: (stat: StatId | null) => void;
    onHover: (stat: StatId | null) => void;
    onFocusStat: (stat: StatId | null) => void;
    /** Readies a weapon from the Mobility tooltip. */
    onHold: (hash: number) => void;
    /**
     * `hover` opens tooltips beside the strip. `sheet`, on phones, docks the strip at the bottom
     * and shows them above it. `edit` only chooses which tooltip is being edited.
     */
    mode: 'hover' | 'sheet' | 'edit';
}

// Hover intent: wait before the first popover so a pointer passing over the strip opens nothing,
// switch at once while one is open, and close shortly after the pointer leaves.
const OPEN_DELAY = 90;
const CLOSE_DELAY = 160;

const GAP = 10;
const EDGE = 8;
const COLUMN = 420;
const MAX_COLUMNS = 4;

/** A stat's value as speech: Mobility can differ between the two activities. */
const spokenValue = ({ value, pvpValue }: TooltipModel) =>
    pvpValue === undefined ? String(value) : `${value} in PvE, ${pvpValue} in PvP`;

/**
 * Keeps a tooltip whole on the screen: below its stat when it fits there, and in as many columns
 * side by side as that takes. It is measured again whenever its content or the window changes.
 */
function usePlacement(
    anchor: RefObject<HTMLElement | null>,
    popover: RefObject<HTMLElement | null>,
) {
    const place = useRef(() => {
        const box = popover.current;
        const stat = anchor.current?.getBoundingClientRect();
        if (!box || !stat) return;
        // The body, because the root's width includes the space kept for the scroll bar.
        const { clientWidth } = document.body;
        const { clientHeight } = document.documentElement;
        const bar = document.querySelector('.bar')?.getBoundingClientRect().bottom ?? 0;
        const limit = clientWidth - 2 * EDGE;
        const most = Math.max(1, Math.min(MAX_COLUMNS, Math.floor(limit / (COLUMN - 40))));
        const width = (columns: number) => Math.min(columns * COLUMN, limit);
        const apply = (columns: number) => {
            box.style.width = width(columns) + 'px';
            box.style.setProperty('--tip-cols', String(columns));
        };
        const scrolled = box.scrollTop;
        box.style.maxHeight = 'none';
        const heights = Array.from({ length: most }, (_, index) => {
            apply(index + 1);
            return box.scrollHeight + 2;
        });
        const below = clientHeight - stat.bottom - GAP - EDGE;
        const above = stat.top - bar - GAP - EDGE;
        const { columns, side } = placePopover(heights, below, above);
        apply(columns);
        const room = Math.max(160, side === 'below' ? below : above);
        const height = Math.min(heights[columns - 1]!, room);
        const center = (stat.left + stat.right) / 2;
        const left = Math.max(
            EDGE,
            Math.min(center - width(columns) / 2, clientWidth - width(columns) - EDGE),
        );
        box.style.maxHeight = room + 'px';
        box.style.left = left + 'px';
        box.style.top = (side === 'below' ? stat.bottom + GAP : stat.top - GAP - height) + 'px';
        box.scrollTop = scrolled;
        const caret = box.previousElementSibling as HTMLElement | null;
        if (!caret) return;
        caret.dataset.side = side;
        caret.style.left = center + 'px';
        caret.style.top = (side === 'below' ? stat.bottom : stat.top - GAP) + 'px';
    });
    useLayoutEffect(() => place.current());
    useEffect(() => {
        const update = () => place.current();
        const onScroll = (event: Event) => {
            if (event.target !== popover.current) update();
        };
        window.addEventListener('resize', update);
        window.addEventListener('scroll', onScroll, true);
        return () => {
            window.removeEventListener('resize', update);
            window.removeEventListener('scroll', onScroll, true);
        };
    }, [popover]);
}

function Popover({
    anchor,
    model,
    layout,
    lineMeta,
    onEnter,
    onHold,
    onClose,
}: {
    anchor: RefObject<HTMLElement | null>;
    model: TooltipModel;
    layout: ReferenceLayout | undefined;
    lineMeta: (DisplayLineMeta | undefined)[] | undefined;
    onEnter: () => void;
    onHold: (hash: number) => void;
    onClose: (() => void) | undefined;
}) {
    const box = useRef<HTMLDivElement>(null);
    usePlacement(anchor, box);
    return (
        <>
            {/* Points at the stat, and lets the pointer cross to the tooltip. */}
            <span className="caret" aria-hidden onPointerEnter={onEnter} />
            <div
                className="popover"
                role="tooltip"
                id="stat-popover"
                ref={box}
                // The pointer may rest on the popover: it holds controls.
                onPointerEnter={(event) => event.pointerType === 'mouse' && onEnter()}
            >
                <StatTooltipCard
                    model={model}
                    layout={layout}
                    lineMeta={lineMeta}
                    onHold={onHold}
                    {...(onClose ? { onClose } : {})}
                />
            </div>
        </>
    );
}

/** The seven stats as large tiles, each with its tooltip attached. */
export function StatStrip(props: Props) {
    const { models, layout, lineMetaByStat, open, pinned, focused, seen, mode } = props;
    const { onPin, onHover, onFocusStat, onHold } = props;
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    const timer = useRef<number | undefined>(undefined);
    const clearTimer = () => window.clearTimeout(timer.current);
    useEffect(() => clearTimer, []);

    useEffect(() => {
        if (mode === 'edit') return;
        const close = () => {
            clearTimer();
            onPin(null);
            onHover(null);
            onFocusStat(null);
        };
        const onKeyDown = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && close();
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [mode, onPin, onHover, onFocusStat]);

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

    const openIndex = mode === 'hover' && open ? statIds.indexOf(open) : -1;
    return (
        <div
            className="strip"
            role="toolbar"
            aria-label="Character stats"
            data-mode={mode}
            data-open={openIndex >= 0}
            onPointerLeave={(event) => {
                if (event.pointerType === 'mouse') leave();
            }}
        >
            {statIds.map((stat, index) => {
                const model = models[stat];
                const shown = index === openIndex;
                // A getter, so the popover measures its own stat on its very first layout.
                const own = {
                    get current() {
                        return buttons.current[index] ?? null;
                    },
                };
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
                            data-enhanced={model.enhanced}
                            onPointerEnter={(event) => {
                                if (event.pointerType === 'mouse') enter(stat);
                            }}
                            onFocus={(event) => {
                                if (event.currentTarget.matches(':focus-visible'))
                                    onFocusStat(stat);
                            }}
                            onKeyDown={(event) => onArrow(event, index)}
                            onClick={() => onPin(pinned === stat && mode !== 'edit' ? null : stat)}
                        >
                            <StatIcon stat={stat} size={30} />
                            {model.pvpValue === undefined ? (
                                <b className={model.enhanced ? 'gold' : undefined}>{model.value}</b>
                            ) : (
                                <b className="split">
                                    <span data-activity="PvE">{model.value}</span>
                                    <i>/</i>
                                    <span data-activity="PvP">{model.pvpValue}</span>
                                </b>
                            )}
                            <span className="strip-name">{stat}</span>
                            {mode !== 'edit' && !seen.has(stat) && (
                                <span className="unseen" aria-hidden />
                            )}
                        </button>
                        {shown && (
                            <Popover
                                anchor={own}
                                model={model}
                                layout={layout}
                                lineMeta={lineMetaByStat?.[stat]}
                                onEnter={() => enter(stat)}
                                onHold={onHold}
                                onClose={
                                    pinned === stat
                                        ? () => {
                                              onPin(null);
                                              onHover(null);
                                          }
                                        : undefined
                                }
                            />
                        )}
                    </div>
                );
            })}
        </div>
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
    stat,
    onPin,
    onHold,
}: Pick<Props, 'models' | 'layout' | 'lineMetaByStat' | 'onPin' | 'onHold'> & {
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
                    layout={layout}
                    lineMeta={lineMetaByStat?.[stat]}
                    onHold={onHold}
                    onClose={() => onPin(null)}
                />
            </div>
        </div>
    );
}
