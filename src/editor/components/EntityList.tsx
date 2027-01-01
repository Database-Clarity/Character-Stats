import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    collectionItems,
    isAbilityRole,
    isRecord,
    statRegistry,
    validateEntity,
    type EntitySpec,
    type StatSource,
    type StatSpec,
} from '../../core';
import { useEditorSelector } from '../state/store';
import {
    type EntityFormSession,
    createItemDraft,
    sameValue,
    equal,
    entityRowKey,
    replaceEntityRow,
    groupByField,
    hasDraftIdentity,
    identityKey,
    indexEntityRows,
    selectEntityFormSession,
} from '../state/editing';
import { useManifest } from '../manifest';
import { entityManifestTable } from './manifestHelpers';
import { statFilePath } from '../state/paths';
import { ManifestPicker, collectionFilter } from './ManifestUI';
import { type ItemAction } from './ItemMenu';
import { ConfirmDialog } from './ConfirmDialog';
import {
    PHONE_LAYOUT_QUERY,
    scrollingAncestor,
    useDockedContext,
    useMediaMatch,
} from './EditorPrimitives';
import { ContextPanel, CooldownContextSummary, useCooldownContextState } from './ContextPanel';
import { EntityRows } from './EntityRows';
import { ItemEditorPane } from './ItemEditorPane';
import { AbilityGroupEditor } from './AbilityGroupEditor';
import {
    consumeWheelNavigation,
    neighbourAfterRemoval,
    nextCollectionSelection,
    normalizeWheelDeltaY,
    pickAutoSelectKey,
    type WheelNavigationState,
} from './navigationShortcuts';
import type { NavigationMode } from './navigationHistory';
import { plural } from './textFormat';

interface PendingConfirm {
    title: string;
    message: string;
    confirmLabel: string;
    run(): void;
}

/** Focus follows navigation: the editor heading, or its first field for a new draft. */
interface PendingFocus {
    key: string | null;
    target: 'heading' | 'field' | 'list';
    rowKey?: string;
    at: number;
}

/** The item last selected per `${stat}:${collection}`, so returning to a collection reopens it. */
const rememberedSelection = new Map<string, string>();

function changedFieldCount(old: Record<string, unknown>, item: Record<string, unknown>) {
    return [...new Set([...Object.keys(old), ...Object.keys(item)])].filter(
        (key) => !equal(old[key], item[key]),
    ).length;
}

export function EntityList({
    spec,
    items,
    file,
    collection,
    stat,
    statSpec,
    source,
    entrySource,
    selected,
    groupMembers: selectedGroupMembers,
    onSelect,
    onNavigate,
    onNavigateGroup,
    onChange,
    context,
    contextSummary,
    previewOpen,
    onPreviewOpenChange,
    onOpenMember,
}: {
    spec: EntitySpec;
    items: Record<string, unknown>[];
    file: string;
    collection: string;
    stat: string;
    statSpec: StatSpec;
    source: StatSource;
    entrySource: Record<string, unknown>;
    selected: string | null;
    groupMembers: string[] | undefined;
    onSelect(key: string | null): void;
    onNavigate(key: string | null, mode: NavigationMode): void;
    onNavigateGroup(memberIds: string[]): void;
    onChange(next: Record<string, unknown>[]): void;
    context?: ReactNode;
    /** One-line result of `context` for the editor header where the context is a sheet. */
    contextSummary?: ReactNode;
    previewOpen?: boolean;
    onPreviewOpenChange?(open: boolean): void;
    onOpenMember(collection: string, key: string): void;
}) {
    const [formSession, setFormSession] = useState<EntityFormSession>(() => ({
        selected,
        baseline: selected,
        token: 0,
    }));
    const [search, setSearch] = useState(''),
        [picker, setPicker] = useState(false),
        [localContextOpen, setLocalContextOpen] = useState(false),
        [deletion, setDeletion] = useState<{ item: Record<string, unknown>; index: number } | null>(
            null,
        ),
        [confirm, setConfirm] = useState<PendingConfirm | null>(null);
    const editingGroup = selectedGroupMembers ?? null;
    const contextId = useId();
    const contextOpen = previewOpen ?? localContextOpen;
    const setContextOpen = onPreviewOpenChange ?? setLocalContextOpen;
    const contextDocked = useDockedContext();
    const contextState = useCooldownContextState();
    const contextClose = useRef<HTMLButtonElement>(null);
    const groupTriggerKey = useRef<string | undefined>(undefined);
    const wheelKeys = useRef<string[]>([]);
    const pendingFocus = useRef<PendingFocus | null>(null);
    const phone = useMediaMatch(PHONE_LAYOUT_QUERY);
    const scope = `${stat}:${collection}`;
    const autoSelectedScope = useRef<string | null>(null);
    const layout = useRef<HTMLDivElement>(null),
        wheelNavigation = useRef<WheelNavigationState>({
            accumulated: 0,
            direction: null,
            lastNavigation: 0,
        });
    const originalFile = useEditorSelector((state) => state.originalValues[file]);
    const dispatch = useEditorSelector((state) => state.dispatch);
    const { lookup } = useManifest();
    const referenceType = spec.fields.find((field) => field.refTypeField)?.refTypeField;
    const superSpec = statRegistry.find((entry) =>
        Object.values(entry.collections).some((entity) => entity.role === 'superAbility'),
    );
    const superSource = useEditorSelector((state) => {
        const path = superSpec && statFilePath(state.values, superSpec.name);
        return path ? state.values[path] : undefined;
    });
    const supers = useMemo(
        () =>
            collectionItems(
                superSource,
                superSpec?.collections ?? {},
                (entity) => entity.role === 'superAbility',
            ),
        [superSource, superSpec],
    );
    const overrides = useMemo(
        () => collectionItems(source, statSpec.collections, (entity) => entity.role === 'override'),
        [source, statSpec],
    );
    const manifestTable = (item: Record<string, unknown>) => entityManifestTable(spec, item);
    const idKey = identityKey(spec),
        draftKey = `${file}:${collection}`,
        draft = useEditorSelector((state) => state.itemDrafts[draftKey]);
    const existingHashes = useMemo(
        () => new Set(items.map((item) => Number(item[idKey])).filter(Number.isFinite)),
        [items, idKey],
    );
    const oldFile = isRecord(originalFile) ? originalFile : {};
    const rawSaved = oldFile[collection];
    const saved = useMemo(
        () => (Array.isArray(rawSaved) ? rawSaved.filter(isRecord) : []),
        [rawSaved],
    );
    const {
        currentById,
        savedById,
        rows: indexedRows,
    } = useMemo(() => indexEntityRows(items, saved, idKey), [items, saved, idKey]);
    const current = selected === 'draft' ? draft : selected ? currentById.get(selected) : undefined;
    const editingMembers =
        editingGroup?.map((id) => currentById.get(id)).filter((item) => item !== undefined) ?? [];
    const contextGroupMembers =
        editingGroup && editingMembers.length === editingGroup.length && editingMembers.length > 1
            ? editingMembers
            : undefined;
    const original = selected && selected !== 'draft' ? savedById.get(selected) : undefined;
    const deleted = !!original && !current;
    const editorValue = current ?? original;
    const identity = editorValue?.[idKey];
    const hash = typeof identity === 'number' && Number.isFinite(identity) ? identity : Number.NaN;
    const manifest = Number.isFinite(hash)
        ? lookup(hash, editorValue ? manifestTable(editorValue) : undefined)
        : undefined;
    const errors = useMemo(
        () => (draft ? validateEntity(spec, draft).filter((i) => i.severity === 'error') : []),
        [draft, spec],
    );
    const duplicate = !!draft && existingHashes.has(Number(draft[idKey]));
    const draftReady = !!draft && hasDraftIdentity(spec, draft);
    useEffect(() => {
        setFormSession((session) => selectEntityFormSession(session, selected));
    }, [selected]);
    useEffect(() => {
        const pending = pendingFocus.current;
        if (!pending || pending.key !== selected || Date.now() - pending.at > 2000) return;
        const root = layout.current?.querySelector<HTMLElement>('.item-editor');
        let target =
            pending.target === 'field'
                ? root?.querySelector<HTMLElement>(
                      '.editor-body input, .editor-body textarea, .editor-body select',
                  )
                : root?.querySelector<HTMLElement>('.editor-title');
        if (pending.target === 'list') {
            const row =
                pending.rowKey &&
                layout.current?.querySelector<HTMLElement>(
                    '[data-item-key="' + CSS.escape(pending.rowKey) + '"]',
                );
            target =
                row && row.getClientRects().length
                    ? row
                    : layout.current?.querySelector<HTMLElement>('[data-collection-search]');
        }
        // Hidden panes (the phone layout shows one at a time) can't take focus yet.
        if (!target || target.getClientRects().length === 0) return;
        pendingFocus.current = null;
        target.focus({ preventScroll: true });
    });
    useEffect(() => {
        if (selected !== null && selected !== 'draft') rememberedSelection.set(scope, selected);
    }, [scope, selected]);
    // Wide layouts open an item when a collection appears with none selected, once per
    // collection visit: a later manifest re-sort never re-picks. Phones start on the list.
    useEffect(() => {
        if (autoSelectedScope.current === scope) return;
        autoSelectedScope.current = scope;
        const key = pickAutoSelectKey({
            visibleKeys: wheelKeys.current.filter((candidate) => currentById.has(candidate)),
            remembered: rememberedSelection.get(scope),
            selected,
            phone,
            editingGroup: editingGroup !== null,
            query: search,
            hasDraft: !!draft,
        });
        if (key === undefined) return;
        setFormSession((session) => selectEntityFormSession(session, key));
        onNavigate(key, 'sync');
    }, [scope]);
    useEffect(() => {
        const element = layout.current;
        if (!element) return;
        const onWheel = (event: WheelEvent) => navigateCollectionOnWheel(event);
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    });
    const abilities = useMemo(
        () =>
            collectionItems(entrySource, statSpec.collections, (entity) =>
                isAbilityRole(entity.role),
            ),
        [entrySource, statSpec],
    );
    const hasContext = !!context || abilities.length > 0;
    const summary = hasContext
        ? (contextSummary ?? (
              <CooldownContextSummary
                  source={source}
                  collection={collection}
                  selected={current}
                  groupMembers={contextGroupMembers}
                  state={contextState}
              />
          ))
        : undefined;
    const rows = useMemo(
        () =>
            indexedRows
                .map((row) => {
                    const { item } = row;
                    const table = manifestTable(item);
                    const identity = item[idKey];
                    const manifestName = lookup(Number(identity), table)?.name;
                    return {
                        ...row,
                        table,
                        sortName: String(manifestName ?? item.Name),
                        searchKey: (
                            String(item.Name ?? '') +
                            ' ' +
                            String(identity ?? '') +
                            ' ' +
                            (manifestName ?? '')
                        ).toLowerCase(),
                    };
                })
                .sort((a, b) => a.sortName.localeCompare(b.sortName)),
        [indexedRows, lookup, idKey, spec.role],
    );
    const queryMatches = useMemo(() => {
        const query = search.trim().toLowerCase();
        return rows.filter((row) => row.searchKey.includes(query)).length;
    }, [rows, search]);
    function selectItem(key: string | null) {
        setFormSession((session) => selectEntityFormSession(session, key));
        onSelect(key);
    }
    function focusAfter(key: string | null, target: PendingFocus['target'] = 'heading') {
        pendingFocus.current = { key, target, at: Date.now() };
    }
    function navigateItem(key: string | null, mode: NavigationMode) {
        // Phones swap the list for the editor, which unmounts the clicked row.
        if (mode === 'click' && key !== null && window.matchMedia(PHONE_LAYOUT_QUERY).matches)
            pendingFocus.current ??= { key, target: 'heading', at: Date.now() };
        setFormSession((session) => selectEntityFormSession(session, key));
        onNavigate(key, mode);
    }
    /** The neighbouring item in list order (the draft row is not part of stepping). */
    function neighbour(direction: 1 | -1): string | undefined {
        if (selected === null || selected === 'draft') return undefined;
        const keys = wheelKeys.current.filter((key) => key !== 'draft');
        const index = keys.indexOf(selected);
        return index < 0 ? undefined : keys[index + direction];
    }
    /**
     * Steps to the previous or next item without moving focus (the buttons cancel mousedown). A
     * field that had focus is focused again in the new item at the same viewport offset (N2).
     */
    function stepItem(direction: 1 | -1) {
        const key = neighbour(direction);
        if (key === undefined) return;
        const active = document.activeElement;
        const body = layout.current?.querySelector<HTMLElement>('.item-editor .editor-body');
        const fieldElement =
            active instanceof HTMLElement && body?.contains(active)
                ? active.closest<HTMLElement>('[data-field]')
                : null;
        const field = fieldElement?.dataset.field;
        const top = fieldElement?.getBoundingClientRect().top;
        setFormSession((session) => selectEntityFormSession(session, key));
        onNavigate(key, 'click');
        if (!field || top === undefined) return;
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                const target = layout.current?.querySelector<HTMLElement>(
                    `.item-editor .editor-body [data-field="${CSS.escape(field)}"]`,
                );
                if (!target) return;
                const scroller = scrollingAncestor(target);
                if (scroller) scroller.scrollTop += target.getBoundingClientRect().top - top;
                target
                    .querySelector<HTMLElement>('input, select, textarea, button')
                    ?.focus({ preventScroll: true });
            }),
        );
    }
    const stepRef = useRef(stepItem);
    stepRef.current = stepItem;
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
            if (document.querySelector('dialog[open]')) return;
            event.preventDefault();
            stepRef.current(event.key === 'PageDown' ? 1 : -1);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    function openMember(targetCollection: string, key: string) {
        if (targetCollection === collection) {
            focusAfter(key);
            navigateItem(key, 'click');
        } else onOpenMember(targetCollection, key);
    }
    function navigateCollectionOnWheel(event: WheelEvent) {
        if (
            !event.altKey ||
            !event.shiftKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.deltaY === 0
        )
            return;
        if (
            event.getModifierState('AltGraph') ||
            document.querySelector('dialog[open], [role="dialog"]:not([hidden]), .dialog-loading')
        )
            return;
        const keys = wheelKeys.current;
        if (!keys.length) return;
        event.preventDefault();
        const height = Math.max(layout.current?.clientHeight ?? 0, 1);
        const delta = normalizeWheelDeltaY(event.deltaY, event.deltaMode, height);
        const direction = consumeWheelNavigation(wheelNavigation.current, delta, Date.now());
        if (direction === undefined) return;
        const key = nextCollectionSelection(keys, selected, direction);
        if (key !== undefined) navigateItem(key, 'scroll');
    }
    function selectGroup(memberIds: string[], triggerKey: string) {
        groupTriggerKey.current = triggerKey;
        // Fine pointers land in the first shared field (W2c); touch keeps the keyboard closed.
        focusAfter(null, window.matchMedia('(pointer: fine)').matches ? 'field' : 'heading');
        setFormSession((session) => selectEntityFormSession(session, null));
        onNavigateGroup([...memberIds].sort());
    }
    /** Selection after the selected `id` left the list: its neighbour, else nothing. */
    function selectAfterRemoval(id: string) {
        const keys = wheelKeys.current.filter(
            (key) => key === id || (key !== 'draft' && currentById.has(key)),
        );
        const next = neighbourAfterRemoval(keys, id);
        if (next === undefined) {
            pendingFocus.current = { key: null, target: 'list', at: Date.now() };
            selectItem(null);
        } else {
            focusAfter(next);
            selectItem(next);
        }
    }
    function backToList() {
        pendingFocus.current = {
            key: null,
            target: 'list',
            at: Date.now(),
            ...(selected || groupTriggerKey.current
                ? { rowKey: (selected ?? groupTriggerKey.current)! }
                : {}),
        };
        if (!context) setContextOpen(false);
        navigateItem(null, 'click');
    }
    function closeContext() {
        setContextOpen(false);
        requestAnimationFrame(() => {
            const toggles = layout.current?.querySelectorAll<HTMLElement>('.context-summary');
            [...(toggles ?? [])].find((toggle) => toggle.getClientRects().length)?.focus();
        });
    }
    function toggleContext() {
        if (contextOpen) closeContext();
        else {
            setContextOpen(true);
            requestAnimationFrame(() => contextClose.current?.focus());
        }
    }
    function restoreSaved(item: Record<string, unknown>) {
        onChange([...items, replaceEntityRow(item, structuredClone(item))]);
        if (deletion && entityRowKey(item, idKey) === entityRowKey(deletion.item, idKey))
            setDeletion(null);
    }
    function undoDelete() {
        if (!deletion) return;
        const key = entityRowKey(deletion.item, idKey);
        if (currentById.has(key)) return;
        const next = [...items];
        next.splice(deletion.index, 0, deletion.item);
        onChange(next);
        setDeletion(null);
        focusAfter(key);
        navigateItem(key, 'click');
    }
    // Value a draft started with, so Discard only confirms after the author changed something.
    const initialDrafts = useRef(new Map<string, Record<string, unknown>>());
    function startDraft(value: Record<string, unknown>) {
        initialDrafts.current.set(draftKey, structuredClone(value));
        setDraft(value);
    }
    function setDraft(value?: Record<string, unknown>) {
        dispatch(
            value
                ? { type: 'item-draft', key: draftKey, value }
                : { type: 'item-draft', key: draftKey },
        );
    }
    function add(copy?: Record<string, unknown>) {
        if (draft) {
            if (!copy) {
                focusAfter('draft');
                navigateItem('draft', 'click');
            }
            return;
        }
        startDraft(createItemDraft(spec, items, copy));
        focusAfter('draft', 'field');
        navigateItem('draft', 'click');
        setSearch('');
    }
    function actions(item: Record<string, unknown>, isDeleted: boolean): ItemAction[] {
        const id = entityRowKey(item, idKey),
            old = savedById.get(id);
        return isDeleted
            ? [
                  {
                      label: 'Restore item',
                      onSelect: () => {
                          restoreSaved(item);
                          selectItem(id);
                      },
                  },
              ]
            : [
                  {
                      label: draft ? 'Duplicate (draft in progress)' : 'Duplicate',
                      disabled: !!draft,
                      onSelect: () => add(item),
                  },
                  ...(draft ? [{ label: 'Resume draft', onSelect: () => add() }] : []),
                  {
                      label: 'Revert changes',
                      disabled: !!old && equal(old, item),
                      onSelect: () => {
                          const revert = () => {
                              onChange(
                                  old
                                      ? items.map((i) =>
                                            i === item
                                                ? replaceEntityRow(i, structuredClone(old))
                                                : i,
                                        )
                                      : items.filter((i) => i !== item),
                              );
                              if (old) focusAfter(id);
                              else if (selected === id) selectAfterRemoval(id);
                          };
                          const count = old ? changedFieldCount(old, item) : 0;
                          if (old && count <= 1) revert();
                          else
                              setConfirm({
                                  title: 'Revert changes',
                                  message: old
                                      ? `Revert ${plural(count, 'changed field')} on ${String(item.Name) || id} to the saved values?`
                                      : `Remove ${String(item.Name) || id}? It has not been saved yet.`,
                                  confirmLabel: 'Revert',
                                  run: revert,
                              });
                      },
                  },
                  {
                      label: 'Delete',
                      danger: true,
                      onSelect: () => {
                          setDeletion({ item, index: items.indexOf(item) });
                          onChange(items.filter((i) => i !== item));
                          // A saved item stays open as deleted, where it can be restored.
                          if (old) {
                              focusAfter(id);
                              selectItem(id);
                          } else if (selected === id) selectAfterRemoval(id);
                      },
                  },
              ];
    }
    function addDraftToList() {
        if (!draft || !draftReady || errors.length > 0 || duplicate) return;
        const next = [...items, draft].sort((a, b) => String(a.Name).localeCompare(String(b.Name)));
        indexEntityRows(next, saved, idKey);
        onChange(next);
        navigateItem(entityRowKey(draft, idKey), 'click');
        setDraft();
    }
    function changeValue(next: Record<string, unknown>) {
        if (selected === 'draft') setDraft(next);
        else {
            onChange(items.map((item) => (item === current ? replaceEntityRow(item, next) : item)));
        }
    }
    function useManifestName() {
        if (!editorValue || !manifest) return;
        const next = { ...editorValue, Name: manifest.name };
        if (selected === 'draft') setDraft(next);
        else
            onChange(items.map((item) => (item === current ? replaceEntityRow(item, next) : item)));
    }
    const handlers = useRef({ actions, selectItem, navigateItem, selectGroup, add });
    handlers.current = { actions, selectItem, navigateItem, selectGroup, add };
    const rowHandlers = useMemo(
        () => ({
            actions: (item: Record<string, unknown>, deleted: boolean) =>
                handlers.current.actions(item, deleted),
            onSelect: (key: string | null) => handlers.current.selectItem(key),
            onNavigate: (key: string | null) => handlers.current.navigateItem(key, 'click'),
            onEditGroup: (ids: string[], trigger: string) =>
                handlers.current.selectGroup(ids, trigger),
            onAdd: () => handlers.current.add(),
            onAddFromManifest: () => setPicker(true),
        }),
        [],
    );
    return (
        <div
            ref={layout}
            className={`entity-layout ${context ? 'movement-preview-layout ' : ''}${contextOpen && !contextDocked ? 'context-open ' : ''}${selected !== null || editingGroup ? 'detail-open ' : ''}${hasContext ? '' : 'without-context'}`}
        >
            <EntityRows
                collection={collection}
                entityName={spec.name}
                idKey={idKey}
                rows={rows}
                draft={draft}
                selected={selected}
                search={search}
                groupBy={groupByField(spec)}
                editingGroup={editingGroup}
                undo={
                    deletion && !currentById.has(entityRowKey(deletion.item, idKey))
                        ? {
                              label: `Deleted ${String(deletion.item.Name ?? 'item')}`,
                              onUndo: undoDelete,
                              onDismiss: () => setDeletion(null),
                          }
                        : undefined
                }
                wheelKeys={wheelKeys}
                onSearch={setSearch}
                {...rowHandlers}
            />
            {editingGroup &&
            editingMembers.length === editingGroup.length &&
            editingMembers.length > 1 ? (
                <AbilityGroupEditor
                    spec={spec}
                    items={items}
                    members={editingMembers}
                    memberIds={editingGroup}
                    idKey={idKey}
                    collection={collection}
                    file={file}
                    savedById={savedById}
                    getManifestName={(memberHash, member) =>
                        lookup(memberHash, manifestTable(member))?.name
                    }
                    contextSummary={summary}
                    contextOpen={contextOpen}
                    contextId={contextId}
                    onToggleContext={toggleContext}
                    onBack={backToList}
                    onOpenMember={(member) => openMember(collection, entityRowKey(member, idKey))}
                    onChange={onChange}
                />
            ) : (
                <ItemEditorPane
                    spec={spec}
                    stat={stat}
                    statSpec={statSpec}
                    source={source}
                    collection={collection}
                    file={file}
                    selected={selected}
                    editorValue={editorValue}
                    saved={selected === 'draft' ? (editorValue ?? {}) : (original ?? {})}
                    abilities={abilities}
                    supers={supers}
                    overrides={overrides}
                    hash={hash}
                    manifestName={manifest?.name}
                    manifestTable={editorValue ? manifestTable(editorValue) : undefined}
                    deleted={deleted}
                    isDraft={selected === 'draft'}
                    formKey={formSession.token}
                    contextSummary={summary}
                    contextOpen={contextOpen}
                    contextId={contextId}
                    errors={errors.length}
                    duplicate={duplicate}
                    draftReady={draftReady}
                    actions={
                        editorValue && selected !== 'draft' ? actions(editorValue, deleted) : []
                    }
                    onToggleContext={toggleContext}
                    onBack={backToList}
                    onAddDraft={addDraftToList}
                    onDiscardDraft={() => {
                        const discard = () => {
                            setDraft();
                            pendingFocus.current = { key: null, target: 'list', at: Date.now() };
                            selectItem(null);
                        };
                        if (
                            draft &&
                            !sameValue(
                                draft,
                                initialDrafts.current.get(draftKey) ?? createItemDraft(spec, items),
                            )
                        ) {
                            setConfirm({
                                title: 'Discard draft',
                                message: 'Discard this draft and the values entered so far?',
                                confirmLabel: 'Discard',
                                run: discard,
                            });
                        } else discard();
                    }}
                    onRestoreDeleted={() => {
                        if (editorValue) restoreSaved(editorValue);
                    }}
                    onUseManifestName={useManifestName}
                    itemCount={currentById.size}
                    query={search}
                    queryMatches={queryMatches}
                    onAddBlank={() => add()}
                    onAddFromManifest={() => setPicker(true)}
                    onClearFilter={() => setSearch('')}
                    onStep={{
                        previous: neighbour(-1) === undefined ? undefined : () => stepItem(-1),
                        next: neighbour(1) === undefined ? undefined : () => stepItem(1),
                    }}
                    onChange={changeValue}
                />
            )}
            {hasContext && (
                <div
                    id={contextId}
                    onKeyDown={(event) => {
                        if (!contextDocked && contextOpen && event.key === 'Escape') closeContext();
                    }}
                    className={`context-slot${contextGroupMembers !== undefined ? ' context-slot-with-group' : ''}`}
                >
                    <button
                        className="context-close icon-button"
                        ref={contextClose}
                        aria-label={context ? 'Close speed preview' : 'Close context'}
                        onClick={closeContext}
                    >
                        ×
                    </button>
                    {(contextOpen || contextDocked) &&
                        (context ?? (
                            <ContextPanel
                                source={source}
                                collection={collection}
                                selected={current}
                                groupMembers={contextGroupMembers}
                                supers={supers}
                                state={contextState}
                                onOpenMember={(memberCollection, member) =>
                                    openMember(
                                        memberCollection,
                                        entityRowKey(
                                            member,
                                            identityKey(
                                                statSpec.collections[memberCollection] ?? spec,
                                            ),
                                        ),
                                    )
                                }
                            />
                        ))}
                </div>
            )}
            {confirm && (
                <ConfirmDialog
                    title={confirm.title}
                    message={confirm.message}
                    confirmLabel={confirm.confirmLabel}
                    onClose={() => setConfirm(null)}
                    onConfirm={() => {
                        setConfirm(null);
                        confirm.run();
                    }}
                />
            )}
            {picker && (
                <ManifestPicker
                    title={`Add ${spec.name} from manifest`}
                    chooseTable={referenceType !== undefined}
                    filter={collectionFilter(stat, collection)}
                    existing={existingHashes}
                    onClose={() => setPicker(false)}
                    onCreateBlank={() => {
                        setPicker(false);
                        add();
                    }}
                    onPick={(entry) => {
                        const next = {
                            ...createItemDraft(spec, items),
                            [idKey]: entry.hash,
                            Name: entry.name,
                            ...(referenceType ? { [referenceType]: entry.table } : {}),
                        };
                        startDraft(next);
                        navigateItem('draft', 'click');
                        setSearch('');
                        setPicker(false);
                    }}
                />
            )}
        </div>
    );
}
