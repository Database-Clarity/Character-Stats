import { useCallback, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { statIds, type StatId } from './data';
import { IntegrationNote } from './IntegrationNote';
import { LoadoutDeck } from './LoadoutDeck';
import { holdWeapon, presets, type Loadout } from './loadout';
import { StatStrip, TooltipSheet } from './StatStrip';
import { LegendCard, StatTooltipCard } from './StatTooltipCard';
import { buildTooltip, type TooltipModel } from './tooltip';

// The widths at which the page fits four, three and two tooltips across. styles.css sets the
// page's width at the same points. Below the last one the page is a single column, and the
// tooltips open in a sheet above the docked stat bar.
const columnQueries = ['(min-width: 1624px)', '(min-width: 1228px)', '(min-width: 720px)'];
const watchColumns = (notify: () => void) => {
    const queries = columnQueries.map((query) => window.matchMedia(query));
    for (const query of queries) query.addEventListener('change', notify);
    return () => {
        for (const query of queries) query.removeEventListener('change', notify);
    };
};
const columnCount = () => {
    const index = columnQueries.findIndex((query) => window.matchMedia(query).matches);
    return index < 0 ? 1 : 4 - index;
};

// Static column assignments keep every column balanced in height without moving cards while
// stats change. Only 3-column needs a custom order because mod-3 stacks Health, Super and
// Mobility (the three tallest tooltips) into column 0.
const threeColumnOrder: readonly (readonly number[])[] = [
    [0, 4, 5], // Health, Class, Weapons
    [1, 3, 7], // Melee, Super, Legend
    [2, 6], // Grenade, Mobility
];

function dealColumns<T>(cards: readonly T[], columns: number): T[][] {
    if (columns === 3) {
        return threeColumnOrder.map((indices) => indices.map((index) => cards[index]!));
    }
    return Array.from({ length: columns }, (_, column) =>
        cards.filter((_, index) => index % columns === column),
    );
}

export default function App() {
    const [loadout, setLoadout] = useState<Loadout>(presets[0]!.loadout);
    const [compare, setCompare] = useState(true);
    const [showSummary, setShowSummary] = useState(false);
    const [pinned, setPinned] = useState<StatId | null>(null);
    const [hovered, setHovered] = useState<StatId | null>(null);
    const [focused, setFocused] = useState<StatId | null>(null);
    const columns = useSyncExternalStore(watchColumns, columnCount);
    const sheet = columns === 1;
    const models = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [stat, buildTooltip(loadout, stat, { compare })]),
            ) as Record<StatId, TooltipModel>,
        [loadout, compare],
    );
    const hold = useCallback(
        (hash: number) => setLoadout((current) => holdWeapon(current, hash)),
        [],
    );
    // A pin holds its tooltip open while the pointer goes to the loadout controls.
    const open = sheet ? null : (pinned ?? hovered ?? focused);
    const sheetStat = sheet ? pinned : null;
    const cards = [
        ...statIds.map((stat) => (
            <div className="slot" key={stat} data-linked={open === stat}>
                <StatTooltipCard
                    model={models[stat]}
                    compare={compare}
                    summary={showSummary}
                    onHold={hold}
                />
            </div>
        )),
        <div className="slot" key="legend">
            <LegendCard />
        </div>,
    ];
    return (
        <>
            <header className="bar">
                <img src={logo} width={18} height={18} alt="" />
                <h1>
                    Character Stats <small>stat tooltips</small>
                </h1>
                <button
                    type="button"
                    aria-pressed={showSummary}
                    aria-label="Summary text: each stat's locale text, filled in for this loadout"
                    onClick={() => setShowSummary(!showSummary)}
                >
                    Summary<span className="bar-word"> text</span>
                </button>
                <button
                    type="button"
                    aria-pressed={compare}
                    aria-label="Compare ±10: values ten points below and above"
                    onClick={() => setCompare(!compare)}
                >
                    <span className="bar-word">Compare </span>±10
                </button>
            </header>
            <main data-sheet={sheetStat !== null}>
                <LoadoutDeck loadout={loadout} setLoadout={setLoadout} />
                <StatStrip
                    models={models}
                    compare={compare}
                    summary={showSummary}
                    open={open}
                    pinned={pinned}
                    focused={focused}
                    onPin={setPinned}
                    onHover={setHovered}
                    onFocusStat={setFocused}
                    onHold={hold}
                    sheet={sheet}
                />
                <section aria-labelledby="all-tooltips">
                    <h2 className="label" id="all-tooltips">
                        All seven tooltips{' '}
                        <small>· PvE and PvP together, live for this loadout</small>
                    </h2>
                    {/*
                     * Cards are dealt across the columns in reading order, and each column
                     * stacks its own, so a short tooltip never leaves a gap under it. An open
                     * popover spotlights its card here: opacity and outline only paint.
                     */}
                    <div
                        className="grid"
                        data-dim={open !== null}
                        style={{ '--cols': columns } as CSSProperties}
                    >
                        {dealColumns(cards, columns).map((columnCards, column) => (
                            <div className="grid-col" key={column}>
                                {columnCards}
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
                    summary={showSummary}
                    stat={sheetStat}
                    onPin={setPinned}
                    onHold={hold}
                />
            )}
        </>
    );
}
