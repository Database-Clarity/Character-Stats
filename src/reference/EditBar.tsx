import { useEffect, useState } from 'react';
import {
    defaultCommitMessage,
    LAYOUT_FILE,
    LOCALE_FILE,
    moveLegendEntry,
    reconcileOrder,
    setLegendEntryOverride,
    setLegendMetaOverride,
    setPhraseOverride,
    type ReferenceDraft,
    type SavePayload,
} from './draft';
import type { Edit } from './EditPanel';
import type { LiveSnapshot, ReferenceBackend, SaveResult } from './liveSync';
import {
    getPhrase,
    LEGEND_DEFAULT_ENTRIES,
    LEGEND_DEFAULT_TITLE,
    PHRASE_CATALOG,
    PHRASE_GROUPS,
} from './phrases';
import { SortableList } from './SortableList';

interface EditBarProps {
    backend: ReferenceBackend;
    snapshot: LiveSnapshot | null;
    syncing: boolean;
    syncError: string | null;
    saving: boolean;
    saveError: string | null;
    staleHead: boolean;
    lastSave: SaveResult | null;
    payload: SavePayload | null;
    draft: ReferenceDraft;
    edit: Edit;
    onSelectBranch: (branch: string) => void;
    onReload: () => void;
    onSave: (options: { message: string; newBranch?: string; createPr?: boolean }) => void;
    onDiscard: () => void;
    onDone: () => void;
}

/** What the tooltips share: the legend and the short words they are built from. */
function SharedWording({ draft, edit }: { draft: ReferenceDraft; edit: Edit }) {
    const { legend, phrases } = draft;
    const order = reconcileOrder(
        LEGEND_DEFAULT_ENTRIES.map(({ id }) => id),
        legend?.order,
    );
    const textOf = (id: string) =>
        legend?.entries?.[id]?.text ??
        LEGEND_DEFAULT_ENTRIES.find((entry) => entry.id === id)!.defaultText;
    return (
        <div className="wording">
            <section aria-label="Legend">
                <h3 className="label">Legend</h3>
                <input
                    type="text"
                    aria-label="Title of the legend"
                    value={legend?.title ?? LEGEND_DEFAULT_TITLE}
                    onChange={(event) =>
                        edit((current) =>
                            setLegendMetaOverride(current, { title: event.target.value }),
                        )
                    }
                />
                <SortableList
                    label="Legend entries"
                    items={order.map((id) => ({ id, name: textOf(id) }))}
                    onMove={(id, to) => edit((current) => moveLegendEntry(current, id, to))}
                >
                    {(id, handle) => (
                        <div className="line-item">
                            <div className="line-item-bar">
                                {handle}
                                <input
                                    type="checkbox"
                                    aria-label={'Show ' + textOf(id)}
                                    checked={!legend?.entries?.[id]?.hidden}
                                    onChange={(event) =>
                                        edit((current) =>
                                            setLegendEntryOverride(current, id, {
                                                hidden: !event.target.checked,
                                            }),
                                        )
                                    }
                                />
                                <input
                                    type="text"
                                    aria-label="Text"
                                    value={textOf(id)}
                                    onChange={(event) =>
                                        edit((current) =>
                                            setLegendEntryOverride(current, id, {
                                                text: event.target.value,
                                            }),
                                        )
                                    }
                                />
                            </div>
                        </div>
                    )}
                </SortableList>
            </section>
            {PHRASE_GROUPS.map((group) => (
                <section key={group} aria-label={group}>
                    <h3 className="label">{group}</h3>
                    {PHRASE_CATALOG.filter((entry) => entry.group === group).map(
                        ({ key, label, tokens }) => (
                            <div className="edit-field" key={key}>
                                <label htmlFor={'phrase-' + key}>
                                    {label}
                                    {tokens && <code>{tokens.join(' ')}</code>}
                                </label>
                                <input
                                    id={'phrase-' + key}
                                    type="text"
                                    value={getPhrase(key, phrases)}
                                    onChange={(event) =>
                                        edit((current) =>
                                            setPhraseOverride(current, key, event.target.value),
                                        )
                                    }
                                />
                            </div>
                        ),
                    )}
                </section>
            ))}
        </div>
    );
}

/**
 * Edit mode's toolbar: where the texts come from, the wording every tooltip shares, and saving to
 * GitHub (or to the local files in development).
 */
export function EditBar({
    backend,
    snapshot,
    syncing,
    syncError,
    saving,
    saveError,
    staleHead,
    lastSave,
    payload,
    draft,
    edit,
    onSelectBranch,
    onReload,
    onSave,
    onDiscard,
    onDone,
}: EditBarProps) {
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [wordingOpen, setWordingOpen] = useState(false);
    const [customMessage, setCustomMessage] = useState('');
    const [useNewBranch, setUseNewBranch] = useState(false);
    const [newBranchName, setNewBranchName] = useState('');
    const [createPr, setCreatePr] = useState(true);

    const layoutChanged = Boolean(payload?.layoutChanged);
    const localeChanges = payload?.localeChanges ?? 0;
    const hasChanges = layoutChanged || localeChanges > 0;
    const validationErrors = payload?.validationErrors ?? [];
    const suggestedMessage = defaultCommitMessage(layoutChanged, localeChanges);

    useEffect(() => {
        if (!hasChanges) {
            setCustomMessage('');
            setConfirmDiscard(false);
        }
    }, [hasChanges]);

    const changedFiles: string[] = [];
    if (layoutChanged) changedFiles.push(LAYOUT_FILE);
    if (localeChanges > 0) {
        changedFiles.push(
            `${LOCALE_FILE} (${localeChanges} ${localeChanges === 1 ? 'string' : 'strings'})`,
        );
    }

    const canSave =
        Boolean(snapshot) &&
        hasChanges &&
        !syncing &&
        !saving &&
        validationErrors.length === 0 &&
        (!useNewBranch || newBranchName.trim().length > 0);

    const handleSaveSubmit = () => {
        if (!canSave) return;
        const message = customMessage.trim() || suggestedMessage;
        onSave({
            message,
            ...(useNewBranch && newBranchName.trim()
                ? { newBranch: newBranchName.trim(), createPr }
                : {}),
        });
    };

    return (
        <section className="edit-bar" aria-label="Save and shared words" data-open={wordingOpen}>
            <div className="edit-bar-row">
                <div className="edit-bar-info">
                    <span
                        className="sync-pill"
                        data-state={
                            syncError ? 'error' : syncing ? 'syncing' : snapshot ? 'live' : 'idle'
                        }
                    >
                        {syncError
                            ? 'Sync failed'
                            : syncing
                              ? 'Syncing…'
                              : snapshot
                                ? backend.mode === 'preview'
                                    ? 'Not saved'
                                    : 'Live synced'
                                : 'Connecting…'}
                    </span>
                    {snapshot && (
                        <span className="edit-bar-target">
                            <strong>{snapshot.targetLabel}</strong>
                            {backend.mode === 'github' && snapshot.branches ? (
                                <select
                                    className="edit-branch-select"
                                    aria-label="Target branch"
                                    disabled={syncing || saving}
                                    value={snapshot.branch}
                                    onChange={(event) => onSelectBranch(event.target.value)}
                                >
                                    {snapshot.branches.map((branch) => (
                                        <option key={branch} value={branch}>
                                            {branch}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <small>{snapshot.branch}</small>
                            )}
                        </span>
                    )}
                    {backend.user && <small className="edit-user">@{backend.user.login}</small>}
                </div>
                <div className="edit-bar-actions">
                    <button
                        type="button"
                        aria-expanded={wordingOpen}
                        aria-pressed={wordingOpen}
                        disabled={!snapshot}
                        onClick={() => setWordingOpen(!wordingOpen)}
                    >
                        Legend and shared words
                    </button>
                    <button type="button" disabled={syncing || saving} onClick={onReload}>
                        Reload
                    </button>
                    {confirmDiscard ? (
                        <span className="edit-confirm" role="group" aria-label="Confirm discard">
                            <button
                                type="button"
                                className="danger"
                                onClick={() => {
                                    onDiscard();
                                    setConfirmDiscard(false);
                                }}
                            >
                                Confirm discard
                            </button>
                            <button type="button" onClick={() => setConfirmDiscard(false)}>
                                Cancel
                            </button>
                        </span>
                    ) : (
                        <button
                            type="button"
                            disabled={!hasChanges || saving}
                            onClick={() => setConfirmDiscard(true)}
                        >
                            Discard
                        </button>
                    )}
                    <button type="button" className="edit-done" onClick={onDone}>
                        Done
                    </button>
                </div>
            </div>

            {wordingOpen && <SharedWording draft={draft} edit={edit} />}

            {(hasChanges || syncError || saveError || lastSave) && (
                <div className="edit-save-row">
                    {syncError && (
                        <div className="edit-status error" role="alert">
                            <span>{syncError}</span>
                            <button type="button" onClick={onReload}>
                                Retry sync
                            </button>
                        </div>
                    )}
                    {saveError && (
                        <div className="edit-status error" role="alert">
                            <span>{saveError}</span>
                            {staleHead && (
                                <button type="button" onClick={onReload}>
                                    Reload
                                </button>
                            )}
                        </div>
                    )}
                    {lastSave && !hasChanges && !saveError && (
                        <div className="edit-status ok" role="status">
                            <span>
                                {backend.mode === 'github'
                                    ? `Saved ${lastSave.sha.slice(0, 7)} to ${lastSave.branch}`
                                    : backend.mode === 'preview'
                                      ? 'Kept in this tab. The preview never changes the repository.'
                                      : 'Saved directly to local repository files'}
                            </span>
                            {lastSave.commitUrl && (
                                <a href={lastSave.commitUrl} target="_blank" rel="noreferrer">
                                    View commit
                                </a>
                            )}
                            {lastSave.prUrl && (
                                <a href={lastSave.prUrl} target="_blank" rel="noreferrer">
                                    View PR
                                </a>
                            )}
                        </div>
                    )}
                    {validationErrors.length > 0 && (
                        <div className="edit-status error" role="alert">
                            <span>
                                Fix placeholder errors before saving:{' '}
                                {validationErrors
                                    .map((issue) => `${issue.path}: ${issue.message}`)
                                    .join(' · ')}
                            </span>
                        </div>
                    )}
                    {hasChanges && (
                        <div className="edit-commit-bar">
                            <span className="edit-files">
                                Pending: <code>{changedFiles.join(', ')}</code>
                            </span>
                            {backend.mode === 'github' && (
                                <>
                                    <input
                                        type="text"
                                        className="edit-commit-input"
                                        aria-label="Commit message"
                                        placeholder={suggestedMessage}
                                        value={customMessage}
                                        disabled={saving}
                                        onChange={(event) => setCustomMessage(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter') handleSaveSubmit();
                                        }}
                                    />
                                    <label className="edit-branch-toggle">
                                        <input
                                            type="checkbox"
                                            checked={useNewBranch}
                                            disabled={saving}
                                            onChange={(event) =>
                                                setUseNewBranch(event.target.checked)
                                            }
                                        />
                                        New branch
                                    </label>
                                    {useNewBranch && (
                                        <>
                                            <input
                                                type="text"
                                                className="edit-branch-input"
                                                aria-label="New branch name"
                                                placeholder="feat/reference-copy"
                                                value={newBranchName}
                                                disabled={saving}
                                                onChange={(event) =>
                                                    setNewBranchName(event.target.value)
                                                }
                                            />
                                            <label className="edit-branch-toggle">
                                                <input
                                                    type="checkbox"
                                                    checked={createPr}
                                                    disabled={saving}
                                                    onChange={(event) =>
                                                        setCreatePr(event.target.checked)
                                                    }
                                                />
                                                Open PR
                                            </label>
                                        </>
                                    )}
                                </>
                            )}
                            <button
                                type="button"
                                className="edit-save-btn"
                                disabled={!canSave}
                                onClick={handleSaveSubmit}
                            >
                                {saving
                                    ? 'Saving…'
                                    : backend.mode === 'github'
                                      ? useNewBranch
                                          ? 'Save to branch'
                                          : `Save to ${snapshot?.branch ?? 'master'}`
                                      : backend.mode === 'preview'
                                        ? 'Try saving'
                                        : 'Save to repo'}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
