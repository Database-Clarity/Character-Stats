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
    applyDraftToModel,
    draftFromLayout,
    extractLayout,
    prepareSavePayload,
    type AppliedTooltipModel,
    type DisplayLineMeta,
    type ReferenceDraft,
    type ValueFormatOverride,
} from './draft';
import { EditBar } from './EditBar';
import { EditPanel, type Edit } from './EditPanel';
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
import { Legend, StatTooltipCard } from './StatTooltipCard';
import { buildTooltip, type TooltipModel } from './tooltip';

// The widths at which the page fits four, three and two tooltips across. styles.css sets the
// page's width at the same points. Below the last one the page is a single column, and the
// tooltips open in a sheet above the docked stat bar.
const columnQueries = ['(min-width: 1800px)', '(min-width: 1358px)', '(min-width: 720px)'];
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
// stats change. Mobility is the tallest tooltip.
const columnOrders: Readonly<Record<number, readonly (readonly number[])[]>> = {
    4: [
        [0, 5], // Health, Weapons
        [1, 3], // Melee, Super
        [2, 4], // Grenade, Class
        [6], // Mobility
    ],
    3: [
        [0, 4, 5], // Health, Class, Weapons
        [1, 3], // Melee, Super
        [2, 6], // Grenade, Mobility
    ],
    2: [
        [0, 2, 6], // Health, Grenade, Mobility
        [1, 3, 4, 5], // Melee, Super, Class, Weapons
    ],
};

function dealColumns<T>(cards: readonly T[], columns: number): T[][] {
    const order = columnOrders[columns];
    return order ? order.map((indices) => indices.map((index) => cards[index]!)) : [[...cards]];
}

const wantsEditParam = () =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('edit');

export default function App() {
    const [loadout, setLoadout] = useState<Loadout>(presets[0]!.loadout);
    const [compare, setCompare] = useState(false);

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
    const [seen, setSeen] = useState<ReadonlySet<StatId>>(new Set());
    const [selectedLine, setSelectedLine] = useState<string | null>(null);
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
        // A failed sync waits for the owner's retry instead of asking GitHub again and again.
        if (!editMode || !backend || snapshot || syncing || syncError) return;
        void loadLive(backend);
    }, [editMode, backend, snapshot, syncing, syncError, loadLive]);

    const activeLocale = snapshot?.locale ?? bundledLocale;
    const activeLayout = snapshot?.layout ?? defaultLayout;

    const savePayload = useMemo(
        () => (snapshot ? prepareSavePayload(draft, snapshot.layout, snapshot.locale) : null),
        [draft, snapshot],
    );
    const unsavedCount = (savePayload?.layoutChanged ? 1 : 0) + (savePayload?.localeChanges ?? 0);

    useEffect(() => {
        if (!unsavedCount) return;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [unsavedCount]);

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

    const edit = useCallback<Edit>((change) => {
        setLastSave(null);
        setDraft(change);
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

    const isEditing = Boolean(backend && editMode);
    // A click keeps a tooltip open while the loadout changes. With the room for it, it then has a
    // place of its own beside the loadout, and the other stats can still be hovered.
    const docked = columns > 2 && !isEditing ? pinned : null;
    const pointed = hovered ?? focused;
    const open =
        sheet || isEditing
            ? null
            : docked
              ? pointed === docked
                  ? null
                  : pointed
              : (pinned ?? pointed);
    const sheetStat = sheet && !isEditing ? pinned : null;
    const shown = open ?? docked ?? sheetStat;
    useEffect(() => {
        if (shown)
            setSeen((current) => (current.has(shown) ? current : new Set([...current, shown])));
    }, [shown]);
    const editedStat = pinned ?? 'Health';

    const noteOptions = useMemo(
        () => ({
            baseLocale: activeLocale,
            ...(backend ? { localeOverrides: draft.locale } : {}),
        }),
        [activeLocale, backend, draft.locale],
    );

    const cards = statIds.map((stat) => (
        <StatTooltipCard
            key={stat}
            model={previewModels[stat]}
            layout={effectiveDraft}
            lineMeta={previewLineMeta[stat]}
            onHold={hold}
        />
    ));
    const compareButton = (
        <button
            type="button"
            className="compare-toggle"
            aria-pressed={compare}
            onClick={() => setCompare(!compare)}
        >
            Compare ±10
        </button>
    );
    const deck = (
        <LoadoutDeck loadout={loadout} setLoadout={setLoadout} noteOptions={noteOptions} />
    );

    const showSignInNotice = authChecked && !backend && wantsEditParam();

    return (
        <>
            <header className="bar">
                <img src={logo} width={18} height={18} alt="" />
                <h1>Character Stats</h1>
                {backend && (
                    <button
                        type="button"
                        aria-pressed={editMode}
                        onClick={() => setEditMode(!editMode)}
                    >
                        Edit tooltips{unsavedCount > 0 ? ` (${unsavedCount})` : ''}
                    </button>
                )}
                {sheet && compareButton}
            </header>
            <main
                data-sheet={sheetStat !== null}
                data-editing={isEditing}
                data-unsaved={unsavedCount > 0}
            >
                {showSignInNotice && (
                    <section className="edit-bar" aria-label="Owner sign-in required">
                        <div className="edit-bar-row">
                            <span className="edit-bar-hint">
                                Sign in to the editor with GitHub to edit these tooltips.
                            </span>
                            <a className="edit-signin-link" href="/editor/">
                                Open the editor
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
                        draft={draft}
                        edit={edit}
                        onSelectBranch={(branch) => void loadLive(backend, branch)}
                        onReload={() => void loadLive(backend, snapshot?.branch)}
                        onSave={(options) => void handleSave(options)}
                        onDiscard={handleDiscard}
                        onDone={() => setEditMode(false)}
                    />
                )}
                <section className="stats-section" aria-labelledby="stats-heading">
                    <div className="stats-head">
                        <h2 id="stats-heading">
                            {isEditing
                                ? 'Choose a tooltip to edit'
                                : sheet
                                  ? 'Tap a stat below to see its tooltip'
                                  : 'Hover a stat to see its tooltip, click to keep it open'}
                        </h2>
                        {!sheet && !isEditing && compareButton}
                    </div>
                    <StatStrip
                        models={previewModels}
                        layout={effectiveDraft}
                        lineMetaByStat={previewLineMeta}
                        open={open}
                        pinned={isEditing ? editedStat : pinned}
                        focused={focused}
                        seen={seen}
                        onPin={(stat) => {
                            setPinned(stat);
                            if (stat !== editedStat) setSelectedLine(null);
                        }}
                        onHover={setHovered}
                        onFocusStat={setFocused}
                        onHold={hold}
                        mode={isEditing ? 'edit' : sheet ? 'sheet' : 'hover'}
                    />
                    {isEditing && (
                        <div className="workspace">
                            <div className="workspace-card">
                                <StatTooltipCard
                                    model={previewModels[editedStat]}
                                    layout={effectiveDraft}
                                    lineMeta={previewLineMeta[editedStat]}
                                    onHold={hold}
                                    {...(snapshot ? { onSelect: setSelectedLine } : {})}
                                    selected={selectedLine}
                                />
                            </div>
                            {snapshot ? (
                                <EditPanel
                                    applied={applied[editedStat]}
                                    loadout={loadout}
                                    draft={draft}
                                    liveLocale={snapshot.locale}
                                    edit={edit}
                                    selected={selectedLine}
                                    onSelect={setSelectedLine}
                                />
                            ) : (
                                <p className="edit-waiting" role="status">
                                    {syncError
                                        ? 'The texts could not be loaded from GitHub. Retry above.'
                                        : 'Loading the current texts…'}
                                </p>
                            )}
                        </div>
                    )}
                </section>
                <div className="build" data-docked={docked !== null}>
                    <div className="build-loadout">
                        {deck}
                        <Legend layout={effectiveDraft} />
                    </div>
                    {docked && (
                        <aside className="build-tip" aria-label="Open tooltip">
                            <StatTooltipCard
                                model={previewModels[docked]}
                                layout={effectiveDraft}
                                lineMeta={previewLineMeta[docked]}
                                onHold={hold}
                                onClose={() => setPinned(null)}
                            />
                        </aside>
                    )}
                </div>
                <details className="all">
                    <summary>All seven tooltips</summary>
                    {/*
                     * Cards are dealt across the columns in reading order, and each column
                     * stacks its own, so a short tooltip never leaves a gap under it.
                     */}
                    <div className="grid" style={{ '--cols': columns } as CSSProperties}>
                        {dealColumns(cards, columns).map((columnCards, column) => (
                            <div className="grid-col" key={column}>
                                {columnCards}
                            </div>
                        ))}
                    </div>
                </details>
                <IntegrationNote />
            </main>
            {sheetStat && (
                <TooltipSheet
                    models={previewModels}
                    layout={effectiveDraft}
                    lineMetaByStat={previewLineMeta}
                    stat={sheetStat}
                    onPin={setPinned}
                    onHold={hold}
                />
            )}
        </>
    );
}
