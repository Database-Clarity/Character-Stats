import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { statIds, type StatId } from './data';
import { IntegrationNote } from './IntegrationNote';
import { LoadoutDeck, Segmented } from './LoadoutDeck';
import { presets, type Loadout } from './loadout';
import { SHEET_LINES, StatStrip, TooltipSheet } from './StatStrip';
import { LEGEND_LINES, LegendCard, StatTooltipCard } from './StatTooltipCard';
import { RESERVED_LINES, buildTooltip, type TooltipModel } from './tooltip';

const narrow = '(max-width: 719px)';
const watchNarrow = (notify: () => void) => {
    const query = window.matchMedia(narrow);
    query.addEventListener('change', notify);
    return () => query.removeEventListener('change', notify);
};

const activities = ['PvE', 'PvP'] as const;

export default function App() {
    const [loadout, setLoadout] = useState<Loadout>(presets[0]!.loadout);
    const [compare, setCompare] = useState(true);
    const [pinned, setPinned] = useState<StatId | null>(null);
    const [hovered, setHovered] = useState<StatId | null>(null);
    const [focused, setFocused] = useState<StatId | null>(null);
    const sheet = useSyncExternalStore(watchNarrow, () => window.matchMedia(narrow).matches);
    const models = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [stat, buildTooltip(loadout, stat)]),
            ) as Record<StatId, TooltipModel>,
        [loadout],
    );
    // A pin holds its tooltip open while the pointer goes to the loadout controls.
    const open = sheet ? null : (pinned ?? hovered ?? focused);
    const sheetStat = sheet ? pinned : null;
    return (
        <>
            <header className="bar">
                <img src={logo} width={18} height={18} alt="" />
                <h1>
                    Character Stats <small>stat tooltips</small>
                </h1>
                <Segmented
                    label="Activity"
                    options={activities}
                    value={loadout.activity === 'PVE' ? 'PvE' : 'PvP'}
                    onChange={(next) =>
                        setLoadout((current) => ({
                            ...current,
                            activity: next === 'PvE' ? 'PVE' : 'PVP',
                        }))
                    }
                />
                <button
                    type="button"
                    className="compare"
                    aria-pressed={compare}
                    aria-label="Compare ±10: values ten points below and above"
                    onClick={() => setCompare(!compare)}
                >
                    <span className="compare-word">Compare </span>±10
                </button>
            </header>
            <main
                data-sheet={sheetStat !== null}
                style={{ '--sheet-lines': SHEET_LINES } as CSSProperties}
            >
                <LoadoutDeck loadout={loadout} setLoadout={setLoadout} />
                <StatStrip
                    models={models}
                    compare={compare}
                    open={open}
                    pinned={pinned}
                    focused={focused}
                    onPin={setPinned}
                    onHover={setHovered}
                    onFocusStat={setFocused}
                    sheet={sheet}
                />
                <section aria-labelledby="all-tooltips">
                    <h2 className="label" id="all-tooltips">
                        All seven tooltips <small>· live for this loadout</small>
                    </h2>
                    {/* An open popover spotlights its card here. Opacity and outline only paint. */}
                    <div className="grid" data-dim={open !== null}>
                        {statIds.map((stat) => (
                            <div
                                className="slot"
                                key={stat}
                                data-linked={open === stat}
                                style={{ '--lines': RESERVED_LINES[stat] } as CSSProperties}
                            >
                                <StatTooltipCard model={models[stat]} compare={compare} />
                            </div>
                        ))}
                        <div className="slot" style={{ '--lines': LEGEND_LINES } as CSSProperties}>
                            <LegendCard activity={loadout.activity} />
                        </div>
                    </div>
                </section>
                <IntegrationNote />
            </main>
            {sheetStat && (
                <TooltipSheet
                    models={models}
                    compare={compare}
                    stat={sheetStat}
                    onPin={setPinned}
                />
            )}
        </>
    );
}
