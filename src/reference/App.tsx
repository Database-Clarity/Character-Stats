import {
    useCallback,
    useEffect,
    useMemo,
    useState,
    useSyncExternalStore,
    type CSSProperties,
} from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { statIds, type StatId } from './data';
import {
    applyDraftToModel,
    countDraftEdits,
    emptyDraft,
    loadDraft,
    moveLineOrder,
    resetLineOverride,
    resetLocaleOverride,
    resetStatOrder,
    saveDraft,
    setLineOverride,
    setLocaleOverride,
    type AppliedTooltipModel,
    type LineDefaults,
    type LineOverride,
    type ReferenceDraft,
} from './draft';
import { EditBar } from './EditBar';
import { IntegrationNote } from './IntegrationNote';
import { LoadoutDeck } from './LoadoutDeck';
import { holdWeapon, presets, type Loadout } from './loadout';
import { StatStrip, TooltipSheet } from './StatStrip';
import { LegendCard, StatTooltipCard, type TooltipEditorProps } from './StatTooltipCard';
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
    const [editMode, setEditMode] = useState(false);
    const [draft, setDraft] = useState<ReferenceDraft>(() => loadDraft());
    const [pinned, setPinned] = useState<StatId | null>(null);
    const [hovered, setHovered] = useState<StatId | null>(null);
    const [focused, setFocused] = useState<StatId | null>(null);
    const columns = useSyncExternalStore(watchColumns, columnCount);
    const sheet = columns === 1;

    useEffect(() => {
        saveDraft(draft);
    }, [draft]);

    const editCount = useMemo(() => countDraftEdits(draft), [draft]);

    const rawModels = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [
                    stat,
                    buildTooltip(loadout, stat, { compare, localeOverrides: draft.locale }),
                ]),
            ) as Record<StatId, TooltipModel>,
        [loadout, compare, draft.locale],
    );

    const applied = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [stat, applyDraftToModel(rawModels[stat], draft, editMode)]),
            ) as Record<StatId, AppliedTooltipModel>,
        [rawModels, draft, editMode],
    );

    // Popovers and touch sheets always render the clean view-mode result (hidden rows omitted).
    const previewModels = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [
                    stat,
                    editMode
                        ? applyDraftToModel(rawModels[stat], draft, false).model
                        : applied[stat].model,
                ]),
            ) as Record<StatId, TooltipModel>,
        [rawModels, draft, editMode, applied],
    );

    const hold = useCallback(
        (hash: number) => setLoadout((current) => holdWeapon(current, hash)),
        [],
    );

    const handleUpdateLine = useCallback(
        (lineId: string, patch: Partial<LineOverride>, defaults: LineDefaults) => {
            setDraft((current) => setLineOverride(current, lineId, patch, defaults));
        },
        [],
    );

    const handleResetLine = useCallback((lineId: string) => {
        setDraft((current) => resetLineOverride(current, lineId));
    }, []);

    const handleChangeLocale = useCallback((localeId: string, value: string) => {
        setDraft((current) => setLocaleOverride(current, localeId, value));
    }, []);

    const handleResetLocale = useCallback((localeId: string) => {
        setDraft((current) => resetLocaleOverride(current, localeId));
    }, []);

    const handleResetCard = useCallback((stat: StatId) => {
        setDraft((current) => {
            let next = resetStatOrder(current, stat);
            const linePrefix = stat + '.';
            const localePrefix = stat === 'Mobility' ? 'Movement.' : stat + '.';
            const nextLines = { ...next.lines };
            for (const key of Object.keys(nextLines)) {
                if (key.startsWith(linePrefix)) delete nextLines[key];
            }
            const nextLocale = { ...next.locale };
            for (const key of Object.keys(nextLocale)) {
                if (key.startsWith(localePrefix)) delete nextLocale[key];
            }
            next = { ...next, lines: nextLines, locale: nextLocale };
            return next;
        });
    }, []);

    // A pin holds its tooltip open while the pointer goes to the loadout controls.
    const open = sheet ? null : (pinned ?? hovered ?? focused);
    const sheetStat = sheet ? pinned : null;
    const cards = [
        ...statIds.map((stat) => {
            const state = applied[stat];
            const minIndex = state.model.lines[0]?.kind === 'head' ? 1 : 0;
            const editorProps: TooltipEditorProps | undefined = editMode
                ? {
                      loadout,
                      draft,
                      lineMeta: state.lineMeta,
                      editCount: state.editCount,
                      onUpdateLine: handleUpdateLine,
                      onResetLine: handleResetLine,
                      onMoveLine: (lineId, delta) =>
                          setDraft((current) =>
                              moveLineOrder(
                                  current,
                                  stat,
                                  state.naturalOrder,
                                  state.logicalOrder,
                                  lineId,
                                  delta,
                                  minIndex,
                              ),
                          ),
                      onChangeLocale: handleChangeLocale,
                      onResetLocale: handleResetLocale,
                      onResetCard: () => handleResetCard(stat),
                  }
                : undefined;
            return (
                <div className="slot" key={stat} data-linked={open === stat}>
                    <StatTooltipCard
                        model={state.model}
                        compare={compare}
                        summary={showSummary}
                        onHold={hold}
                        editor={editorProps}
                    />
                </div>
            );
        }),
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
                    aria-pressed={editMode}
                    aria-label="Edit display labels and tooltip texts inline"
                    onClick={() => setEditMode(!editMode)}
                >
                    Edit{editCount > 0 ? ` (${editCount})` : ''}
                </button>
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
                {editMode && (
                    <EditBar
                        draft={draft}
                        onImport={(imported) => setDraft(imported)}
                        onResetAll={() => setDraft(emptyDraft())}
                        onDone={() => setEditMode(false)}
                    />
                )}
                <LoadoutDeck loadout={loadout} setLoadout={setLoadout} />
                <StatStrip
                    models={previewModels}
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
                        <small>
                            ·{' '}
                            {editMode
                                ? 'click any label, hint, or tooltip text to edit in place'
                                : 'PvE and PvP together, live for this loadout'}
                        </small>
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
                    models={previewModels}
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
