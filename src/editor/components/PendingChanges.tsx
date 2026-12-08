import { commitMessage } from './commitMessage';
import { dismissHoldNote, holdNoteText, useHoldNotes } from '../state/holdNotes';
import { useEditorSelector } from '../state/store';
import { useState } from 'react';
import { ConfirmDialog } from './ConfirmDialog';
import { isRecord, movementSpec, statRegistry } from '../../core';
import { entityRowKeys, identityKey, type ChangeTarget, type EditorChange } from '../state/editing';
import { Collapse, FieldName } from './EditorPrimitives';
import { fieldLabel, fieldSpecAt, statRoot } from '../state/locationLabels';
import { MOVEMENT_FILE } from '../state/paths';
import { Modal } from './Modal';
import { formatChangeValue, structuredDiff, type StructuredChange } from '../state/structuredDiff';
import { collectionLabel, plural } from './textFormat';
function lineDiff(before: string, after: string): { type: string; text: string }[] {
    const a = before.replace(/\r\n/g, '\n').split('\n'),
        b = after.replace(/\r\n/g, '\n').split('\n');
    let start = 0,
        end = 0;
    while (start < a.length && start < b.length && a[start] === b[start]) start++;
    while (
        end < a.length - start &&
        end < b.length - start &&
        a[a.length - end - 1] === b[b.length - end - 1]
    )
        end++;
    return [
        ...a.slice(Math.max(0, start - 3), start).map((text) => ({ type: ' ', text })),
        ...a.slice(start, a.length - end).map((text) => ({ type: '-', text })),
        ...b.slice(start, b.length - end).map((text) => ({ type: '+', text })),
        ...a.slice(a.length - end, a.length - end + 3).map((text) => ({ type: ' ', text })),
    ];
}
function FullChangeValues({ before, after }: { before: unknown; after: unknown }) {
    return (
        <details>
            <summary>Show full old and new values</summary>
            <div>
                <strong>Old</strong>
                <pre>{formatChangeValue(before, true)}</pre>
            </div>
            <div>
                <strong>New</strong>
                <pre>{formatChangeValue(after, true)}</pre>
            </div>
        </details>
    );
}
function groupedItems(changes: EditorChange[]) {
    const groups = new Map<string, EditorChange[]>();
    for (const change of changes) {
        const key = JSON.stringify([
            change.file,
            change.tab,
            change.itemKey ?? change.item ?? null,
        ]);
        const group = groups.get(key);
        if (group) group.push(change);
        else groups.set(key, [change]);
    }
    return groups;
}
function DiffEntries({ changes }: { changes: StructuredChange[] }) {
    return (
        <ul>
            {changes.map((entry) => (
                <li key={entry.label}>
                    <strong>{entry.label}:</strong> {formatChangeValue(entry.before)}{' '}
                    {String.fromCharCode(0x2192)} {formatChangeValue(entry.after)}
                </li>
            ))}
        </ul>
    );
}
function ChangeRows({
    changes,
    onGo,
    itemLabel,
    source,
}: {
    itemLabel?: string;
    changes: EditorChange[];
    onGo(change: EditorChange): void;
    source: Record<string, unknown>;
}) {
    return (
        <>
            {changes.map((change) => (
                <div className="change-row" key={change.id}>
                    <span className={`row-status ${change.kind}`}>
                        {change.kind === 'modified' ? '●' : change.kind === 'added' ? '+' : '−'}
                    </span>
                    <div>
                        {change.field ? (
                            <strong>
                                <FieldName
                                    spec={{
                                        key: change.field,
                                        label: fieldLabel(change, source),
                                    }}
                                />
                            </strong>
                        ) : (
                            <strong>{change.kind + ' item'}</strong>
                        )}
                        {(() => {
                            const spec = fieldSpecAt(change);
                            const diff = structuredDiff(
                                change.before,
                                change.after,
                                spec?.precision,
                                spec,
                            );
                            return diff ? (
                                <div className="structured-diff mono">
                                    {diff.formatChange && <p>{diff.formatChange}</p>}
                                    {diff.changes.length ? (
                                        <>
                                            <DiffEntries changes={diff.changes.slice(0, 12)} />
                                            {diff.changes.length > 12 && (
                                                <details>
                                                    <summary>
                                                        Show {diff.changes.length - 12} more changed
                                                        entries
                                                    </summary>
                                                    <DiffEntries changes={diff.changes.slice(12)} />
                                                </details>
                                            )}
                                        </>
                                    ) : (
                                        !diff.formatChange && <p>No changed entries.</p>
                                    )}
                                    <FullChangeValues before={change.before} after={change.after} />
                                </div>
                            ) : (
                                <>
                                    <div className="change-values mono">
                                        <span>{formatChangeValue(change.before)}</span>
                                        <span aria-hidden="true">→</span>
                                        <span>{formatChangeValue(change.after)}</span>
                                    </div>
                                    <FullChangeValues before={change.before} after={change.after} />
                                </>
                            );
                        })()}
                    </div>
                    <button
                        aria-label={
                            'Go to ' +
                            [
                                itemLabel ?? change.item ?? change.stat,
                                change.field ? fieldLabel(change, source) : undefined,
                            ]
                                .filter(Boolean)
                                .join(' · ')
                        }
                        onClick={() => onGo(change)}
                    >
                        Go to
                    </button>
                </div>
            ))}
        </>
    );
}
/** Session-only "verify" notes for hold points added while editing curves (never saved). */
function HoldNotesList() {
    const notes = useHoldNotes();
    if (!notes.length) return null;
    return (
        <section className="hold-notes" aria-label="Values to verify">
            <strong>Verify before saving</strong>
            <ul>
                {notes.map((note) => (
                    <li key={note.key}>
                        <span>
                            {note.fieldLabel} · segment {note.segment + 1}: {holdNoteText(note)}
                        </span>
                        <span className="muted mono">{note.file}</span>
                        <button type="button" onClick={() => dismissHoldNote(note.key)}>
                            Dismiss
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function PendingChanges({
    onClose,
    onGo,
    onGoDraft,
    onStep,
    onSave,
}: {
    onClose(): void;
    onGo(change: EditorChange): void;
    onGoDraft(target: ChangeTarget): void;
    /** Previous / next change (the phone Changes sheet carries its own stepping). */
    onStep?(direction: 1 | -1): void;
    /** Opens the Save dialog with a prefilled message (hidden when the source is read-only). */
    onSave?(message: string): void;
}) {
    const sources = useEditorSelector((state) => state.sources);
    const dirty = useEditorSelector((state) => state.dirty);
    const originals = useEditorSelector((state) => state.originals);
    const originalValues = useEditorSelector((state) => state.originalValues);
    const values = useEditorSelector((state) => state.values);
    const serialized = useEditorSelector((state) => state.serialized);
    const dispatch = useEditorSelector((state) => state.dispatch);
    const changes = useEditorSelector((state) => state.changes);
    const itemDrafts = useEditorSelector((state) => state.itemDrafts);
    const drafts = Object.entries(itemDrafts).map(([key, item]) => {
        const [file = '', tab = ''] = key.split(':');
        const root = values[file];
        const stat =
            [movementSpec, ...statRegistry].find(
                (spec) => isRecord(root) && root.Name === spec.name,
            ) ?? (file === MOVEMENT_FILE ? movementSpec : undefined);
        return { key, file, tab, stat: stat?.name, name: String(item.Name || 'New draft') };
    });
    function hashLabel(change: EditorChange) {
        const { itemKey, stat, tab, file } = change;
        const spec = [movementSpec, ...statRegistry].find((candidate) => candidate.name === stat);
        const collection =
            spec && Object.entries(spec.collections).find(([key]) => key === tab)?.[1];
        if (!collection || !itemKey) return itemKey;
        const key = identityKey(collection);
        for (const root of [values[file], originalValues[file]]) {
            const rows = isRecord(root) ? root[tab] : undefined;
            if (!Array.isArray(rows)) continue;
            const item = entityRowKeys(rows.filter(isRecord), key).get(itemKey);
            if (item) return item[key] ?? itemKey;
        }
        return itemKey;
    }
    const [confirmation, setConfirmation] = useState<{ file?: string } | null>(null);
    function discard(file?: string) {
        setConfirmation(file ? { file } : {});
    }
    const draftsToDiscard = confirmation?.file
        ? drafts.filter((draft) => draft.file === confirmation.file).length
        : drafts.length;
    return (
        <Modal title={`Changes (${changes.length})`} onClose={onClose} className="changes-dialog">
            {confirmation && (
                <ConfirmDialog
                    title="Discard changes"
                    message={
                        (confirmation.file
                            ? 'Discard all changes to ' + confirmation.file + '?'
                            : 'Discard all pending changes?') +
                        (draftsToDiscard
                            ? ' This also discards ' +
                              plural(draftsToDiscard, 'unadded draft') +
                              '.'
                            : '')
                    }
                    confirmLabel="Discard"
                    onClose={() => setConfirmation(null)}
                    onConfirm={() => {
                        dispatch(
                            confirmation.file
                                ? { type: 'discard', file: confirmation.file }
                                : { type: 'discard' },
                        );
                        setConfirmation(null);
                    }}
                />
            )}
            <div className="section-bar changes-summary">
                <p className="muted">
                    {plural(changes.length, 'change')} · {plural(dirty.length, 'file')} ·{' '}
                    {plural(drafts.length, 'unadded draft')}
                </p>
                {onStep && (
                    <span className="changes-steps">
                        <button type="button" disabled={!changes.length} onClick={() => onStep(-1)}>
                            ‹ Previous
                        </button>
                        <button type="button" disabled={!changes.length} onClick={() => onStep(1)}>
                            Next ›
                        </button>
                    </span>
                )}
                <button
                    className="danger"
                    disabled={!dirty.length && !drafts.length}
                    onClick={() => discard()}
                >
                    Discard all
                </button>
                {onSave && (
                    <span className="changes-save">
                        <button
                            type="button"
                            className="primary"
                            disabled={!dirty.length}
                            aria-describedby={dirty.length ? undefined : 'changes-save-reason'}
                            onClick={() => onSave(commitMessage(changes))}
                        >
                            Save…
                        </button>
                        {!dirty.length && (
                            <span id="changes-save-reason" className="muted">
                                Nothing to save yet.
                            </span>
                        )}
                    </span>
                )}
            </div>
            <HoldNotesList />
            {changes.length > 0 && (
                <div className="toolbar change-collapse-actions">
                    <button
                        onClick={(e) =>
                            e.currentTarget
                                .closest('dialog')
                                ?.querySelectorAll('details')
                                .forEach((d) => (d.open = false))
                        }
                    >
                        Collapse all
                    </button>
                    <button
                        onClick={(e) =>
                            e.currentTarget
                                .closest('dialog')
                                ?.querySelectorAll('details')
                                .forEach((d) => (d.open = true))
                        }
                    >
                        Expand all
                    </button>
                </div>
            )}
            {!changes.length && !drafts.length && (
                <p className="empty-state">No pending changes.</p>
            )}
            {drafts.length > 0 && (
                <Collapse storageKey="changes:drafts" title="Unadded drafts">
                    {drafts.map((draft) => (
                        <div className="section-bar" key={draft.key}>
                            <span>
                                <strong>{draft.name}</strong> · {draft.stat ?? draft.file} ·{' '}
                                {collectionLabel(draft.tab)}
                            </span>
                            <div className="toolbar">
                                <button
                                    disabled={!draft.stat}
                                    aria-label={
                                        'Go to draft ' +
                                        draft.name +
                                        ' in ' +
                                        (draft.stat ?? draft.file) +
                                        ' ' +
                                        collectionLabel(draft.tab)
                                    }
                                    onClick={() => {
                                        if (draft.stat)
                                            onGoDraft({
                                                stat: draft.stat,
                                                tab: draft.tab,
                                                itemKey: 'draft',
                                                field: '',
                                            });
                                    }}
                                >
                                    Go to
                                </button>
                                <button
                                    className="danger"
                                    aria-label={'Discard draft ' + draft.name}
                                    onClick={() => dispatch({ type: 'item-draft', key: draft.key })}
                                >
                                    Discard
                                </button>
                            </div>
                        </div>
                    ))}
                </Collapse>
            )}
            {[...new Set(changes.map((c) => c.stat))].map((stat) => (
                <Collapse
                    key={stat}
                    storageKey={`changes:${stat}`}
                    title={
                        <>
                            {stat}
                            <span className="count-badge">
                                {changes.filter((c) => c.stat === stat).length}
                            </span>
                        </>
                    }
                >
                    {[...new Set(changes.filter((c) => c.stat === stat).map((c) => c.tab))].map(
                        (tab) => (
                            <Collapse
                                key={tab}
                                storageKey={`changes:${stat}:${tab}`}
                                title={collectionLabel(tab)}
                            >
                                {(() => {
                                    const groups = groupedItems(
                                        changes.filter(
                                            (change) => change.stat === stat && change.tab === tab,
                                        ),
                                    );
                                    const source = statRoot(sources, stat);
                                    const labels = new Map<string, number>();
                                    for (const group of groups.values()) {
                                        const label = group[0]?.item;
                                        if (label) labels.set(label, (labels.get(label) ?? 0) + 1);
                                    }
                                    return [...groups].map(([key, group]) => {
                                        const first = group[0]!;
                                        const label =
                                            first.item && (labels.get(first.item) ?? 0) > 1
                                                ? first.item +
                                                  ' (hash ' +
                                                  String(hashLabel(first) ?? 'unknown') +
                                                  ')'
                                                : first.item;
                                        return label ? (
                                            <Collapse
                                                key={key}
                                                storageKey={'changes:item:' + key}
                                                title={label}
                                            >
                                                <ChangeRows
                                                    changes={group}
                                                    onGo={onGo}
                                                    itemLabel={label}
                                                    source={source}
                                                />
                                            </Collapse>
                                        ) : (
                                            <ChangeRows
                                                key={key}
                                                changes={group}
                                                onGo={onGo}
                                                source={source}
                                            />
                                        );
                                    });
                                })()}
                            </Collapse>
                        ),
                    )}
                </Collapse>
            ))}
            {dirty.map((file) => (
                <Collapse
                    key={file}
                    storageKey={`diff:${file}`}
                    title={`File diff · ${file}`}
                    initiallyOpen={false}
                >
                    <button className="danger" onClick={() => discard(file)}>
                        Discard file
                    </button>
                    <pre className="diff">
                        {lineDiff(originals[file]!, serialized[file]!).map((line, i) => (
                            <span
                                className={
                                    line.type === '+' ? 'added' : line.type === '-' ? 'removed' : ''
                                }
                                key={i}
                            >
                                {line.type} {line.text}
                                {'\n'}
                            </span>
                        ))}
                    </pre>
                </Collapse>
            ))}
        </Modal>
    );
}
