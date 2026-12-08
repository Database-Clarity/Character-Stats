import { useEffect, useState, type FormEvent } from 'react';
import { Segmented } from './Segmented';
import { GitHubDataSource } from '../data';
import { BranchExistsError, StaleHeadError } from '../github/client';
import { branchNameProblem, defaultBranchName } from '../github/refNames';
import type { FieldSpec } from '../../core';
import { conflictFieldSpec, conflictLabel, summarizeValue } from '../state/locationLabels';
import {
    alreadyOnRemote,
    editedSinceMerge,
    workingConflictValue,
    type Resolution,
} from '../state/merge';
import { useEditor } from '../state/store';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { Modal } from './Modal';
import { formatChangeValue, structuredDiff } from './structuredDiff';
import { plural } from './textFormat';

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

const baseName = (path: string) => path.split('/').pop() ?? path;

function textChange(before: string, after: string) {
    let start = 0;
    let end = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    while (
        end < before.length - start &&
        end < after.length - start &&
        before[before.length - 1 - end] === after[after.length - 1 - end]
    )
        end++;
    return {
        start,
        before: before.slice(start, before.length - end),
        after: after.slice(start, after.length - end),
    };
}

function ConflictDiff({
    label,
    base,
    value,
    spec,
}: {
    label: string;
    base: unknown;
    value: unknown;
    spec?: FieldSpec | undefined;
}) {
    const diff = structuredDiff(base, value, spec);
    if (diff && (diff.changes.length || diff.formatChange)) {
        return (
            <section aria-label={label}>
                <strong>{label}</strong>
                {diff.formatChange && <p>{diff.formatChange}</p>}
                <ul>
                    {diff.changes.slice(0, 12).map((change) => (
                        <li key={change.label}>
                            {change.label} <del>{summarizeValue(change.before)}</del>
                            {' → '}
                            <ins>{summarizeValue(change.after)}</ins>
                        </li>
                    ))}
                </ul>
                {diff.changes.length > 12 && (
                    <p>{plural(diff.changes.length - 12, 'more change')} in the full values.</p>
                )}
            </section>
        );
    }
    if (typeof base !== 'string' || typeof value !== 'string' || base === value) return null;
    const change = textChange(base, value);
    return (
        <p>
            <strong>{label}</strong> · character {change.start + 1}{' '}
            <del>{change.before ? summarizeValue(change.before) : '(empty)'}</del>
            {' → '}
            <ins>{change.after ? summarizeValue(change.after) : '(empty)'}</ins>
        </p>
    );
}

export function ConflictValues({
    base,
    working,
    remote,
    spec,
}: {
    base: unknown;
    working: unknown;
    remote: unknown;
    spec?: FieldSpec | undefined;
}) {
    return (
        <div className="structured-diff">
            <ConflictDiff label="Base to Working" base={base} value={working} spec={spec} />
            <ConflictDiff label="Base to Remote" base={base} value={remote} spec={spec} />
            <details>
                <summary>Show full Base, Working, and Remote values</summary>
                {(
                    [
                        ['Base', base],
                        ['Working', working],
                        ['Remote', remote],
                    ] as const
                ).map(([label, value]) => (
                    <div key={label}>
                        <strong>{label}</strong>
                        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                            {formatChangeValue(value, true)}
                        </pre>
                    </div>
                ))}
            </details>
        </div>
    );
}

export function SaveDialog({
    onClose,
    initialMessage = '',
}: {
    onClose(): void;
    /** Prefilled from Review (stat and entity names only, public-safe). */
    initialMessage?: string;
}) {
    const state = useEditor();
    const [message, setMessage] = useState(initialMessage);
    const [mode, setMode] = useState('direct');
    const [branch, setBranch] = useState('');
    const [branchEdited, setBranchEdited] = useState(false);
    const [takenBranches, setTakenBranches] = useState<string[]>([]);
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [branchChanged, setBranchChanged] = useState(false);
    const [reloadedHead, setReloadedHead] = useState('');
    const [choices, setChoices] = useState<Record<string, Resolution>>({});
    const [success, setSuccess] = useState('');
    const [prUrl, setPrUrl] = useState('');
    const errors = state.issues.filter((issue) => issue.severity === 'error');
    const github = state.source.readOnly ? undefined : state.source;
    const baseBranch = github?.client.repo.branch;
    const branchProblem = mode === 'pr' ? branchNameProblem(branch.trim()) : undefined;
    const unresolved = state.conflicts.length;
    const chooseValue = state.conflicts.filter(
        (conflict) => !editedSinceMerge(state.rawValues[conflict.file], conflict),
    );

    // The default name needs the existing branches to stay unique; fetch them once in PR mode.
    useEffect(() => {
        if (mode !== 'pr' || !github) return;
        let cancelled = false;
        github.client
            .listBranches()
            .then((names) => !cancelled && setTakenBranches(names))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [mode, github]);
    useEffect(() => {
        if (mode === 'pr' && !branchEdited) setBranch(defaultBranchName(new Date(), takenBranches));
    }, [mode, branchEdited, takenBranches]);

    async function save(event: FormEvent) {
        event.preventDefault();
        if (!github || busy || errors.length || unresolved || !state.dirty.length || branchProblem)
            return;
        setBusy(true);
        setError('');
        setNotice('');
        setBranchChanged(false);
        const source = github;
        let committed = false;
        try {
            const files = Object.fromEntries(
                state.dirty.map((path) => [path, state.serialized[path]!]),
            );
            let expectedHead = state.head;
            let result: Awaited<ReturnType<typeof source.client.commitFiles>> | undefined;
            for (let attempt = 0; attempt < 3; attempt++) {
                const comparison = await source.client.checkTrackedFiles(expectedHead);
                if (comparison.changed) {
                    if (await adoptOwnCommit(source, files)) return;
                    setBranchChanged(true);
                    return;
                }
                if (comparison.head !== expectedHead) {
                    expectedHead = comparison.head;
                    state.dispatch({ type: 'fast-forward', head: expectedHead });
                }
                try {
                    result = await source.client.commitFiles(
                        files,
                        message.trim(),
                        expectedHead,
                        mode === 'pr' ? branch.trim() : undefined,
                    );
                    break;
                } catch (commitError) {
                    if (commitError instanceof BranchExistsError) {
                        // A lost response may mean our earlier attempt already created this branch.
                        const sha = await existingBranchHead(source, files, commitError.branch);
                        if (!sha) throw commitError;
                        result = { sha, branch: commitError.branch };
                        break;
                    }
                    if (!(commitError instanceof StaleHeadError) || attempt === 2)
                        throw commitError;
                }
            }
            if (!result)
                throw new Error('The save could not be completed because the branch kept moving.');
            committed = true;
            const nextSource = new GitHubDataSource(source.client.forBranch(result.branch));
            state.dispatch({ type: 'saved', files, head: result.sha, source: nextSource });
            setSuccess(
                `Saved ${plural(Object.keys(files).length, 'file')} in one commit on ${result.branch}.`,
            );
            if (mode === 'pr')
                setPrUrl(await source.client.createPR(result.branch, title.trim(), body));
        } catch (saveError) {
            const detail = errorMessage(saveError);
            if (saveError instanceof StaleHeadError) setBranchChanged(true);
            setError(
                `${committed ? 'The commit succeeded, but creating the PR failed. Your changes are saved on the new branch; open a PR manually. ' : ''}${detail}`,
            );
        } finally {
            setBusy(false);
        }
    }

    /** A save that failed mid-flight may still have landed; if the remote already has our text, adopt it. */
    async function adoptOwnCommit(
        source: GitHubDataSource,
        files: Record<string, string>,
    ): Promise<boolean> {
        let loaded;
        try {
            loaded = await source.load();
        } catch {
            return false;
        }
        if (!alreadyOnRemote(state.dirty, files, loaded.files)) return false;
        state.dispatch({
            type: 'rebase',
            files: loaded.files,
            head: loaded.head,
            preserve: state.dirty,
        });
        state.dispatch({ type: 'saved', files, head: loaded.head, source });
        setSuccess(
            `Your changes are already on ${source.client.repo.branch}: an earlier save reached GitHub. Nothing more to commit.`,
        );
        return true;
    }

    /** Head of `branch` when it already holds exactly our files (an earlier PR-mode save landed). */
    async function existingBranchHead(
        source: GitHubDataSource,
        files: Record<string, string>,
        branch: string,
    ): Promise<string | undefined> {
        try {
            const loaded = await new GitHubDataSource(source.client.forBranch(branch)).load();
            return alreadyOnRemote(state.dirty, files, loaded.files) ? loaded.head : undefined;
        } catch {
            return undefined;
        }
    }

    async function reloadKeepingEdits() {
        if (!github) return;
        setBusy(true);
        setError('');
        try {
            const loaded = await github.load();
            state.dispatch({
                type: 'rebase',
                files: loaded.files,
                head: loaded.head,
                preserve: state.dirty,
            });
            setBranchChanged(false);
            setChoices({});
            setReloadedHead(loaded.head.slice(0, 7));
            setNotice('');
        } catch (reloadError) {
            setError(`Could not reload the branch: ${errorMessage(reloadError)}`);
        } finally {
            setBusy(false);
        }
    }

    function applyChoices() {
        for (const conflict of chooseValue) {
            const choice = choices[conflict.id];
            if (choice) state.dispatch({ type: 'resolve-conflict', id: conflict.id, choice });
        }
        setChoices({});
    }

    const mergeNotice =
        reloadedHead && !unresolved
            ? state.mergedFiles.length
                ? `Reloaded the branch at ${reloadedHead} and merged remote changes into ${state.mergedFiles.map(baseName).join(', ')}. Your edits were kept; review them in Changes.`
                : `Reloaded the branch at ${reloadedHead}. No remote change overlapped your files.`
            : '';

    const saveBlocked = state.source.readOnly
        ? 'Local dev data is read-only.'
        : errors.length > 0
          ? `Fix ${errors.length === 1 ? 'the validation error' : `${errors.length} validation errors`} first.`
          : unresolved > 0
            ? `Resolve ${unresolved === 1 ? 'the conflict' : `${unresolved} conflicts`} first.`
            : !state.dirty.length
              ? 'Nothing to save: no source file differs from the branch.'
              : !message.trim()
                ? 'Enter a commit message.'
                : mode === 'pr' && branchProblem
                  ? branchProblem
                  : mode === 'pr' && !title.trim()
                    ? 'Enter a pull request title.'
                    : undefined;
    return (
        <Modal title="Save changes" onClose={onClose} busy={busy}>
            {success ? (
                <>
                    <p role="status" className="success">
                        {success}
                    </p>
                    {prUrl && (
                        <p>
                            <a href={prUrl} target="_blank" rel="noreferrer">
                                Open pull request
                            </a>
                        </p>
                    )}
                    {error && (
                        <p className="error" role="alert">
                            {error}
                        </p>
                    )}
                    <button onClick={onClose}>Done</button>
                </>
            ) : (
                <form onSubmit={save}>
                    <p>
                        {plural(state.dirty.length, 'file')} will be saved as a single commit.
                        Warnings do not block saving.
                    </p>
                    <p className="help">
                        Save writes sources/ and locale/en.json to the branch, or opens a PR. On
                        master, it redeploys the site and sends English text to Crowdin. It does not
                        change the data apps download; Publish regenerates that data.
                    </p>
                    {(notice || mergeNotice) && <p role="status">{notice || mergeNotice}</p>}
                    {errors.length > 0 && (
                        <p role="alert" className="error">
                            Save blocked by {plural(errors.length, 'validation error')}. Close this
                            dialog to fix them.
                        </p>
                    )}
                    {state.source.readOnly && (
                        <p className="error">
                            Local dev data is read-only. Connect to GitHub to save.
                        </p>
                    )}
                    {unresolved > 0 && (
                        <section aria-label="Merge conflicts" className="merge-conflicts">
                            <p role="alert" className="error">
                                {plural(unresolved, 'change')} you made also changed on the branch.
                                Choose which value to keep for each; Save stays blocked until all
                                are resolved.
                            </p>
                            {state.conflicts.map((conflict) => {
                                const file = state.rawValues[conflict.file];
                                const working = workingConflictValue(file, conflict);
                                const newer = editedSinceMerge(file, conflict);
                                return (
                                    <fieldset key={conflict.id} disabled={busy}>
                                        <legend>
                                            {conflictLabel(
                                                conflict,
                                                state.sources,
                                                state.values[conflict.file],
                                            )}
                                        </legend>
                                        {newer ? (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    state.dispatch({
                                                        type: 'resolve-conflict',
                                                        id: conflict.id,
                                                        choice: 'ours',
                                                    })
                                                }
                                            >
                                                Keep newer edit
                                            </button>
                                        ) : (
                                            (
                                                [
                                                    ['ours', 'Keep mine', working],
                                                    ['theirs', 'Take theirs', conflict.theirs],
                                                ] as const
                                            ).map(([choice, label, value]) => (
                                                <label key={choice} className="conflict-choice">
                                                    <input
                                                        type="radio"
                                                        name={`conflict-${conflict.id}`}
                                                        checked={choices[conflict.id] === choice}
                                                        onChange={() =>
                                                            setChoices((current) => ({
                                                                ...current,
                                                                [conflict.id]: choice,
                                                            }))
                                                        }
                                                    />{' '}
                                                    {label}: <code>{summarizeValue(value)}</code>
                                                </label>
                                            ))
                                        )}
                                        <ConflictValues
                                            spec={conflictFieldSpec(conflict, file)}
                                            base={conflict.base}
                                            working={working}
                                            remote={conflict.theirs}
                                        />
                                    </fieldset>
                                );
                            })}
                            {!!chooseValue.length && (
                                <button
                                    type="button"
                                    disabled={
                                        busy || chooseValue.some((c) => choices[c.id] === undefined)
                                    }
                                    onClick={applyChoices}
                                >
                                    Apply choices
                                </button>
                            )}
                        </section>
                    )}
                    {branchChanged && (
                        <div role="alert" className="error">
                            <p>
                                Branch changed: reload the latest branch to merge its changes into
                                your pending edits (overlapping changes are shown for you to
                                resolve), or cancel this save.
                            </p>
                            <button type="button" onClick={reloadKeepingEdits} disabled={busy}>
                                Reload and keep pending edits
                            </button>{' '}
                            <button type="button" onClick={onClose} disabled={busy}>
                                Cancel
                            </button>
                        </div>
                    )}
                    <fieldset disabled={busy || branchChanged}>
                        <label>
                            Commit message
                            <input
                                required
                                value={message}
                                onChange={(event) => setMessage(event.target.value)}
                            />
                        </label>
                        <div className="save-method">
                            <span>Save method</span>
                            <Segmented
                                label="Save method"
                                value={mode}
                                options={[
                                    { value: 'direct', label: 'Commit to this branch' },
                                    { value: 'pr', label: 'New branch + pull request' },
                                ]}
                                fallbackSelect
                                onChange={setMode}
                            />
                        </div>
                        {mode === 'pr' && (
                            <>
                                <p className="help">
                                    Pull request into <code>{baseBranch}</code>
                                </p>
                                <label>
                                    New branch name
                                    <input
                                        required
                                        value={branch}
                                        aria-invalid={!!branchProblem}
                                        onChange={(event) => {
                                            setBranchEdited(true);
                                            setBranch(event.target.value);
                                        }}
                                    />
                                </label>
                                {branchProblem && branch.trim() && (
                                    <p className="error" role="alert">
                                        {branchProblem}
                                    </p>
                                )}
                                <label>
                                    Pull request title
                                    <input
                                        required
                                        value={title}
                                        onChange={(event) => setTitle(event.target.value)}
                                    />
                                </label>
                                <label>
                                    Pull request body
                                    <AutoResizeTextarea
                                        rows={4}
                                        value={body}
                                        onChange={(event) => setBody(event.target.value)}
                                    />
                                </label>
                            </>
                        )}
                        {error && (
                            <p className="error" role="alert">
                                {error}
                            </p>
                        )}
                        <div className="save-submit">
                            <button
                                className="primary"
                                type="submit"
                                disabled={!!saveBlocked}
                                aria-describedby={saveBlocked ? 'save-blocked-reason' : undefined}
                            >
                                {busy ? 'Saving...' : 'Save single commit'}
                            </button>
                            {/* Why Save is unavailable, as text rather than a tooltip. */}
                            <span id="save-blocked-reason" className="muted">
                                {saveBlocked}
                            </span>
                        </div>
                    </fieldset>
                </form>
            )}
        </Modal>
    );
}
