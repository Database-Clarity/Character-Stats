import { ReasonButton } from './ReasonButton';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { DataSource } from '../data';
import {
    discardRecoverySnapshots,
    readRecovery,
    recoveryKey,
    serializeRecovery,
    type RecoverySnapshot,
} from '../state/recovery';
import { useEditor, useEditorSelector } from '../state/store';
import { restoreWithCheckpoint } from '../state/useRecovery';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { plural } from './textFormat';
import logo from '../assets/clarity-logo.svg';

function detail(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function exportSnapshot(snapshot: RecoverySnapshot) {
    const url = URL.createObjectURL(
        new Blob([serializeRecovery({ version: 1, snapshots: [snapshot] })], {
            type: 'application/json',
        }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `clarity-recovery-${snapshot.timestamp}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function SnapshotList({
    snapshots,
    head,
    restore,
}: {
    snapshots: RecoverySnapshot[];
    head?: string;
    restore(snapshot: RecoverySnapshot): void;
}) {
    return (
        <>
            <p>Local recovery keeps up to 30 states per editing session for 7 days.</p>
            {!snapshots.length && <p>No recoverable snapshots are available.</p>}
            <ul>
                {[...snapshots].reverse().map((snapshot) => (
                    <li key={snapshot.id}>
                        <strong>{new Date(snapshot.timestamp).toLocaleString()}</strong>
                        {' · '}
                        {plural(snapshot.changeCount, 'change')}
                        {snapshot.head !== 'local' && ` · from ${snapshot.head.slice(0, 7)}`}
                        {head && head !== snapshot.head && (
                            <p className="warning">
                                The loaded branch head differs. The original draft base is
                                preserved; Save will reconcile branch changes before committing.
                            </p>
                        )}
                        <div className="toolbar">
                            <button onClick={() => restore(snapshot)}>Restore snapshot</button>
                            <button onClick={() => exportSnapshot(snapshot)}>Export JSON</button>
                        </div>
                    </li>
                ))}
            </ul>
        </>
    );
}

function DiscardRecovery({
    count,
    unreadable = false,
    discard,
}: {
    count: number;
    /** Stored data exists but could not be read; it must still be discardable. */
    unreadable?: boolean;
    discard(): void;
}) {
    const [confirming, setConfirming] = useState(false);
    return (
        <>
            <ReasonButton
                className="danger"
                reason={count || unreadable ? undefined : 'No recoverable snapshots are available.'}
                onClick={() => setConfirming(true)}
            >
                Discard stored recovery data
            </ReasonButton>
            {confirming && (
                <ConfirmDialog
                    title="Discard recovery data"
                    message={
                        count
                            ? `Permanently delete ${plural(count, 'stored snapshot')} for this repository? This cannot be undone.`
                            : 'Permanently delete the unreadable recovery data for this repository? This cannot be undone.'
                    }
                    confirmLabel="Discard"
                    onClose={() => setConfirming(false)}
                    onConfirm={() => {
                        setConfirming(false);
                        discard();
                    }}
                />
            )}
        </>
    );
}

export function RecoveryDialog({ onClose }: { onClose(): void }) {
    const state = useEditor();
    const { refreshSnapshots } = state.recovery;
    const [restoring, setRestoring] = useState(false);
    useEffect(refreshSnapshots, [refreshSnapshots]);
    async function restore(snapshot: RecoverySnapshot) {
        setRestoring(true);
        try {
            await restoreWithCheckpoint(snapshot, state.recovery.checkpoint, (target) => {
                state.dispatch({ type: 'restore', snapshot: target });
                state.recovery.restored(target);
                onClose();
            });
        } finally {
            setRestoring(false);
        }
    }
    return (
        <Modal title="Local recovery" onClose={onClose} busy={restoring}>
            {state.recovery.error && (
                <p role="alert" className="error">
                    {state.recovery.error}
                </p>
            )}
            {restoring && <p role="status">Saving a checkpoint…</p>}
            <fieldset disabled={restoring}>
                <p>Restoring saves a checkpoint of your current edits first.</p>
                <SnapshotList
                    snapshots={state.recovery.snapshots}
                    head={state.head}
                    restore={(snapshot) => void restore(snapshot)}
                />
                <DiscardRecovery
                    count={state.recovery.snapshots.length}
                    unreadable={state.recovery.unreadable}
                    discard={() => void state.recovery.discard()}
                />
            </fieldset>
        </Modal>
    );
}

export function RecoveryGate({ children }: { children: ReactNode }) {
    const ready = useEditorSelector((state) => state.recovery.ready);
    const offered = useEditorSelector((state) => state.recovery.offered);
    if (!ready)
        return (
            <main className="main">
                <p>Checking local recovery…</p>
            </main>
        );
    return offered ? <RecoveryPrompt /> : children;
}

function RecoveryPrompt() {
    const state = useEditor();
    const keep = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        keep.current?.focus();
    }, []);
    return (
        <main className="login recovery-gate">
            <div className="brand">
                <img src={logo} alt="Clarity" /> Clarity <span>data editor</span>
            </div>
            <h1>Recover unsaved work</h1>
            <p>
                {state.recovery.error
                    ? `Stored local work for ${state.source.label} could not be read.`
                    : `Stored local work was found for ${state.source.label}.`}
            </p>
            {state.recovery.error && (
                <p className="error" role="alert">
                    {state.recovery.error}
                </p>
            )}
            <SnapshotList
                snapshots={state.recovery.snapshots}
                head={state.head}
                restore={(snapshot) => {
                    state.dispatch({ type: 'restore', snapshot });
                    state.recovery.restored(snapshot);
                }}
            />
            <div className="toolbar recovery-actions">
                <button
                    ref={keep}
                    className="primary"
                    onClick={state.recovery.continueWithoutRecovery}
                >
                    Continue without restoring
                </button>
                <DiscardRecovery
                    count={state.recovery.snapshots.length}
                    unreadable={state.recovery.unreadable}
                    discard={() => void state.recovery.discard()}
                />
            </div>
            <p className="muted">
                {state.recovery.error
                    ? 'Continuing turns local recovery off for this session.'
                    : 'Continuing keeps these snapshots under Recovery in the repository menu until you restore or discard them, or they are 7 days old.'}
            </p>
        </main>
    );
}

function CrashRecovery({
    source,
    error,
    recover,
}: {
    source: DataSource;
    error: Error;
    recover(snapshot?: RecoverySnapshot): void;
}) {
    const [snapshots, setSnapshots] = useState<RecoverySnapshot[]>([]);
    const [storageError, setStorageError] = useState('');
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        void readRecovery(recoveryKey(source))
            .then((record) => setSnapshots(record?.snapshots ?? []))
            .catch((failure: unknown) => setStorageError(detail(failure)))
            .finally(() => setLoading(false));
    }, [source]);
    return (
        <main className="main">
            <h1>The editor encountered an error</h1>
            <p role="alert" className="error">
                {error.message}
            </p>
            <p>
                Restore an earlier snapshot, export it for safekeeping, or discard local recovery.
            </p>
            {loading ? (
                <p>Reading snapshots…</p>
            ) : (
                <SnapshotList snapshots={snapshots} restore={recover} />
            )}
            {storageError && (
                <p className="error" role="alert">
                    {storageError}
                </p>
            )}
            <button
                disabled={loading}
                className="danger"
                onClick={() => {
                    const ids = new Set(snapshots.map((snapshot) => snapshot.id));
                    void discardRecoverySnapshots(recoveryKey(source), ids, !!storageError)
                        .then(() => recover())
                        .catch((failure: unknown) => setStorageError(detail(failure)));
                }}
            >
                Discard recovery data and reload editor
            </button>
        </main>
    );
}

export class EditorCrashBoundary extends Component<
    {
        source: DataSource;
        recover(snapshot?: RecoverySnapshot): void;
        children: ReactNode;
    },
    { error: Error | null }
> {
    state = { error: null as Error | null };
    static getDerivedStateFromError(error: unknown) {
        return { error: error instanceof Error ? error : new Error(detail(error)) };
    }
    componentDidCatch(error: Error) {
        console.error('Editor crashed; local recovery is available.', error);
    }
    render() {
        return this.state.error ? (
            <CrashRecovery
                source={this.props.source}
                error={this.state.error}
                recover={this.props.recover}
            />
        ) : (
            this.props.children
        );
    }
}
