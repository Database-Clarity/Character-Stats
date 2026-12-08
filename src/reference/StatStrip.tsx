import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { statIds, type StatId } from './data';
import { StatIcon, StatTooltipCard } from './StatTooltipCard';
import type { TooltipModel } from './tooltip';

interface Props {
    models: Record<StatId, TooltipModel>;
    compare: boolean;
    pinned: StatId | null;
    onPin: (stat: StatId | null) => void;
    /** Narrow screens show the pinned tooltip in a bottom sheet instead of a popover. */
    sheet: boolean;
}

/** The seven stats as a character header shows them, each with its tooltip attached. */
export function StatStrip({ models, compare, pinned, onPin, sheet }: Props) {
    const [hovered, setHovered] = useState<StatId | null>(null);
    const [focused, setFocused] = useState<StatId | null>(null);
    const buttons = useRef<(HTMLButtonElement | null)[]>([]);
    // A pin holds its tooltip open while the pointer goes to the loadout controls.
    const open = sheet ? null : (pinned ?? hovered ?? focused);

    useEffect(() => {
        const onKeyDown = (event: globalThis.KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            onPin(null);
            setHovered(null);
            setFocused(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onPin]);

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
            onPointerLeave={() => setHovered(null)}
        >
            {statIds.map((stat, index) => {
                const model = models[stat];
                return (
                    <div className="strip-slot" key={stat}>
                        <button
                            type="button"
                            className="strip-stat"
                            ref={(node) => {
                                buttons.current[index] = node;
                            }}
                            tabIndex={stat === (pinned ?? focused ?? statIds[0]) ? 0 : -1}
                            aria-label={`${stat} ${model.value}${model.hidden ? ', hidden stat' : ''}`}
                            aria-pressed={pinned === stat}
                            aria-describedby={open === stat ? 'stat-popover' : undefined}
                            data-open={open === stat}
                            onPointerEnter={(event) => {
                                if (event.pointerType === 'mouse') setHovered(stat);
                            }}
                            onFocus={(event) => {
                                if (event.currentTarget.matches(':focus-visible')) setFocused(stat);
                            }}
                            onBlur={() => setFocused(null)}
                            onKeyDown={(event) => onArrow(event, index)}
                            onClick={() => onPin(pinned === stat ? null : stat)}
                        >
                            <StatIcon stat={stat} size={20} />
                            {/* Keyed by value, like the tooltip's cells: see ValueCell. */}
                            <b key={model.value} className={model.enhanced ? 'gold' : undefined}>
                                {model.value}
                            </b>
                            <span className="label">{stat}</span>
                        </button>
                        {open === stat && (
                            <div className="popover" role="tooltip" id="stat-popover">
                                <StatTooltipCard model={model} compare={compare} />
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

/** Touch layout: the pinned tooltip in a fixed-height sheet with thumb-reach stat switching. */
export function TooltipSheet({
    models,
    compare,
    stat,
    onPin,
}: Pick<Props, 'models' | 'compare' | 'onPin'> & { stat: StatId }) {
    return (
        <div className="sheet" role="dialog" aria-label={stat + ' tooltip'}>
            <div className="sheet-bar" role="toolbar" aria-label="Stat tooltips">
                {statIds.map((id) => (
                    <button
                        key={id}
                        type="button"
                        aria-label={id}
                        aria-pressed={id === stat}
                        onClick={() => onPin(id)}
                    >
                        <StatIcon stat={id} size={20} />
                    </button>
                ))}
                <button type="button" aria-label="Close tooltip" onClick={() => onPin(null)}>
                    ✕
                </button>
            </div>
            <div className="sheet-body">
                <StatTooltipCard key={stat} model={models[stat]} compare={compare} />
            </div>
        </div>
    );
}
