import { useCallback, useEffect, useRef, useState } from 'react';
import type { EditorState } from './store';
import {
    discardRecoverySnapshots,
    encodeConflicts,
    newRecoveryId,
    persistSnapshot,
    readRecovery,
    recoveryKey,
    recoverySessionId,
    retireRecoverySession,
    type RecoveryRecord,
    type RecoverySnapshot,
} from './recovery';

function message(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

const EMPTY_RECORD: RecoveryRecord = { version: 1, snapshots: [] };
const HISTORY_DELAY = 750;

export function createRecoveryWriteQueue() {
    let tail = Promise.resolve();
    let pending: { operation?: () => Promise<void> } | undefined;

    function enqueue<T>(operation: () => Promise<T>): Promise<T> {
        const result = tail.then(operation);
        tail = result.then(
            () => undefined,
            () => undefined,
        );
        return result;
    }

    return {
        enqueue,
        scheduleLatest(operation: () => Promise<void>) {
            if (pending) {
                pending.operation = operation;
                return;
            }
            const slot: { operation?: () => Promise<void> } = { operation };
            pending = slot;
            void enqueue(async () => {
                if (pending === slot) pending = undefined;
                await slot.operation?.();
            });
        },
        clearPending() {
            if (pending) delete pending.operation;
            pending = undefined;
        },
    };
}

function snapshotFor(
    state: EditorState,
    changeCount: number,
    id: string,
    timestamp: number,
): RecoverySnapshot {
    return {
        id,
        timestamp,
        sessionId: recoverySessionId,
        head: state.head,
        originals: state.originals,
        values: state.values,
        drafts: state.drafts,
        itemDrafts: state.itemDrafts,
        changeCount:
            changeCount +
            Object.keys(state.itemDrafts).length +
            Object.values(state.drafts).filter((draft) => draft.error).length,
        ...(state.conflicts.length ? { conflicts: encodeConflicts(state.conflicts) } : {}),
        ...(state.mergedFiles.length ? { mergedFiles: state.mergedFiles } : {}),
    };
}

export async function restoreWithCheckpoint(
    snapshot: RecoverySnapshot,
    checkpoint: () => Promise<boolean>,
    restore: (snapshot: RecoverySnapshot) => void,
): Promise<void> {
    if (await checkpoint()) restore(snapshot);
}

export function useRecovery(
    state: EditorState,
    changeCount: number,
    dirty: boolean,
    initialSnapshot?: RecoverySnapshot,
) {
    const key = recoveryKey(state.source);
    const [record, setRecord] = useState(EMPTY_RECORD);
    const [ready, setReady] = useState(false);
    const [offered, setOffered] = useState(false);
    const [error, setError] = useState('');
    const [unreadable, setUnreadable] = useState(false);
    const [notice, setNotice] = useState('');
    const dismissNotice = useCallback(() => setNotice(''), []);
    const [queue] = useState(createRecoveryWriteQueue);
    const revisions = useRef({ key, save: state.saveRevision, discard: state.discardRevision });
    const blocked = useRef(true);
    const burst = useRef<{ id: string; timestamp: number } | undefined>(undefined);
    const hasWork =
        dirty ||
        !!Object.keys(state.drafts).length ||
        !!Object.keys(state.itemDrafts).length ||
        !!state.conflicts.length;

    const report = useCallback(
        async (operation: () => Promise<RecoveryRecord>): Promise<boolean> => {
            try {
                const next = await operation();
                if (revisions.current.key === key) {
                    setRecord(next);
                    setError('');
                    setUnreadable(false);
                }
                return true;
            } catch (failure) {
                if (revisions.current.key === key)
                    setError(`Local recovery storage failed: ${message(failure)}`);
                return false;
            }
        },
        [key],
    );

    const refreshSnapshots = useCallback(() => {
        void queue.enqueue(async () => {
            try {
                const next = await readRecovery(key);
                if (revisions.current.key === key) setRecord(next ?? EMPTY_RECORD);
            } catch (failure) {
                if (revisions.current.key !== key) return;
                setError(`Cannot read stored recovery data: ${message(failure)}`);
                setUnreadable(true);
            }
        });
    }, [key, queue]);

    useEffect(() => {
        if (revisions.current.save !== state.saveRevision) return;
        let cancelled = false;
        blocked.current = true;
        setReady(false);
        void queue
            .enqueue(() => readRecovery(key))
            .then((stored) => {
                if (cancelled) return;
                const next = stored ?? EMPTY_RECORD;
                setRecord(next);
                blocked.current = !initialSnapshot && next.snapshots.length > 0;
                setOffered(blocked.current);
                setError('');
                setUnreadable(false);
                setReady(true);
            })
            .catch((failure: unknown) => {
                if (cancelled) return;
                setError(`Cannot read stored recovery data: ${message(failure)}`);
                setUnreadable(true);
                setOffered(true);
                setReady(true);
            });
        return () => {
            cancelled = true;
        };
    }, [key]);

    useEffect(() => {
        const previous = revisions.current;
        const saved = previous.save !== state.saveRevision;
        const discarded = previous.discard !== state.discardRevision;
        if (!saved && !discarded) return;
        revisions.current = { key, save: state.saveRevision, discard: state.discardRevision };
        queue.clearPending();
        burst.current = undefined;
        void queue.enqueue(() =>
            report(async () => {
                if (previous.key !== key)
                    await retireRecoverySession(previous.key, recoverySessionId);
                return retireRecoverySession(key, recoverySessionId);
            }),
        );
    }, [state.saveRevision, state.discardRevision, key]);

    useEffect(() => {
        if (!ready || offered || blocked.current) return;
        if (!hasWork) {
            burst.current = undefined;
            return;
        }
        const now = Date.now();
        const id =
            burst.current && now - burst.current.timestamp < HISTORY_DELAY
                ? burst.current.id
                : newRecoveryId();
        burst.current = { id, timestamp: now };
        const snapshot = snapshotFor(state, changeCount, id, now);
        queue.scheduleLatest(async () => {
            await report(() => persistSnapshot(key, snapshot, recoverySessionId));
        });
    }, [
        state.values,
        state.drafts,
        state.itemDrafts,
        state.head,
        state.originals,
        state.conflicts,
        state.mergedFiles,
        ready,
        offered,
        key,
        hasWork,
        changeCount,
    ]);

    async function discard() {
        queue.clearPending();
        burst.current = undefined;
        const ids = new Set(record.snapshots.map((snapshot) => snapshot.id));
        const success = await queue.enqueue(() =>
            report(() => discardRecoverySnapshots(key, ids, unreadable, recoverySessionId)),
        );
        if (success) {
            setOffered(false);
            blocked.current = false;
        }
    }

    function checkpoint() {
        if (!hasWork) return Promise.resolve(true);
        queue.clearPending();
        burst.current = undefined;
        const snapshot = snapshotFor(state, changeCount, newRecoveryId(), Date.now());
        return queue.enqueue(() => report(() => persistSnapshot(key, snapshot, recoverySessionId)));
    }

    function restored(snapshot: RecoverySnapshot) {
        burst.current = undefined;
        setOffered(false);
        blocked.current = false;
        setNotice(
            snapshot.head !== state.head
                ? `Restored draft base ${snapshot.head.slice(0, 7)}. The loaded branch is ${state.head.slice(0, 7)}. Save will check for changes on the branch.`
                : 'Recovered local work. Review your changes before saving.',
        );
    }

    function continueWithoutRecovery() {
        blocked.current = unreadable;
        setOffered(false);
        setNotice(
            unreadable
                ? 'Local recovery is disabled for this session. Export your work before leaving.'
                : 'Stored recovery snapshots were kept.',
        );
    }

    return {
        ready,
        offered,
        snapshots: record.snapshots,
        error,
        unreadable,
        notice,
        dismissNotice,
        discard,
        refreshSnapshots,
        checkpoint,
        restored,
        continueWithoutRecovery,
    };
}
