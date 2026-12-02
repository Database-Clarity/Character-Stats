import {
    memo,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
    type SyntheticEvent,
} from 'react';
import {
    labelParts,
    equal,
    groupRowsByValue,
    groupValue,
    nextGroupSnapshot,
    type GroupSnapshot,
    type EntityRow,
} from '../state/editing';
import type { FieldSpec } from '../../core';
import { HashIdentity } from './ManifestUI';
import { ItemMenu, type ItemAction } from './ItemMenu';
import type { ManifestTable } from '../manifest';
import { rovingIndex } from './navigationShortcuts';
import { collectionLabel, plural } from './textFormat';

const groupKey = (id: string) => `group:${id}`;
const editKey = (id: string) => `edit:${id}`;

export const EntityRows = memo(function EntityRows({
    collection,
    entityName,
    idKey,
    rows,
    draft,
    selected,
    search,
    actions,
    onSearch,
    onSelect,
    onNavigate,
    onEditGroup,
    onAdd,
    onAddFromManifest,
    wheelKeys,
    groupBy,
    editingGroup,
    headerAction,
    typing = false,
}: {
    collection: string;
    entityName: string;
    idKey: string;
    rows: (EntityRow & { searchKey: string; table: ManifestTable | undefined })[];
    draft?: Record<string, unknown> | undefined;
    selected: string | null;
    search: string;
    wheelKeys: RefObject<string[]>;
    actions(item: Record<string, unknown>, isDeleted: boolean): ItemAction[];
    onSearch(value: string): void;
    onSelect(key: string | null): void;
    onNavigate(key: string | null): void;
    onEditGroup?(memberIds: string[], triggerKey: string): void;
    onAdd(): void;
    onAddFromManifest(): void;
    /** Registry field (`groupBy`) whose shared values group the rows. */
    groupBy?: FieldSpec | undefined;
    editingGroup?: string[] | null;
    headerAction?: ReactNode;
    /** A text field in the editor has focus: rows keep their group until it ends. */
    typing?: boolean;
}) {
    const [menu, setMenu] = useState<{ id: string; signal: number }>({ id: '', signal: 0 });
    const list = useRef<HTMLDivElement>(null);
    const hintId = useId();
    // Roving tabindex: one Tab stop in the list, arrows/Home/End move it, collapsed groups drop out.
    const [tabKey, setTabKey] = useState<string | null>(null);
    const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
    // Rows keep their group while the grouping value is typed; any other value change regroups.
    const snapshot = useRef<GroupSnapshot | undefined>(undefined);
    snapshot.current = nextGroupSnapshot(
        snapshot.current,
        `${selected}|${editingGroup?.join(',') ?? ''}`,
        typing,
        rows,
        idKey,
        groupBy?.key ?? '',
    );
    const snapshotValues = snapshot.current?.values;
    const rowKey = ({ key, item }: EntityRow) => key ?? String(item[idKey]);
    const grouped = useMemo(
        () =>
            groupBy
                ? groupRowsByValue(rows, (row) => {
                      const id = rowKey(row);
                      const value = snapshotValues?.has(id)
                          ? snapshotValues.get(id)
                          : row.item[groupBy.key];
                      return groupValue(groupBy, value);
                  })
                : undefined,
        [rows, groupBy, snapshotValues, idKey],
    );
    const group = groupBy ? labelParts(groupBy) : { name: '', unit: '' };
    const withUnit = (value: number) => (group.unit ? `${value} ${group.unit}` : String(value));
    const filteredRows = useMemo(() => {
        const query = search.trim().toLowerCase();
        return new Set(rows.filter((row) => row.searchKey.includes(query)));
    }, [rows, search]);
    const matchesSearch = (row: EntityRow) => filteredRows.has(row as (typeof rows)[number]);
    const canEditGroup = (groupRows: EntityRow[]) =>
        !!onEditGroup && groupRows.filter((row) => !row.deleted).length > 1;
    // Roving order: group header, its Edit group button, then its rows (when open and non-empty).
    const groupKeys = (id: string, groupRows: EntityRow[], withEdit: boolean) => {
        const visible = groupRows.filter(matchesSearch);
        if (!visible.length) return [];
        return closed.has(id)
            ? [groupKey(id)]
            : [groupKey(id), ...(withEdit ? [editKey(id)] : []), ...visible.map(rowKey)];
    };
    const visibleKeys = [
        ...(draft ? ['draft'] : []),
        ...(grouped
            ? [
                  ...grouped.groups.flatMap(({ value: cooldown, rows: groupRows }) =>
                      groupKeys(String(cooldown), groupRows, canEditGroup(groupRows)),
                  ),
                  ...groupKeys('none', grouped.ungrouped, false),
              ]
            : rows.filter(matchesSearch).map(rowKey)),
    ];
    useEffect(() => {
        wheelKeys.current = [
            ...(draft ? ['draft'] : []),
            ...(grouped
                ? [...grouped.groups.flatMap((group) => group.rows), ...grouped.ungrouped]
                : rows
            )
                .filter(matchesSearch)
                .map(rowKey),
        ];
    }, [wheelKeys, draft, grouped, rows, filteredRows, idKey]);
    const tabStop =
        tabKey !== null && visibleKeys.includes(tabKey)
            ? tabKey
            : selected !== null && visibleKeys.includes(selected)
              ? selected
              : visibleKeys[0];
    const groupToggle = (key: string) => (event: SyntheticEvent<HTMLDetailsElement>) => {
        const open = event.currentTarget.open;
        setClosed((previous) => {
            if (open !== previous.has(key)) return previous;
            const next = new Set(previous);
            if (open) next.delete(key);
            else next.add(key);
            return next;
        });
    };
    /** Roving-tabindex props for a non-row stop (group header, Edit group button). */
    const roving = (key: string) => ({
        'data-item-key': key,
        tabIndex: tabStop === key ? 0 : -1,
        onFocus: () => setTabKey(key),
    });
    const rowButton = (key: string) =>
        list.current?.querySelector<HTMLElement>(`[data-item-key="${CSS.escape(key)}"]`);
    function onRowKeys(event: KeyboardEvent<HTMLElement>) {
        const target = event.target;
        if (!(target instanceof HTMLElement) || target.dataset.itemKey === undefined) return;
        if (event.ctrlKey || event.altKey || event.metaKey) return;
        const key = target.dataset.itemKey;
        if (
            target.classList.contains('row-select') &&
            (event.key === 'ContextMenu' ||
                (event.key === 'F10' && event.shiftKey) ||
                (event.key === 'ArrowRight' && !event.shiftKey))
        ) {
            event.preventDefault();
            setMenu({ id: key, signal: Date.now() });
            return;
        }
        if (event.shiftKey || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = rovingIndex(visibleKeys.length, visibleKeys.indexOf(key), event.key);
        const nextKey = next === undefined ? undefined : visibleKeys[next];
        if (nextKey === undefined) return;
        setTabKey(nextKey);
        rowButton(nextKey)?.focus();
    }
    const tables = useMemo(() => new Map(rows.map((row) => [row.item, row.table])), [rows]);
    function renderRow(row: EntityRow) {
        const { item, deleted: isDeleted, old } = row;
        const id = rowKey(row),
            status = isDeleted ? 'deleted' : !old ? 'added' : !equal(item, old) ? 'modified' : '';
        return (
            <li
                key={id}
                className={`item-row ${status} ${selected === id ? 'selected' : ''}`}
                onContextMenu={(e) => {
                    e.preventDefault();
                    onSelect(id);
                    setMenu({ id, signal: Date.now() });
                }}
            >
                <button
                    className="row-select"
                    data-item-key={id}
                    aria-pressed={selected === id}
                    tabIndex={tabStop === id ? 0 : -1}
                    onFocus={() => setTabKey(id)}
                    onClick={() => onNavigate(id)}
                >
                    <HashIdentity
                        hash={Number(item[idKey])}
                        name={String(item.Name)}
                        table={tables.get(item)}
                    />
                    {status && (
                        <span className={`row-status ${status}`} title={status}>
                            {status === 'added' ? '+' : status === 'deleted' ? '−' : '●'}
                            <span className="sr-only">{status}</span>
                        </span>
                    )}
                </button>
                <ItemMenu
                    label={`Actions for ${item.Name}`}
                    actions={actions(item, isDeleted)}
                    openSignal={menu.id === id ? menu.signal : 0}
                    onSignalHandled={() =>
                        setMenu((current) => (current.id === id ? { id: '', signal: 0 } : current))
                    }
                    tabStop={false}
                    focusOnClose={() => rowButton(id)}
                />
            </li>
        );
    }
    useEffect(() => {
        list.current
            ?.querySelector<HTMLElement>('[aria-pressed="true"]')
            ?.scrollIntoView({ block: 'nearest' });
    }, [selected, typing]);
    return (
        <section className="entity-list" aria-label={collectionLabel(collection)}>
            <div className="list-controls">
                <div className="pane-header">
                    <h2>{collectionLabel(collection)}</h2>
                    <span className="muted mono">{rows.filter((row) => !row.deleted).length}</span>
                    <div className="toolbar">
                        {headerAction}
                        <button
                            className="icon-button"
                            aria-label={`Add ${entityName} draft`}
                            title="Create draft"
                            onClick={onAdd}
                        >
                            +
                        </button>
                        <button
                            className="icon-button"
                            disabled={!!draft}
                            aria-label="Add from manifest"
                            title="Add from manifest"
                            onClick={onAddFromManifest}
                        >
                            ◈+
                        </button>
                    </div>
                </div>
                <input
                    aria-label={`Search ${collectionLabel(collection)}`}
                    data-collection-search
                    type="search"
                    value={search}
                    placeholder="Filter by name or hash…"
                    onChange={(e) => onSearch(e.target.value)}
                />
            </div>
            <div
                className="scroll-pane item-rows"
                role="group"
                aria-label={`${collectionLabel(collection)} items`}
                aria-describedby={hintId}
                ref={list}
                onKeyDown={onRowKeys}
            >
                <span id={hintId} className="sr-only">
                    Use arrow keys to move
                </span>
                {draft && (
                    <button
                        className="draft-row"
                        data-item-key="draft"
                        aria-pressed={selected === 'draft'}
                        tabIndex={tabStop === 'draft' ? 0 : -1}
                        onFocus={() => setTabKey('draft')}
                        onClick={() => onNavigate('draft')}
                    >
                        <span className="badge">DRAFT</span>
                        <span>{String(draft.Name ?? '') || 'New draft'}</span>
                        <small>Not added to list</small>
                    </button>
                )}
                <ul>
                    {grouped ? (
                        <>
                            {grouped.groups.map(({ value: cooldown, rows: groupRows }) => {
                                const visible = groupRows.filter(matchesSearch);
                                if (!visible.length) return null;
                                const active = groupRows.filter((row) => !row.deleted),
                                    ids = active.map(rowKey);
                                const isEditing =
                                    editingGroup?.length === ids.length &&
                                    ids.every((id) => editingGroup.includes(id));
                                return (
                                    <li className="cooldown-group" key={cooldown}>
                                        <details
                                            open={!closed.has(String(cooldown))}
                                            onToggle={groupToggle(String(cooldown))}
                                        >
                                            <summary {...roving(groupKey(String(cooldown)))}>
                                                <strong>{group.name}</strong>
                                                <span className="mono">{withUnit(cooldown)}</span>
                                                <span className="muted">
                                                    {plural(groupRows.length, 'entry', 'entries')}
                                                </span>
                                            </summary>
                                            {canEditGroup(groupRows) && onEditGroup && (
                                                <button
                                                    className="cooldown-group-edit"
                                                    {...roving(editKey(String(cooldown)))}
                                                    aria-pressed={isEditing}
                                                    aria-label={`Edit shared fields for all ${active.length} entries with ${group.name.toLowerCase()} ${withUnit(cooldown)}`}
                                                    title={`Edit shared fields for all ${active.length} entries in this group`}
                                                    onClick={() => {
                                                        if (!groupBy) return;
                                                        const currentIds = rows
                                                            .filter(
                                                                (row) =>
                                                                    !row.deleted &&
                                                                    groupValue(
                                                                        groupBy,
                                                                        row.item[groupBy.key],
                                                                    ) === cooldown,
                                                            )
                                                            .map(rowKey);
                                                        if (currentIds.length > 1)
                                                            onEditGroup(
                                                                currentIds,
                                                                editKey(String(cooldown)),
                                                            );
                                                    }}
                                                >
                                                    Edit group ({active.length})
                                                </button>
                                            )}
                                            <ul>{visible.map(renderRow)}</ul>
                                        </details>
                                    </li>
                                );
                            })}
                            {grouped.ungrouped.some(matchesSearch) && (
                                <li className="cooldown-group">
                                    <details
                                        open={!closed.has('none')}
                                        onToggle={groupToggle('none')}
                                    >
                                        <summary {...roving(groupKey('none'))}>
                                            <strong>No {group.name.toLowerCase()}</strong>
                                        </summary>
                                        <ul>
                                            {grouped.ungrouped.filter(matchesSearch).map(renderRow)}
                                        </ul>
                                    </details>
                                </li>
                            )}
                        </>
                    ) : (
                        rows.filter(matchesSearch).map(renderRow)
                    )}
                </ul>
                {!rows.length && <p className="empty-state">No items. Use + to start a draft.</p>}
                {rows.length > 0 && search && !rows.some(matchesSearch) && (
                    <p className="empty-state">No items match “{search}”.</p>
                )}
            </div>
        </section>
    );
});
