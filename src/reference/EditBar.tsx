import { useEffect, useState } from 'react';
import { defaultCommitMessage, LAYOUT_FILE, LOCALE_FILE, type SavePayload } from './draft';
import type { LiveSnapshot, ReferenceBackend, SaveResult } from './liveSync';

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
    onSelectBranch: (branch: string) => void;
    onReload: () => void;
    onSave: (options: { message: string; newBranch?: string; createPr?: boolean }) => void;
    onDiscard: () => void;
    onDone: () => void;
}

/**
 * Owner-only live-sync toolbar shown in edit mode. Syncs against live `src/reference/layout.json`
 * and `locale/en.json` and commits changes straight to GitHub (or local repo files in dev).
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
    onSelectBranch,
    onReload,
    onSave,
    onDiscard,
    onDone,
}: EditBarProps) {
    const [confirmDiscard, setConfirmDiscard] = useState(false);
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
        <section className="edit-bar" aria-label="Live default layout and string editor">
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
                                ? 'Live synced'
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
                    <span className="edit-bar-hint">
                        Click any label, hint, heading, or live string to edit defaults.
                    </span>
                </div>
                <div className="edit-bar-actions">
                    <button type="button" disabled={syncing || saving} onClick={onReload}>
                        Reload live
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
                                    Reload live
                                </button>
                            )}
                        </div>
                    )}
                    {lastSave && !hasChanges && !saveError && (
                        <div className="edit-status ok" role="status">
                            <span>
                                {backend.mode === 'github'
                                    ? `Saved ${lastSave.sha.slice(0, 7)} to ${lastSave.branch}`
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
                                      : 'Save to repo'}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
