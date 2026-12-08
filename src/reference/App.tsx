import {
    useCallback,
    useEffect,
    useMemo,
    useState,
    useSyncExternalStore,
    type CSSProperties,
} from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { OAuthSession } from '../editor/github/oauth';
import { defaultLayout, locale as bundledLocale, statIds, type StatId } from './data';
import {
    addCustomLine,
    applyDraftToModel,
    draftFromLayout,
    extractLayout,
    moveLegendEntry,
    moveLineOrder,
    prepareSavePayload,
    removeCustomLine,
    resetLegendOverride,
    resetLineOverride,
    resetLocaleOverride,
    resetPhraseOverride,
    resetStatOrder,
    setCardOverride,
    setLegendEntryOverride,
    setLegendMetaOverride,
    setLineOverride,
    setLocaleOverride,
    setPhraseOverride,
    updateCustomLine,
    type AppliedTooltipModel,
    type CardOverride,
    type CustomLine,
    type DisplayLineMeta,
    type LegendEntryOverride,
    type LineDefaults,
    type LineOverride,
    type ReferenceDraft,
    type ValueFormatOverride,
} from './draft';
import { EditBar } from './EditBar';
import { IntegrationNote } from './IntegrationNote';
import {
    detectOwnerBackend,
    StaleHeadError,
    type LiveSnapshot,
    type ReferenceBackend,
    type SaveResult,
} from './liveSync';
import { LoadoutDeck } from './LoadoutDeck';
import { holdWeapon, presets, type Loadout } from './loadout';
import { StatStrip, TooltipSheet } from './StatStrip';
import {
    LegendCard,
    StatTooltipCard,
    type LegendEditorProps,
    type TooltipEditorProps,
} from './StatTooltipCard';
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

const wantsEditParam = () =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('edit');

export default function App() {
    const [loadout, setLoadout] = useState<Loadout>(presets[0]!.loadout);
    const [compare, setCompare] = useState(true);
    const [showSummary, setShowSummary] = useState(false);

    // Owner-only live-synced editing state. Public visitors never receive a backend or Edit UI.
    const [session] = useState(() => new OAuthSession());
    const [backend, setBackend] = useState<ReferenceBackend | null>(null);
    const [authChecked, setAuthChecked] = useState(false);
    const [editMode, setEditMode] = useState(false);
    const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
    const [syncing, setSyncing] = useState(false);
    const [syncError, setSyncError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [staleHead, setStaleHead] = useState(false);
    const [lastSave, setLastSave] = useState<SaveResult | null>(null);
    const [draft, setDraft] = useState<ReferenceDraft>(() => draftFromLayout(defaultLayout));

    const [pinned, setPinned] = useState<StatId | null>(null);
    const [hovered, setHovered] = useState<StatId | null>(null);
    const [focused, setFocused] = useState<StatId | null>(null);
    const columns = useSyncExternalStore(watchColumns, columnCount);
    const sheet = columns === 1;

    useEffect(() => {
        let cancelled = false;
        void detectOwnerBackend(session).then((detected) => {
            if (cancelled) return;
            setBackend(detected);
            setAuthChecked(true);
            if (detected && wantsEditParam()) {
                setEditMode(true);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [session]);

    const loadLive = useCallback(async (targetBackend: ReferenceBackend, branch?: string) => {
        setSyncing(true);
        setSyncError(null);
        setSaveError(null);
        setStaleHead(false);
        try {
            const live = await targetBackend.load(branch);
            setSnapshot(live);
            setDraft(draftFromLayout(live.layout));
        } catch (error) {
            setSyncError(
                error instanceof Error ? error.message : 'Failed to sync live repository files.',
            );
        } finally {
            setSyncing(false);
        }
    }, []);

    // Sync live layout.json and locale/en.json automatically the first time Edit mode opens.
    useEffect(() => {
        if (!editMode || !backend || snapshot || syncing) return;
        void loadLive(backend);
    }, [editMode, backend, snapshot, syncing, loadLive]);

    const activeLocale = snapshot?.locale ?? bundledLocale;
    const activeLayout = snapshot?.layout ?? defaultLayout;

    const savePayload = useMemo(
        () => (snapshot ? prepareSavePayload(draft, snapshot.layout, snapshot.locale) : null),
        [draft, snapshot],
    );
    const unsavedCount = (savePayload?.layoutChanged ? 1 : 0) + (savePayload?.localeChanges ?? 0);

    const effectiveDraft = useMemo<ReferenceDraft>(
        () => (backend ? draft : draftFromLayout(activeLayout)),
        [backend, draft, activeLayout],
    );

    const lineFormats = useMemo(() => {
        const map: Record<string, ValueFormatOverride> = {};
        for (const [id, override] of Object.entries(effectiveDraft.lines)) {
            if (override.format) map[id] = override.format;
        }
        return Object.keys(map).length > 0 ? map : undefined;
    }, [effectiveDraft.lines]);

    const rawModels = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [
                    stat,
                    buildTooltip(loadout, stat, {
                        compare,
                        baseLocale: activeLocale,
                        ...(backend ? { localeOverrides: draft.locale } : {}),
                        ...(effectiveDraft.phrases ? { phrases: effectiveDraft.phrases } : {}),
                        ...(lineFormats ? { lineFormats } : {}),
                    }),
                ]),
            ) as Record<StatId, TooltipModel>,
        [
            loadout,
            compare,
            activeLocale,
            backend,
            draft.locale,
            effectiveDraft.phrases,
            lineFormats,
        ],
    );

    const applied = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [
                    stat,
                    applyDraftToModel(
                        rawModels[stat],
                        effectiveDraft,
                        Boolean(backend && editMode),
                    ),
                ]),
            ) as Record<StatId, AppliedTooltipModel>,
        [rawModels, effectiveDraft, backend, editMode],
    );

    // Popovers and touch sheets always render the clean view-mode result (hidden rows omitted).
    const previewApplied = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [
                    stat,
                    backend && editMode
                        ? applyDraftToModel(rawModels[stat], effectiveDraft, false)
                        : applied[stat],
                ]),
            ) as Record<StatId, AppliedTooltipModel>,
        [rawModels, effectiveDraft, backend, editMode, applied],
    );

    const previewModels = useMemo(
        () =>
            Object.fromEntries(statIds.map((stat) => [stat, previewApplied[stat].model])) as Record<
                StatId,
                TooltipModel
            >,
        [previewApplied],
    );

    const previewLineMeta = useMemo(
        () =>
            Object.fromEntries(
                statIds.map((stat) => [stat, previewApplied[stat].lineMeta]),
            ) as Record<StatId, (DisplayLineMeta | undefined)[]>,
        [previewApplied],
    );

    const hold = useCallback(
        (hash: number) => setLoadout((current) => holdWeapon(current, hash)),
        [],
    );

    const handleUpdateLine = useCallback(
        (lineId: string, patch: Partial<LineOverride>, defaults: LineDefaults) => {
            setLastSave(null);
            setDraft((current) => setLineOverride(current, lineId, patch, defaults));
        },
        [],
    );

    const handleResetLine = useCallback((lineId: string) => {
        setLastSave(null);
        setDraft((current) => resetLineOverride(current, lineId));
    }, []);

    const handleChangeLocale = useCallback(
        (localeId: string, value: string) => {
            if (!snapshot) return;
            setLastSave(null);
            setDraft((current) => setLocaleOverride(current, localeId, value, snapshot.locale));
        },
        [snapshot],
    );

    const handleResetLocale = useCallback((localeId: string) => {
        setLastSave(null);
        setDraft((current) => resetLocaleOverride(current, localeId));
    }, []);

    const handleChangePhrase = useCallback((key: string, value: string) => {
        setLastSave(null);
        setDraft((current) => setPhraseOverride(current, key, value));
    }, []);

    const handleResetPhrase = useCallback((key: string) => {
        setLastSave(null);
        setDraft((current) => resetPhraseOverride(current, key));
    }, []);

    const handleResetCard = useCallback((stat: StatId) => {
        setLastSave(null);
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
            const nextCustom = { ...(next.customLines ?? {}) };
            delete nextCustom[stat];
            const nextCards = { ...(next.cards ?? {}) };
            delete nextCards[stat];
            next = { ...next, lines: nextLines, locale: nextLocale };
            if (Object.keys(nextCustom).length > 0) next.customLines = nextCustom;
            else delete next.customLines;
            if (Object.keys(nextCards).length > 0) next.cards = nextCards;
            else delete next.cards;
            return next;
        });
    }, []);

    const handleSave = useCallback(
        async (options: { message: string; newBranch?: string; createPr?: boolean }) => {
            if (!backend || !snapshot || !savePayload) return;
            if (Object.keys(savePayload.files).length === 0) return;
            setSaving(true);
            setSaveError(null);
            setStaleHead(false);
            setLastSave(null);
            try {
                const result = await backend.save({
                    files: savePayload.files,
                    message: options.message,
                    head: snapshot.head,
                    branch: snapshot.branch,
                    ...(options.newBranch ? { newBranch: options.newBranch } : {}),
                    ...(options.createPr !== undefined ? { createPr: options.createPr } : {}),
                });
                const nextLayout = extractLayout(draft);
                const nextSnapshot: LiveSnapshot = {
                    ...snapshot,
                    head: result.sha,
                    branch: result.branch,
                    locale: savePayload.mergedLocale,
                    layout: nextLayout,
                    ...(snapshot.branches && !snapshot.branches.includes(result.branch)
                        ? { branches: [result.branch, ...snapshot.branches] }
                        : {}),
                };
                setSnapshot(nextSnapshot);
                setDraft(draftFromLayout(nextLayout));
                setLastSave(result);
            } catch (error) {
                setStaleHead(error instanceof StaleHeadError);
                setSaveError(
                    error instanceof Error
                        ? error.message
                        : 'Failed to save changes to repository.',
                );
            } finally {
                setSaving(false);
            }
        },
        [backend, snapshot, savePayload, draft],
    );

    const handleDiscard = useCallback(() => {
        setSaveError(null);
        setStaleHead(false);
        setLastSave(null);
        setDraft(draftFromLayout(activeLayout));
    }, [activeLayout]);

    // A pin holds its tooltip open while the pointer goes to the loadout controls.
    const open = sheet ? null : (pinned ?? hovered ?? focused);
    const sheetStat = sheet ? pinned : null;
    const isEditing = Boolean(backend && editMode);

    const legendEditor: LegendEditorProps | undefined = isEditing
        ? {
              onUpdateMeta: (patch) => {
                  setLastSave(null);
                  setDraft((current) => setLegendMetaOverride(current, patch));
              },
              onUpdateEntry: (id, patch: Partial<LegendEntryOverride>) => {
                  setLastSave(null);
                  setDraft((current) => setLegendEntryOverride(current, id, patch));
              },
              onMoveEntry: (id, delta) => {
                  setLastSave(null);
                  setDraft((current) => moveLegendEntry(current, id, delta));
              },
              onReset: () => {
                  setLastSave(null);
                  setDraft((current) => resetLegendOverride(current));
              },
          }
        : undefined;

    const cards = [
        ...statIds.map((stat) => {
            const state = applied[stat];
            const firstIsDefaultHead =
                state.model.lines[0]?.kind === 'head' && !state.lineMeta[0]?.isCustom;
            const minIndex = firstIsDefaultHead ? 1 : 0;
            const editorProps: TooltipEditorProps | undefined = isEditing
                ? {
                      loadout,
                      draft,
                      liveLocale: snapshot?.locale ?? null,
                      syncing,
                      lineMeta: state.lineMeta,
                      editCount: state.editCount,
                      onUpdateLine: handleUpdateLine,
                      onResetLine: handleResetLine,
                      onMoveLine: (lineId, delta) => {
                          setLastSave(null);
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
                          );
                      },
                      onAddCustomLine: (kind: CustomLine['kind']) => {
                          setLastSave(null);
                          setDraft((current) => addCustomLine(current, stat, kind));
                      },
                      onUpdateCustomLine: (id, patch) => {
                          setLastSave(null);
                          setDraft((current) => updateCustomLine(current, stat, id, patch));
                      },
                      onRemoveCustomLine: (id) => {
                          setLastSave(null);
                          setDraft((current) => removeCustomLine(current, stat, id));
                      },
                      onUpdateCard: (patch: Partial<CardOverride>) => {
                          setLastSave(null);
                          setDraft((current) => setCardOverride(current, stat, patch));
                      },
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
                        layout={effectiveDraft}
                        lineMeta={state.lineMeta}
                        onHold={hold}
                        editor={editorProps}
                    />
                </div>
            );
        }),
        <div className="slot" key="legend">
            <LegendCard layout={effectiveDraft} editor={legendEditor} />
        </div>,
    ];

    const showSignInNotice = authChecked && !backend && wantsEditParam();

    return (
        <>
            <header className="bar">
                <img src={logo} width={18} height={18} alt="" />
                <h1>
                    Character Stats <small>stat tooltips</small>
                </h1>
                {backend && (
                    <button
                        type="button"
                        aria-pressed={editMode}
                        aria-label="Edit default tooltip layouts and live locale strings"
                        onClick={() => setEditMode(!editMode)}
                    >
                        Edit{unsavedCount > 0 ? ` (${unsavedCount})` : ''}
                    </button>
                )}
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
                {showSignInNotice && (
                    <section className="edit-bar" aria-label="Owner sign-in required">
                        <div className="edit-bar-row">
                            <span className="edit-bar-hint">
                                Sign in with an authorized GitHub account in the Editor to edit
                                default layouts and live strings.
                            </span>
                            <a className="edit-signin-link" href="/editor/">
                                Open Editor sign-in
                            </a>
                        </div>
                    </section>
                )}
                {isEditing && backend && (
                    <EditBar
                        backend={backend}
                        snapshot={snapshot}
                        syncing={syncing}
                        syncError={syncError}
                        saving={saving}
                        saveError={saveError}
                        staleHead={staleHead}
                        lastSave={lastSave}
                        payload={savePayload}
                        phrases={draft.phrases}
                        onChangePhrase={handleChangePhrase}
                        onResetPhrase={handleResetPhrase}
                        onSelectBranch={(branch) => void loadLive(backend, branch)}
                        onReload={() => void loadLive(backend, snapshot?.branch)}
                        onSave={(options) => void handleSave(options)}
                        onDiscard={handleDiscard}
                        onDone={() => setEditMode(false)}
                    />
                )}
                <LoadoutDeck loadout={loadout} setLoadout={setLoadout} />
                <StatStrip
                    models={previewModels}
                    layout={effectiveDraft}
                    lineMetaByStat={previewLineMeta}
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
                            {isEditing
                                ? 'editing committed defaults & live locale/en.json'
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
                    layout={effectiveDraft}
                    lineMetaByStat={previewLineMeta}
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
