import { useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { statIds, type StatId } from './data';
import { IntegrationNote } from './IntegrationNote';
import { LoadoutDeck, Segmented } from './LoadoutDeck';
import { presets, type Loadout } from './loadout';
import { StatStrip, TooltipSheet } from './StatStrip';
import { StatTooltipCard } from './StatTooltipCard';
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
    const sheet = useSyncExternalStore(watchNarrow, () => window.matchMedia(narrow).matches);
    const models = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [stat, buildTooltip(loadout, stat)]),
            ) as Record<StatId, TooltipModel>,
        [loadout],
    );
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
                    aria-pressed={compare}
                    title="Compare each value ten points below and above the current stat"
                    onClick={() => setCompare(!compare)}
                >
                    ±10
                </button>
            </header>
            <main data-sheet={sheetStat !== null}>
                <LoadoutDeck loadout={loadout} setLoadout={setLoadout} />
                <StatStrip
                    models={models}
                    compare={compare}
                    pinned={pinned}
                    onPin={setPinned}
                    sheet={sheet}
                />
                <section aria-labelledby="all-tooltips">
                    <h2 className="label" id="all-tooltips">
                        All 7 tooltips <small>the component above, for this loadout</small>
                    </h2>
                    <div className="grid">
                        {statIds.map((stat) => (
                            <div
                                className="slot"
                                key={stat}
                                style={{ '--lines': RESERVED_LINES[stat] } as CSSProperties}
                            >
                                <StatTooltipCard model={models[stat]} compare={compare} />
                            </div>
                        ))}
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
