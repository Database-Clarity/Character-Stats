import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { isRecord, movementSpec, statRegistry, type StatSpec } from '../core';
import type { DataSource, LoadedData } from './data';
import { EditorProvider, useEditorSelector } from './state/store';
import { statFilePath } from './state/paths';
import { isMovementView } from './state/views';
import {
    adjacentChange,
    changeAffectsStat,
    groupByField,
    groupValue,
    identityKey,
    indexEntityRows,
    type ChangeTarget,
    type EditorChange,
} from './state/editing';
import { ManifestProvider, ManifestIcon } from './manifest';
import { LoginScreen } from './components/LoginScreen';
import { OAuthSession } from './github/oauth';
import type { NavigationRequest } from './components/StatView';
import { QuickJump } from './components/QuickJump';
import { ManifestStatusBadge } from './components/ManifestUI';
import logo from './assets/clarity-logo.svg';
import mobility from './assets/mobility.png';
import { ConfirmDialog } from './components/ConfirmDialog';
import type { RecoverySnapshot } from './state/recovery';
import {
    consumeWheelNavigation,
    hasExactCtrlAltModifiers,
    nextCollectionSelection,
    normalizeWheelDeltaY,
    resetWheelNavigation,
    rovingIndex,
    type WheelNavigationState,
} from './components/navigationShortcuts';
import {
    NavigationHistoryController,
    readNavigationSelection,
    sameNavigationSelection,
    type EditorNavigationSelection,
    type NavigationMode,
} from './components/navigationHistory';
import { RepositoryMenu } from './components/RepositoryMenu';
import { ValidationStatus, navigableIssues } from './components/ValidationPanel';
import { ReasonButton } from './components/ReasonButton';
import { useVisualViewport } from './components/useVisualViewport';
import { badgeCount } from './components/textFormat';
import { MoreSheet, ShortcutsDialog } from './components/MoreSheet';

/**
 * Phones and landscape phones (layout class S) use the drill-in shell with the stat strip and a
 * bottom action bar; keep in sync with the CSS media queries in `styles.css`.
 */
const compactShellQuery = '(max-width: 699px), (max-height: 500px)';
/** Below this width the validation list is a sheet over the editor rather than the context column. */
const sheetQuery = '(max-width: 1023px)';
function useMediaQuery(query: string) {
    const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
    useEffect(() => {
        const media = window.matchMedia(query);
        const update = () => setMatches(media.matches);
        update();
        media.addEventListener('change', update);
        return () => media.removeEventListener('change', update);
    }, [query]);
    return matches;
}

const StatView = lazy(() =>
    import('./components/StatView').then(({ StatView }) => ({ default: StatView })),
);
const PendingChanges = lazy(() =>
    import('./components/PendingChanges').then(({ PendingChanges }) => ({
        default: PendingChanges,
    })),
);
const SaveDialog = lazy(() =>
    import('./components/SaveDialog').then(({ SaveDialog }) => ({ default: SaveDialog })),
);
const PublishDialog = lazy(() =>
    import('./components/PublishDialog').then(({ PublishDialog }) => ({ default: PublishDialog })),
);
const loadRecovery = () => import('./components/Recovery');
const EditorCrashBoundary = lazy(() =>
    loadRecovery().then(({ EditorCrashBoundary }) => ({ default: EditorCrashBoundary })),
);
const RecoveryGate = lazy(() =>
    loadRecovery().then(({ RecoveryGate }) => ({ default: RecoveryGate })),
);
const RecoveryDialog = lazy(() =>
    loadRecovery().then(({ RecoveryDialog }) => ({ default: RecoveryDialog })),
);
const movementViewSpec: StatSpec = { ...movementSpec, hash: 0 };
const openDialog = 'dialog[open], [role="dialog"]:not([hidden])';
const isTextEntry = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

const mainNavigationItems = [...statRegistry, movementViewSpec];
const initialNavigationSelection: EditorNavigationSelection = {
    stat: statRegistry[0]!.name,
    tab: 'Fields',
    itemKey: null,
};

function ConnectionObserver({
    onChange,
}: {
    onChange(connection: { source: DataSource; loaded: LoadedData }): void;
}) {
    const source = useEditorSelector((state) => state.source);
    const head = useEditorSelector((state) => state.head);
    const originals = useEditorSelector((state) => state.originals);
    useEffect(() => {
        onChange({ source, loaded: { head, files: originals } });
    }, [source, head, originals, onChange]);
    return null;
}
function Workspace({ onDisconnect }: { onDisconnect(): void }) {
    const source = useEditorSelector((state) => state.source);
    const values = useEditorSelector((state) => state.values);
    const originalValues = useEditorSelector((state) => state.originalValues);
    const itemDrafts = useEditorSelector((state) => state.itemDrafts);
    const changes = useEditorSelector((state) => state.changes);
    const hasDirtyFiles = useEditorSelector((state) => state.dirty.length > 0);
    const hasUnsavedWork = useEditorSelector(
        (state) =>
            state.dirty.length > 0 ||
            Object.keys(state.itemDrafts).length > 0 ||
            Object.keys(state.drafts).length > 0,
    );
    const issues = useEditorSelector((state) => state.issues);
    const sources = useEditorSelector((state) => state.sources);
    const [statusOpen, setStatusOpen] = useState(false);
    const issueCursor = useRef(-1);
    const [navigationSelection, setNavigationSelection] = useState<EditorNavigationSelection>(
            initialNavigationSelection,
        ),
        [dialog, setDialog] = useState<
            'pending' | 'save' | 'publish' | 'jump' | 'recovery' | 'more' | 'shortcuts' | null
        >(null),
        [request, setRequest] = useState<NavigationRequest | null>(null),
        [currentChange, setCurrentChange] = useState<string>();
    const [disconnecting, setDisconnecting] = useState(false);
    const [saveMessage, setSaveMessage] = useState('');
    const [statNavigationActive, setStatNavigationActive] = useState(false);
    const compactShell = useMediaQuery(compactShellQuery);
    // Roving tabindex for the stat list: the current stat (or the last focused one) is the Tab stop.
    const [statTab, setStatTab] = useState<string | null>(null);
    const workspaceRef = useRef<HTMLDivElement>(null);
    const navigationHistoryRef = useRef<NavigationHistoryController | null>(null);
    const normalizeNavigationRef = useRef<
        (selection: EditorNavigationSelection) => EditorNavigationSelection
    >(() => initialNavigationSelection);
    if (!navigationHistoryRef.current) {
        navigationHistoryRef.current = new NavigationHistoryController(
            window.history,
            initialNavigationSelection,
            setNavigationSelection,
        );
    }
    const navigationHistory = navigationHistoryRef.current;
    const section = navigationSelection.stat;
    useEffect(() => setStatTab(null), [section]);
    const isComposing = useRef(false);
    const statWheelNavigation = useRef<WheelNavigationState>({
        accumulated: 0,
        direction: null,
        lastNavigation: 0,
    });
    const accountLabel = source.readOnly ? 'Local dev' : source.label;
    /** The phone top bar's mode badge: `Local dev` or the repository's short name. */
    const sourceBadge = source.readOnly ? 'Local dev' : source.client.repo.name;
    const exitLabel = source.readOnly ? 'Close local data' : 'Sign out';
    function navigateSelection(
        selection: EditorNavigationSelection,
        mode: NavigationMode = 'click',
    ) {
        const changed = navigationHistory.navigate(selection, mode);
        if (changed && mode !== 'sync') setRequest(null);
    }
    function normalizeNavigation(selection: EditorNavigationSelection): EditorNavigationSelection {
        const targetSpec = mainNavigationItems.find((item) => item.name === selection.stat),
            stat = targetSpec?.name ?? initialNavigationSelection.stat,
            spec = targetSpec ?? mainNavigationItems[0]!;
        const tab = ['Fields', ...Object.keys(spec.collections), 'Text'].includes(selection.tab)
            ? selection.tab
            : 'Fields';
        const file = statFilePath(values, stat);
        if (!file || !isRecord(values[file])) {
            return { stat, tab: 'Fields', itemKey: null };
        }
        const targetValue = values[file];
        const collectionSpec = spec.collections[tab];
        if (!collectionSpec) return { stat, tab, itemKey: null };
        const idKey = identityKey(collectionSpec),
            currentItems = (Array.isArray(targetValue[tab]) ? targetValue[tab] : []).filter(
                isRecord,
            ),
            originalFile = originalValues[file],
            originalItems = (
                isRecord(originalFile) && Array.isArray(originalFile[tab]) ? originalFile[tab] : []
            ).filter(isRecord),
            draftKey = `${file}:${tab}`;
        const { currentById, savedById } = indexEntityRows(currentItems, originalItems, idKey);
        let itemKey = selection.itemKey;
        if (
            itemKey === 'draft'
                ? !itemDrafts[draftKey]
                : itemKey !== null && !currentById.has(itemKey) && !savedById.has(itemKey)
        )
            itemKey = null;
        const group = selection.groupMembers;
        const groupItems = group?.map((id) => currentById.get(id));
        const firstGroupItem = groupItems?.[0];
        const groupField = groupByField(collectionSpec);
        const validGroup =
            group !== undefined &&
            groupField !== undefined &&
            group.length > 1 &&
            groupItems !== undefined &&
            firstGroupItem !== undefined &&
            groupItems.every(
                (item) =>
                    item !== undefined &&
                    groupValue(groupField, item[groupField.key]) ===
                        groupValue(groupField, firstGroupItem[groupField.key]),
            );
        return {
            stat,
            tab,
            itemKey: validGroup ? null : itemKey,
            ...(validGroup ? { groupMembers: group } : {}),
        };
    }
    normalizeNavigationRef.current = normalizeNavigation;
    function go(target: ChangeTarget) {
        navigateSelection({
            stat: target.stat,
            tab: target.tab,
            itemKey: target.itemKey ?? null,
        });
        setRequest({ ...target, sequence: Date.now() });
        setDialog(null);
    }
    /** F8 / Shift+F8 and the status chip halves: go to the next or previous validation issue. */
    function stepIssue(direction: 1 | -1) {
        const list = navigableIssues(issues, sources);
        if (!list.length) return;
        const current = Math.min(issueCursor.current, list.length - 1);
        const index =
            current < 0
                ? direction > 0
                    ? 0
                    : list.length - 1
                : (current + direction + list.length) % list.length;
        issueCursor.current = index;
        go(list[index]!.target);
    }
    function goIssue(target: ChangeTarget) {
        if (window.matchMedia(sheetQuery).matches) setStatusOpen(false);
        go(target);
    }
    /** Issue stepping from the sheet (M and S) closes it, like Go to, so the field is visible. */
    function stepIssueFromPanel(direction: 1 | -1) {
        if (window.matchMedia(sheetQuery).matches) setStatusOpen(false);
        stepIssue(direction);
    }
    function goChange(change: EditorChange) {
        setCurrentChange(change.id);
        go(change);
    }
    function next(direction: number) {
        const change = adjacentChange(changes, currentChange, direction);
        if (change) goChange(change);
    }
    function selectStat(name: string, mode: NavigationMode = 'click') {
        if (name === navigationSelection.stat) {
            if (mode === 'click') navigateSelection(navigationSelection);
            return;
        }
        navigateSelection({ stat: name, tab: 'Fields', itemKey: null }, mode);
    }
    useEffect(() => {
        const onPopState = () => {
            const recorded = readNavigationSelection(window.history.state);
            if (!recorded) {
                navigationHistory.restore(undefined);
                return;
            }
            const normalized = normalizeNavigationRef.current(recorded);
            navigationHistory.restore(normalized, !sameNavigationSelection(recorded, normalized));
            setRequest(null);
        };
        window.addEventListener('popstate', onPopState);
        return () => {
            window.removeEventListener('popstate', onPopState);
            navigationHistory.dispose();
        };
    }, [navigationHistory]);
    useEffect(() => {
        const listener = (event: BeforeUnloadEvent) => {
            event.preventDefault();
        };
        if (hasUnsavedWork) window.addEventListener('beforeunload', listener);
        return () => window.removeEventListener('beforeunload', listener);
    }, [hasUnsavedWork]);
    const latest = useRef({ next, selectStat, stepIssue, dialog, disconnecting });
    latest.current = { next, selectStat, stepIssue, dialog, disconnecting };
    useEffect(() => {
        const workspace = workspaceRef.current;
        if (!workspace) return;
        const updateStatNavigationHighlight = (event: KeyboardEvent) => {
            const active = hasExactCtrlAltModifiers(
                event,
                isComposing.current || event.isComposing,
            );
            setStatNavigationActive(active);
            if (!active) resetWheelNavigation(statWheelNavigation.current);
        };
        const listener = (event: KeyboardEvent) => {
            if (
                latest.current.dialog ||
                latest.current.disconnecting ||
                document.querySelector(openDialog)
            )
                return;
            updateStatNavigationHighlight(event);
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setDialog('jump');
            } else if (event.key === 'F8' && !event.altKey && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                latest.current.stepIssue(event.shiftKey ? -1 : 1);
            } else if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
                event.preventDefault();
                latest.current.next(event.key === 'ArrowDown' ? 1 : -1);
            } else if (
                event.key === '?' &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.altKey &&
                !isTextEntry(event.target)
            ) {
                event.preventDefault();
                setDialog('shortcuts');
            } else if (
                event.key === '/' &&
                !['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement).tagName) &&
                !latest.current.dialog
            ) {
                event.preventDefault();
                const input = document.querySelector<HTMLInputElement>('[data-collection-search]');
                if (input?.getClientRects().length) input.focus();
                else setDialog('jump');
            }
        };
        const resetOnModifierRelease = (event: KeyboardEvent) => {
            updateStatNavigationHighlight(event);
        };
        const clearStatNavigation = () => {
            setStatNavigationActive(false);
            resetWheelNavigation(statWheelNavigation.current);
        };
        const clearWhenHidden = () => {
            if (document.visibilityState !== 'visible') clearStatNavigation();
        };
        const startComposition = () => {
            isComposing.current = true;
            clearStatNavigation();
        };
        const endComposition = () => {
            isComposing.current = false;
            clearStatNavigation();
        };
        const onWheel = (event: WheelEvent) => {
            if (
                latest.current.dialog ||
                latest.current.disconnecting ||
                document.querySelector(openDialog)
            )
                return;
            if (!hasExactCtrlAltModifiers(event, isComposing.current) || event.deltaY === 0) return;
            event.preventDefault();
            event.stopPropagation();
            setStatNavigationActive(true);
            const delta = normalizeWheelDeltaY(event.deltaY, event.deltaMode, window.innerHeight);
            const direction = consumeWheelNavigation(
                statWheelNavigation.current,
                delta,
                Date.now(),
            );
            if (direction === undefined) return;

            const targets = Array.from(
                workspace.querySelectorAll<HTMLButtonElement>(
                    '.sidebar > button[data-stat-navigation]',
                ),
            )
                .filter((button) => !button.disabled && button.getClientRects().length > 0)
                .flatMap((button) =>
                    button.dataset.statName ? [{ button, name: button.dataset.statName }] : [],
                );
            const selectedName =
                targets.find(({ button }) => button.getAttribute('aria-current') === 'page')
                    ?.name ?? null;
            const nextName = nextCollectionSelection(
                targets.map(({ name }) => name),
                selectedName,
                direction,
            );
            const nextTarget = targets.find(({ name }) => name === nextName);
            if (!nextTarget) return;
            latest.current.selectStat(nextTarget.name, 'scroll');
            nextTarget.button.scrollIntoView({ block: 'nearest' });
        };
        const wheelOptions: AddEventListenerOptions = { capture: true, passive: false };
        window.addEventListener('keydown', listener);
        window.addEventListener('keyup', resetOnModifierRelease);
        window.addEventListener('blur', clearStatNavigation);
        document.addEventListener('visibilitychange', clearWhenHidden);
        window.addEventListener('compositionstart', startComposition);
        window.addEventListener('compositionend', endComposition);
        workspace.addEventListener('wheel', onWheel, wheelOptions);
        return () => {
            window.removeEventListener('keydown', listener);
            window.removeEventListener('keyup', resetOnModifierRelease);
            window.removeEventListener('blur', clearStatNavigation);
            document.removeEventListener('visibilitychange', clearWhenHidden);
            window.removeEventListener('compositionstart', startComposition);
            window.removeEventListener('compositionend', endComposition);
            workspace.removeEventListener('wheel', onWheel, wheelOptions);
        };
    }, []);
    const spec = mainNavigationItems.find((item) => item.name === section) ?? statRegistry[0]!;
    const file = statFilePath(values, section);
    const saveReason = source.readOnly
        ? 'Local dev data is read-only, so it cannot be saved.'
        : !hasDirtyFiles
          ? 'Nothing to save: no source file differs from the branch.'
          : undefined;
    const publishReason = source.readOnly
        ? 'Local dev data is read-only, so it cannot be published.'
        : undefined;
    const onExit = () => {
        if (hasUnsavedWork) setDisconnecting(true);
        else onDisconnect();
    };
    return (
        <div className="workspace" ref={workspaceRef}>
            <a className="skip-link" href="#main">
                Skip to editor
            </a>
            <header className="topbar">
                <div className="brand">
                    <img src={logo} alt="Clarity" />
                    <strong>Clarity</strong>
                    <span>data editor</span>
                    {compactShell && (
                        <span className="brand-source" title={source.label}>
                            {sourceBadge}
                        </span>
                    )}
                </div>
                {!compactShell && (
                    <div className="primary-actions" role="group" aria-label="Editor actions">
                        <button
                            className="quick-jump-button"
                            onClick={() => setDialog('jump')}
                            aria-keyshortcuts="Control+K"
                        >
                            <span>Jump…</span> <kbd>Ctrl K</kbd>
                        </button>
                        <ValidationStatus
                            open={statusOpen}
                            onOpenChange={setStatusOpen}
                            onGo={goIssue}
                            onStep={stepIssueFromPanel}
                        />
                        {/* One fused step chip, like Validation: ‹ Changes N › (F23). */}
                        <div className="change-controls status-chip">
                            <button
                                className="status-chip-step"
                                aria-label="Previous change"
                                aria-keyshortcuts="Alt+ArrowUp"
                                disabled={!changes.length}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => next(-1)}
                            >
                                ‹
                            </button>
                            <button
                                className={
                                    changes.length
                                        ? 'changes-indicator has-changes'
                                        : 'changes-indicator'
                                }
                                aria-label={`Changes: ${changes.length}`}
                                onClick={() => setDialog('pending')}
                            >
                                <span aria-hidden="true">Changes</span>
                                <span className="count-badge" aria-hidden="true">
                                    {badgeCount(changes.length)}
                                </span>
                            </button>
                            <button
                                className="status-chip-step"
                                aria-label="Next change"
                                aria-keyshortcuts="Alt+ArrowDown"
                                disabled={!changes.length}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => next(1)}
                            >
                                ›
                            </button>
                        </div>
                        <span className="topbar-divider" aria-hidden="true" />
                        <ReasonButton
                            className="primary save-button"
                            reason={saveReason}
                            onClick={() => setDialog('save')}
                        >
                            Save
                        </ReasonButton>
                        <ReasonButton
                            className="publish-button"
                            reason={publishReason}
                            onClick={() => setDialog('publish')}
                        >
                            Publish
                        </ReasonButton>
                    </div>
                )}
                <div className="toolbar">
                    <ManifestStatusBadge />
                    {!compactShell && (
                        <RepositoryMenu
                            accountLabel={accountLabel}
                            sourceLabel={source.label}
                            readOnly={source.readOnly}
                            onRecovery={() => setDialog('recovery')}
                            onShortcuts={() => setDialog('shortcuts')}
                            exitLabel={exitLabel}
                            onExit={onExit}
                        />
                    )}
                </div>
            </header>
            {compactShell && (
                // S: five equal slots, two lines each; More holds the rest of the top bar.
                <nav className="bottom-bar" aria-label="Editor actions">
                    <button
                        type="button"
                        className="bar-slot"
                        aria-label="Jump to a stat, tab or item"
                        onClick={() => setDialog('jump')}
                    >
                        <span className="bar-slot-value" aria-hidden="true">
                            <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                            >
                                <circle cx="10.5" cy="10.5" r="6.5" />
                                <path d="m15.5 15.5 5 5" />
                            </svg>
                        </span>
                        <span className="bar-slot-label" aria-hidden="true">
                            Jump
                        </span>
                    </button>
                    <ValidationStatus
                        variant="slot"
                        open={statusOpen}
                        onOpenChange={setStatusOpen}
                        onGo={goIssue}
                        onStep={stepIssueFromPanel}
                    />
                    <button
                        type="button"
                        className={`bar-slot${changes.length ? ' has-changes' : ''}`}
                        aria-label={`Changes: ${changes.length}`}
                        onClick={() => setDialog('pending')}
                    >
                        <span className="bar-slot-value" aria-hidden="true">
                            {badgeCount(changes.length)}
                        </span>
                        <span className="bar-slot-label" aria-hidden="true">
                            Changes
                        </span>
                    </button>
                    <ReasonButton
                        className="bar-slot save-slot"
                        reason={saveReason}
                        onClick={() => setDialog('save')}
                    >
                        <span className="bar-slot-value" aria-hidden="true">
                            <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
                            </svg>
                        </span>
                        <span className="bar-slot-label">Save</span>
                    </ReasonButton>
                    <button
                        type="button"
                        className="bar-slot"
                        aria-haspopup="dialog"
                        aria-label="More: publish, manifest, recovery, shortcuts and account"
                        onClick={() => setDialog('more')}
                    >
                        <span className="bar-slot-value" aria-hidden="true">
                            ⋯
                        </span>
                        <span className="bar-slot-label" aria-hidden="true">
                            More
                        </span>
                    </button>
                </nav>
            )}
            <nav
                className="sidebar"
                aria-label="Stats"
                aria-describedby="sidebar-keys-hint"
                data-navigation-active={statNavigationActive ? 'true' : undefined}
                onKeyDown={(event) => {
                    const names = mainNavigationItems.map((item) => item.name);
                    const current = names.indexOf(
                        event.target instanceof HTMLElement
                            ? (event.target.dataset.statName ?? '')
                            : '',
                    );
                    if (current < 0 || event.ctrlKey || event.altKey || event.metaKey) return;
                    const keys = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
                    if (compactShell) keys.push('ArrowLeft', 'ArrowRight');
                    if (event.shiftKey || !keys.includes(event.key)) return;
                    event.preventDefault();
                    const next = rovingIndex(names.length, current, event.key, compactShell);
                    const name = next === undefined ? undefined : names[next];
                    if (name === undefined) return;
                    setStatTab(name);
                    event.currentTarget
                        .querySelector<HTMLElement>(`[data-stat-name="${CSS.escape(name)}"]`)
                        ?.focus();
                }}
            >
                <h2>CHARACTER STATS</h2>
                <span id="sidebar-keys-hint" className="sr-only">
                    Use arrow keys to move
                </span>
                {mainNavigationItems.map((item) => {
                    const count = changes.filter((c) => changeAffectsStat(c, item.name)).length;
                    return (
                        <button
                            key={item.name}
                            data-stat-navigation
                            data-stat-name={item.name}
                            aria-current={section === item.name ? 'page' : undefined}
                            tabIndex={item.name === (statTab ?? section) ? 0 : -1}
                            onFocus={() => setStatTab(item.name)}
                            onClick={() => {
                                selectStat(item.name);
                            }}
                        >
                            {isMovementView(item) ? (
                                <img
                                    className="stat-icon"
                                    src={mobility}
                                    width={20}
                                    height={20}
                                    alt=""
                                />
                            ) : (
                                <ManifestIcon
                                    className="stat-icon"
                                    hash={item.hash}
                                    size={20}
                                    decorative
                                />
                            )}
                            <span className="stat-label">{item.name}</span>
                            {count > 0 && (
                                <span className="count-badge" aria-label={`${count} changes`}>
                                    {badgeCount(count)}
                                </span>
                            )}
                        </button>
                    );
                })}
                <div className="sidebar-footer">
                    <span className="sidebar-source">
                        {source.readOnly ? 'Local dev data' : 'Connected to GitHub'}
                    </span>
                    <button
                        type="button"
                        className="shortcuts-link"
                        aria-keyshortcuts="Shift+?"
                        onClick={() => setDialog('shortcuts')}
                    >
                        <kbd aria-hidden="true">?</kbd>
                        <span>Shortcuts</span>
                    </button>
                </div>
            </nav>
            <main id="main" className="main" tabIndex={-1}>
                {file ? (
                    <Suspense fallback={<p role="status">Loading editor…</p>}>
                        <StatView
                            key={section}
                            spec={spec}
                            file={file}
                            movement={isMovementView(spec)}
                            request={request}
                            selection={navigationSelection}
                            onNavigate={navigateSelection}
                        />
                    </Suspense>
                ) : (
                    <p className="error">No source file found for {section}.</p>
                )}
            </main>
            <Suspense
                fallback={
                    <p className="dialog-loading" role="status">
                        Loading dialog…
                    </p>
                }
            >
                {dialog === 'pending' && (
                    <PendingChanges
                        onClose={() => setDialog(null)}
                        onGo={goChange}
                        onGoDraft={go}
                        onStep={next}
                        {...(source.readOnly
                            ? {}
                            : {
                                  onSave: (message: string) => {
                                      setSaveMessage(message);
                                      setDialog('save');
                                  },
                              })}
                    />
                )}
                {dialog === 'save' && (
                    <SaveDialog
                        initialMessage={saveMessage}
                        onClose={() => {
                            setSaveMessage('');
                            setDialog(null);
                        }}
                    />
                )}
                {dialog === 'publish' && <PublishDialog onClose={() => setDialog(null)} />}
                {dialog === 'jump' && <QuickJump onClose={() => setDialog(null)} onGo={go} />}
                {dialog === 'recovery' && <RecoveryDialog onClose={() => setDialog(null)} />}
                {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
                {dialog === 'more' && (
                    <MoreSheet
                        sourceLabel={source.label}
                        accountLabel={accountLabel}
                        readOnly={source.readOnly}
                        filePath={file}
                        publishReason={publishReason}
                        changeCount={changes.length}
                        onPublish={() => setDialog('publish')}
                        onStepChange={next}
                        onRecovery={() => setDialog('recovery')}
                        onShortcuts={() => setDialog('shortcuts')}
                        exitLabel={exitLabel}
                        onExit={onExit}
                        onClose={() => setDialog(null)}
                    />
                )}
            </Suspense>
            {disconnecting && (
                <ConfirmDialog
                    title={exitLabel}
                    message="Unsaved work remains in local recovery on this browser. Use Recovery to discard stored data."
                    confirmLabel={exitLabel}
                    onClose={() => setDisconnecting(false)}
                    onConfirm={onDisconnect}
                />
            )}
        </div>
    );
}
export default function App() {
    useVisualViewport();
    const [session] = useState(() => new OAuthSession());
    const [signingOut, setSigningOut] = useState(false);
    const [signOutError, setSignOutError] = useState('');
    const [loginScreen, resetLoginScreen] = useState(0);
    const [recovery, setRecovery] = useState<{
        revision: number;
        snapshot?: RecoverySnapshot | undefined;
    }>({
        revision: 0,
    });
    const [connection, setConnection] = useState<{ source: DataSource; loaded: LoadedData } | null>(
        null,
    );
    async function signOut() {
        setSigningOut(true);
        setSignOutError('');
        resetLoginScreen((current) => current + 1);
        setRecovery({ revision: 0 });
        setConnection(null);
        try {
            await session.signOut();
        } catch (reason) {
            setSignOutError((reason as Error).message);
        } finally {
            setSigningOut(false);
        }
    }
    return connection ? (
        <Suspense fallback={<p role="status">Opening workspace…</p>}>
            <EditorCrashBoundary
                key={recovery.revision}
                source={connection.source}
                recover={(snapshot) =>
                    setRecovery(({ revision }) => ({ revision: revision + 1, snapshot }))
                }
            >
                <ManifestProvider>
                    <EditorProvider
                        source={connection.source}
                        loaded={connection.loaded}
                        snapshot={recovery.snapshot}
                    >
                        <ConnectionObserver onChange={setConnection} />
                        <RecoveryGate>
                            <Workspace
                                onDisconnect={() => {
                                    if (connection.source.readOnly) {
                                        setRecovery({ revision: 0 });
                                        setConnection(null);
                                    } else {
                                        void signOut();
                                    }
                                }}
                            />
                        </RecoveryGate>
                    </EditorProvider>
                </ManifestProvider>
            </EditorCrashBoundary>
        </Suspense>
    ) : (
        <LoginScreen
            key={loginScreen}
            session={session}
            signingOut={signingOut}
            signOutError={signOutError}
            onSignOut={() => void signOut()}
            onLoad={(source, loaded) => setConnection({ source, loaded })}
        />
    );
}
