import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { manifestTableFor } from '../manifest/types';
import {
    ManifestIcon,
    useManifest,
    type ManifestEntry,
    type ManifestStatus,
    type ManifestTable,
} from '../manifest';
import { duplicateNameNotes, identityLabel, manifestStateMessage } from './manifestHelpers';
export { collectionFilter } from './manifestHelpers';
import { Modal } from './Modal';
import { ClassIcon } from './ClassIcon';

export function HashIdentity({
    hash,
    name,
    compact = false,
    row = false,
    table,
    note,
}: {
    hash: number;
    name?: string | undefined;
    compact?: boolean;
    /** List row with a wrapping name and secondary type. The hash stays searchable. */
    row?: boolean;
    table?: ManifestTable | undefined;
    /** Muted suffix after the name, e.g. the class of a repeated subclass name. */
    note?: string | undefined;
}) {
    const { lookup } = useManifest();
    const entry = lookup(hash, table);
    const resolved = identityLabel(hash, name || entry?.name);
    const icon = (size: number) =>
        entry?.table === 'class' &&
        !entry.icon &&
        entry.classType !== undefined &&
        entry.classType !== 3 ? (
            <ClassIcon type={entry.classType} name={entry.name} size={size} />
        ) : (
            <ManifestIcon hash={hash} {...(table ? { table } : {})} size={size} />
        );
    if (row)
        return (
            <span className="hash-identity row-identity">
                <span className="identity-icon" aria-hidden="true">
                    {icon(20)}
                </span>
                <span className="row-identity-name">
                    {resolved ?? 'Unknown hash'}
                    {!entry && hash !== 0 && !name && (
                        <span className="warning"> · unknown hash</span>
                    )}
                </span>
                {entry?.typeName && <small className="row-identity-type">{entry.typeName}</small>}
            </span>
        );
    return (
        <span className={`hash-identity ${compact ? 'compact' : ''}`}>
            <span className="identity-icon" aria-hidden="true">
                {entry?.table === 'class' &&
                !entry.icon &&
                entry.classType !== undefined &&
                entry.classType !== 3 ? (
                    <ClassIcon type={entry.classType} name={entry.name} size={compact ? 20 : 28} />
                ) : (
                    <ManifestIcon
                        hash={hash}
                        {...(table ? { table } : {})}
                        size={compact ? 20 : 28}
                    />
                )}
            </span>
            <span className="identity-text">
                <span>
                    {resolved ?? 'Unknown hash'}
                    {note && <span className="muted"> · {note}</span>}
                    {!entry && hash !== 0 && !name && (
                        <span className="warning"> · unknown hash</span>
                    )}
                </span>
                <small className="mono muted identity-hash">
                    {hash}
                    {!compact && entry?.typeName ? ` · ${entry.typeName}` : ''}
                </small>
            </span>
        </span>
    );
}
/** Short, fixed-width manifest state for the top bar; the full text lives in the popover. */
export function manifestBadgeState(status: ManifestStatus): {
    glyph: string;
    text: string;
    tone: 'success' | 'warning' | 'error' | 'info' | 'muted';
    detail: string;
    action?: 'refresh' | 'retry';
} {
    switch (status.state) {
        case 'ready':
            return status.refreshError
                ? {
                      glyph: '▲',
                      text: 'Cached',
                      tone: 'warning',
                      detail: `Using cached manifest ${status.version}. Refresh failed: ${status.refreshError}`,
                      action: 'refresh',
                  }
                : status.refreshing
                  ? {
                        glyph: '◌',
                        text: 'Updating',
                        tone: 'info',
                        detail: `Manifest ${status.version}. Checking for a newer version…`,
                    }
                  : {
                        glyph: '●',
                        text: 'Manifest',
                        tone: 'success',
                        detail: `Manifest ${status.version} is ready.`,
                        action: 'refresh',
                    };
        case 'loading':
            return {
                glyph: '◌',
                text:
                    status.progress === undefined
                        ? 'Loading'
                        : `${Math.round(Math.min(100, Math.max(0, status.progress)))}%`,
                tone: 'info',
                detail: manifestStateMessage(status),
            };
        case 'error':
            return {
                glyph: '✕',
                text: 'Manifest',
                tone: 'error',
                detail: `Manifest unavailable: ${status.error}`,
                action: 'retry',
            };
        case 'disabled':
            return {
                glyph: '–',
                text: 'Manifest',
                tone: 'muted',
                detail: manifestStateMessage(status),
            };
    }
}

/**
 * The top-bar manifest status: a fixed-size button (never resizes the toolbar while loading)
 * whose popover holds the full state and the refresh or retry action.
 */
export function ManifestStatusBadge() {
    const { status, refresh } = useManifest();
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const popoverId = useId();
    const state = manifestBadgeState(status);
    useEffect(() => {
        if (!open) return;
        const close = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', close);
            document.removeEventListener('keydown', escape);
        };
    }, [open]);
    return (
        <div className="manifest-status-root" ref={root}>
            <button
                type="button"
                className={`manifest-status ${status.state}`}
                aria-label={`Manifest status: ${state.detail}`}
                aria-expanded={open}
                aria-controls={popoverId}
                onClick={() => setOpen(!open)}
            >
                <span className={`manifest-status-glyph ${state.tone}`} aria-hidden="true">
                    {state.glyph}
                </span>
                <span className="manifest-status-text" aria-hidden="true">
                    {state.text}
                </span>
            </button>
            <span className="sr-only" role="status" aria-live="polite">
                {state.detail}
            </span>
            <div id={popoverId} className="manifest-status-popover" role="note" hidden={!open}>
                <p>{state.detail}</p>
                {state.action && (
                    <button
                        type="button"
                        onClick={() => {
                            setOpen(false);
                            refresh();
                        }}
                    >
                        {state.action === 'retry' ? 'Retry' : 'Refresh manifest'}
                    </button>
                )}
            </div>
        </div>
    );
}

export function currentPickerEntry(
    liveQuery: string,
    resultQuery: string,
    selectable: readonly (readonly ManifestEntry[])[],
): ManifestEntry | undefined {
    if (liveQuery !== resultQuery) return undefined;
    return selectable.find((entries) => entries.length)?.[0];
}

export function ManifestPicker({
    title,
    filter,
    onPick,
    onClose,
    onCreateBlank,
    table,
    chooseTable = false,
    existing,
    onlyMatching = false,
}: {
    title: string;
    filter?: ((entry: ManifestEntry) => boolean) | undefined;
    onlyMatching?: boolean;
    onPick(entry: ManifestEntry): void;
    onClose(): void;
    onCreateBlank?(): void;
    table?: ManifestTable | undefined;
    chooseTable?: boolean;
    /** Hashes already in the collection: listed last as disabled "added" rows. */
    existing?: ReadonlySet<number>;
}) {
    const { searchGroups, status } = useManifest();
    const [query, setQuery] = useState('');
    const [pickedTable, setPickedTable] = useState<ManifestTable>('item');
    const searchTable = chooseTable ? pickedTable : table;
    const [debouncedQuery, setDebouncedQuery] = useState('');
    const results = useRef<HTMLDivElement>(null);
    const currentQuery = query === debouncedQuery;
    useEffect(() => {
        const timer = setTimeout(() => setDebouncedQuery(query), 120);
        return () => clearTimeout(timer);
    }, [query]);
    const groups = useMemo(() => {
        if (status.state !== 'ready') return [];
        const titles = filter && !onlyMatching ? ['Suggested', 'Other matches'] : ['Matches'];
        const addedGroup = titles.length;
        if (existing?.size) titles.push('Already added');
        const matches = searchGroups(debouncedQuery, {
            groups: titles.length,
            limit: 40,
            groupFor: (entry) => {
                if (searchTable && searchTable !== entry.table) return undefined;
                if (onlyMatching && filter && !filter(entry)) return undefined;
                if (existing?.has(entry.hash)) return addedGroup;
                return !filter || filter(entry) ? 0 : 1;
            },
        });
        const notes = duplicateNameNotes(matches.flat().filter((entry) => entry.isSubclass));
        const list = titles.map((title, i) => ({
            title,
            entries: matches[i] ?? [],
            added: i === addedGroup,
            notes,
        }));
        return debouncedQuery.trim() ? list.filter((group) => group.entries.length) : list;
    }, [searchGroups, status.state, debouncedQuery, filter, searchTable, existing, onlyMatching]);
    const count = groups.reduce((total, group) => total + group.entries.length, 0);
    function focusResult() {
        results.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    }
    return (
        <Modal title={title} onClose={onClose} sheet className="search-dialog">
            {chooseTable && (
                <label className="inline">
                    Reference type
                    <select
                        aria-label="Manifest reference type"
                        value={pickedTable}
                        onChange={(e) => setPickedTable(manifestTableFor(e.target.value) ?? 'item')}
                    >
                        <option value="item">Items</option>
                        <option value="itemCategory">Item categories</option>
                        <option value="equipableItemSet">Armor sets</option>
                    </select>
                </label>
            )}
            <label className="picker-search">
                Search manifest
                <input
                    data-autofocus
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === 'ArrowDown') {
                            event.preventDefault();
                            focusResult();
                        }
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            const first = currentPickerEntry(
                                event.currentTarget.value,
                                debouncedQuery,
                                groups
                                    .filter((group) => !group.added)
                                    .map((group) => group.entries),
                            );
                            if (first) onPick(first);
                        }
                    }}
                    placeholder="Name or hash..."
                />
            </label>
            <p className="help" role="status">
                {status.state === 'ready'
                    ? currentQuery
                        ? `${count} results - up to 40 per group`
                        : 'Searching…'
                    : manifestStateMessage(status)}
            </p>
            {status.state === 'error' && <p className="warning">{status.error}</p>}
            {status.state === 'ready' && status.refreshError && (
                <p className="warning" role="status">
                    Using cached manifest {status.version}. Refresh failed ({status.refreshError}).
                </p>
            )}
            <div
                ref={results}
                className="picker-results"
                aria-busy={!currentQuery}
                onKeyDown={(event) => {
                    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                    const buttons = Array.from(
                        event.currentTarget.querySelectorAll<HTMLButtonElement>(
                            'button:not(:disabled)',
                        ),
                    );
                    if (!buttons.length) return;
                    event.preventDefault();
                    const current = buttons.findIndex(
                        (button) => button === document.activeElement,
                    );
                    buttons[
                        (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                            buttons.length
                    ]?.focus();
                }}
            >
                {groups.map((group) => (
                    <section key={group.title} aria-label={group.title}>
                        <h4>{group.title}</h4>
                        {group.entries.map((entry) => {
                            return (
                                <button
                                    key={`${entry.table}:${entry.hash}`}
                                    disabled={group.added || !currentQuery}
                                    onClick={() => onPick(entry)}
                                >
                                    <HashIdentity
                                        hash={entry.hash}
                                        name={entry.name}
                                        table={entry.table}
                                        note={group.notes.get(entry.hash)}
                                    />
                                    {group.added && <span className="badge">added</span>}
                                </button>
                            );
                        })}
                        {!group.entries.length && (
                            <p className="muted">No matching entries in this group.</p>
                        )}
                    </section>
                ))}
                {status.state === 'ready' && currentQuery && !count && (
                    <p className="muted">No matching entries.</p>
                )}
            </div>
            {onCreateBlank && (status.state !== 'ready' || (currentQuery && !count)) && (
                <button onClick={onCreateBlank}>Create blank draft</button>
            )}
        </Modal>
    );
}
