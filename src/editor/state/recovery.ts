import { isRecord } from '../../core';
import { GitHubDataSource, LocalDevDataSource, type DataSource } from '../data';
import type { MergeConflict, PathSegment } from './merge';
import { LOCALE_FILE, MOVEMENT_FILE } from './paths';

/** A merge conflict as stored: JSON only, so absent (undefined) values are omitted. */
export interface StoredConflict {
    id: string;
    file: string;
    path: PathSegment[];
    base?: unknown;
    ours?: unknown;
    theirs?: unknown;
    columns?: string[];
}

export interface RecoverySnapshot {
    id: string;
    /** Absent in snapshots written before sessions owned their autosaves. */
    sessionId?: string;
    timestamp: number;
    head: string;
    originals: Record<string, string>;
    values: Record<string, unknown>;
    drafts: Record<string, { text: string; error: string }>;
    itemDrafts: Record<string, Record<string, unknown>>;
    changeCount: number;
    /** Unresolved merge conflicts from a rebase; absent in older snapshots and when there are none. */
    conflicts?: StoredConflict[];
    /** Dirty files whose remote version also changed in the last rebase. */
    mergedFiles?: string[];
}

/** Conflicts in storable form: keys holding undefined are left out. */
export function encodeConflicts(conflicts: readonly MergeConflict[]): StoredConflict[] {
    return conflicts.map((conflict) => {
        const stored: StoredConflict = {
            id: conflict.id,
            file: conflict.file,
            path: conflict.path,
            ...(conflict.columns ? { columns: conflict.columns } : {}),
        };
        for (const key of ['base', 'ours', 'theirs'] as const)
            if (conflict[key] !== undefined) stored[key] = conflict[key];
        return stored;
    });
}

export function decodeConflicts(stored: readonly StoredConflict[] = []): MergeConflict[] {
    return stored.map((conflict) => ({
        id: conflict.id,
        file: conflict.file,
        path: conflict.path,
        base: conflict.base,
        ours: conflict.ours,
        theirs: conflict.theirs,
        ...(conflict.columns ? { columns: conflict.columns } : {}),
    }));
}

export interface RecoveryRecord {
    version: 1;
    snapshots: RecoverySnapshot[];
}

export const MAX_SNAPSHOTS = 30;
export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function newRecoveryId(): string {
    return (
        globalThis.crypto?.randomUUID?.() ??
        `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
    );
}

// Module lifetime tracks the tab's page, including provider remounts after a crash.
export const recoverySessionId = newRecoveryId();

const DATABASE_NAME = 'character-stats-recovery';
const OBJECT_STORE_NAME = 'snapshots';

function invalidRecovery(message: string): never {
    throw new Error(`Invalid recovery data: ${message}`);
}

function requireRecord(value: unknown, description: string): Record<string, unknown> {
    if (!isRecord(value)) invalidRecovery(`${description} must be an object`);
    return value;
}

function isJsonValue(
    value: unknown,
    allowDraftNumbers: boolean,
    ancestors = new WeakSet<object>(),
): boolean {
    if (
        value === null ||
        typeof value === 'string' ||
        typeof value === 'boolean' ||
        (typeof value === 'number' && (allowDraftNumbers || Number.isFinite(value)))
    )
        return true;
    if (typeof value !== 'object' || ancestors.has(value)) return false;

    ancestors.add(value);
    let valid = true;
    if (Array.isArray(value)) {
        valid = Object.getPrototypeOf(value) === Array.prototype;
        const keys = Reflect.ownKeys(value);
        valid &&= keys.length === value.length + 1 && !keys.some((key) => typeof key === 'symbol');
        for (let index = 0; valid && index < value.length; index++) {
            if (!Object.hasOwn(value, index)) {
                valid = false;
                break;
            }
            const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
            valid =
                descriptor !== undefined &&
                descriptor.enumerable === true &&
                'value' in descriptor &&
                isJsonValue(descriptor.value, allowDraftNumbers, ancestors);
        }
    } else {
        const prototype = Object.getPrototypeOf(value);
        valid = prototype === Object.prototype || prototype === null;
        const keys = Reflect.ownKeys(value);
        valid &&=
            keys.every((key) => typeof key === 'string') &&
            keys.length === Object.keys(value).length;
        for (const key of Object.keys(value)) {
            if (!valid) break;
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            valid =
                descriptor !== undefined &&
                descriptor.enumerable === true &&
                'value' in descriptor &&
                isJsonValue(descriptor.value, allowDraftNumbers, ancestors);
        }
    }
    ancestors.delete(value);
    return valid;
}

function isTrackedFile(path: string): boolean {
    return (
        path === MOVEMENT_FILE || path === LOCALE_FILE || /^sources\/stats\/[^/]+\.json$/.test(path)
    );
}

function validateSnapshot(value: unknown, index: number): RecoverySnapshot {
    const label = `snapshots[${index}]`;
    const snapshot = requireRecord(value, label);
    if (typeof snapshot.id !== 'string' || snapshot.id.trim() === '')
        invalidRecovery(`${label}.id must be a non-empty string`);
    if (
        snapshot.sessionId !== undefined &&
        (typeof snapshot.sessionId !== 'string' || !snapshot.sessionId.trim())
    )
        invalidRecovery(`${label}.sessionId must be a non-empty string`);
    if (
        typeof snapshot.timestamp !== 'number' ||
        !Number.isSafeInteger(snapshot.timestamp) ||
        snapshot.timestamp < 0
    )
        invalidRecovery(`${label}.timestamp must be a non-negative safe integer`);
    if (typeof snapshot.head !== 'string' || snapshot.head.trim() === '')
        invalidRecovery(`${label}.head must be a non-empty string`);
    if (
        typeof snapshot.changeCount !== 'number' ||
        !Number.isInteger(snapshot.changeCount) ||
        snapshot.changeCount < 0
    )
        invalidRecovery(`${label}.changeCount must be a non-negative integer`);

    const originals = requireRecord(snapshot.originals, `${label}.originals`);
    const values = requireRecord(snapshot.values, `${label}.values`);
    const originalPaths = Object.keys(originals);
    const valuePaths = Object.keys(values);

    for (const path of originalPaths) {
        if (!isTrackedFile(path))
            invalidRecovery(`${label}.originals contains unsupported file path "${path}"`);
        const text = originals[path];
        if (typeof text !== 'string')
            invalidRecovery(`${label}.originals["${path}"] must be a string`);
        let originalValue: unknown;
        try {
            originalValue = JSON.parse(text);
        } catch (error) {
            const detail = error instanceof Error ? error.message : String(error);
            invalidRecovery(`${label}.originals["${path}"] is not valid JSON: ${detail}`);
        }
        if (!isRecord(originalValue))
            invalidRecovery(`${label}.originals["${path}"] must contain a JSON object`);
    }
    for (const path of valuePaths) {
        if (!isTrackedFile(path))
            invalidRecovery(`${label}.values contains unsupported file path "${path}"`);
        if (!isRecord(values[path]))
            invalidRecovery(`${label}.values["${path}"] must be an object`);
    }
    if (
        originalPaths.length !== valuePaths.length ||
        originalPaths.some((path) => !Object.hasOwn(values, path))
    )
        invalidRecovery(`${label}.originals and ${label}.values must contain identical file paths`);

    const drafts = requireRecord(snapshot.drafts, `${label}.drafts`);
    for (const [key, draftValue] of Object.entries(drafts)) {
        const draft = requireRecord(draftValue, `${label}.drafts["${key}"]`);
        if (typeof draft.text !== 'string')
            invalidRecovery(`${label}.drafts["${key}"].text must be a string`);
        if (typeof draft.error !== 'string')
            invalidRecovery(`${label}.drafts["${key}"].error must be a string`);
    }

    const itemDrafts = requireRecord(snapshot.itemDrafts, `${label}.itemDrafts`);
    for (const [key, draft] of Object.entries(itemDrafts)) {
        if (!isRecord(draft)) invalidRecovery(`${label}.itemDrafts["${key}"] must be an object`);
    }

    validateMerge(snapshot, label, originals);
    return value as RecoverySnapshot;
}

function isPathSegment(value: unknown): value is PathSegment {
    return (
        typeof value === 'string' ||
        (isRecord(value) && typeof value.id === 'string' && typeof value.key === 'string')
    );
}

/** Checks the optional merge state; snapshots from before it existed simply lack both fields. */
function validateMerge(
    snapshot: Record<string, unknown>,
    label: string,
    originals: Record<string, unknown>,
): void {
    const { conflicts, mergedFiles } = snapshot;
    if (mergedFiles !== undefined) {
        if (!Array.isArray(mergedFiles) || mergedFiles.some((file) => typeof file !== 'string'))
            invalidRecovery(`${label}.mergedFiles must be an array of strings`);
    }
    if (conflicts === undefined) return;
    if (!Array.isArray(conflicts)) invalidRecovery(`${label}.conflicts must be an array`);
    const ids = new Set<string>();
    conflicts.forEach((entry: unknown, index) => {
        const where = `${label}.conflicts[${index}]`;
        const conflict = requireRecord(entry, where);
        if (typeof conflict.id !== 'string' || conflict.id === '' || ids.has(conflict.id))
            invalidRecovery(`${where}.id must be a unique non-empty string`);
        ids.add(conflict.id);
        if (typeof conflict.file !== 'string' || !Object.hasOwn(originals, conflict.file))
            invalidRecovery(`${where}.file must be one of the snapshot files`);
        if (!Array.isArray(conflict.path) || !conflict.path.every(isPathSegment))
            invalidRecovery(`${where}.path must be an array of keys or entity references`);
        if (
            conflict.columns !== undefined &&
            (!Array.isArray(conflict.columns) ||
                conflict.columns.length < 2 ||
                conflict.columns[0] !== conflict.path.at(-1) ||
                !conflict.columns.every((column) => typeof column === 'string') ||
                new Set(conflict.columns).size !== conflict.columns.length ||
                ![conflict.base, conflict.ours, conflict.theirs].every(isRecord))
        )
            invalidRecovery(`${where}.columns must describe a parallel-column conflict`);
    });
}

function snapshotArray(value: unknown): unknown[] {
    const record = requireRecord(value, 'record');
    if (record.version !== 1) invalidRecovery('version must be 1');
    if (!Array.isArray(record.snapshots)) invalidRecovery('snapshots must be an array');
    return record.snapshots;
}

function assertSnapshot(value: unknown, index: number, allowDraftNumbers: boolean) {
    const snapshot = validateSnapshot(value, index);
    if (!isJsonValue(snapshot, allowDraftNumbers))
        invalidRecovery('record must contain only JSON values and cannot contain cycles');
    return snapshot;
}

// IndexedDB structured clones preserve IEEE-754 values. JSON exports use escaped tokens
// so blank numeric cells round-trip without changing ordinary user-entered strings.
const NUMBER_TOKEN = '$recovery:number:';
const draftNumbers = new Map([
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
]);

export function serializeRecovery(record: RecoveryRecord): string {
    return JSON.stringify(
        { ...record, encoding: 'draft-numbers' },
        (_, value: unknown) => {
            if (typeof value === 'number' && !Number.isFinite(value)) return NUMBER_TOKEN + value;
            if (typeof value === 'string' && value.startsWith(NUMBER_TOKEN))
                return NUMBER_TOKEN + value;
            return value;
        },
        4,
    );
}

function decodeDraftNumbers(value: unknown): unknown {
    if (typeof value === 'string' && value.startsWith(NUMBER_TOKEN)) {
        const token = value.slice(NUMBER_TOKEN.length);
        if (token.startsWith(NUMBER_TOKEN)) return token;
        if (draftNumbers.has(token)) return draftNumbers.get(token);
        invalidRecovery('unrecognized draft number token');
    }
    if (Array.isArray(value)) return value.map(decodeDraftNumbers);
    if (isRecord(value))
        return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [key, decodeDraftNumbers(child)]),
        );
    return value;
}

export function parseRecovery(value: unknown): RecoveryRecord {
    const snapshots = snapshotArray(value);
    const encoded = (value as Record<string, unknown>).encoding === 'draft-numbers';
    const raw = encoded ? undefined : snapshots.map(validateSnapshot);
    if (!isJsonValue(value, false))
        invalidRecovery('record must contain only JSON values and cannot contain cycles');
    return {
        version: 1,
        snapshots:
            raw ??
            snapshots.map((snapshot, index) =>
                validateSnapshot(decodeDraftNumbers(snapshot), index),
            ),
    };
}

function sameContent(
    a: unknown,
    b: unknown,
    seen = new WeakMap<object, WeakSet<object>>(),
): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
    const previous = seen.get(a);
    if (previous?.has(b)) return true;
    if (previous) previous.add(b);
    else seen.set(a, new WeakSet([b]));

    if (Array.isArray(a) || Array.isArray(b)) {
        return (
            Array.isArray(a) &&
            Array.isArray(b) &&
            a.length === b.length &&
            a.every((item, index) => sameContent(item, b[index], seen))
        );
    }
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    return (
        aKeys.length === bKeys.length &&
        aKeys.every(
            (key) =>
                Object.hasOwn(b, key) &&
                sameContent(
                    (a as Record<string, unknown>)[key],
                    (b as Record<string, unknown>)[key],
                    seen,
                ),
        )
    );
}

function sameStateContent(a: RecoverySnapshot, b: RecoverySnapshot): boolean {
    return (
        a.head === b.head &&
        sameContent(a.originals, b.originals) &&
        sameContent(a.values, b.values) &&
        sameContent(a.drafts, b.drafts) &&
        sameContent(a.itemDrafts, b.itemDrafts) &&
        sameContent(a.conflicts ?? [], b.conflicts ?? []) &&
        sameContent(a.mergedFiles ?? [], b.mergedFiles ?? [])
    );
}

/**
 * Adds an autosave. Snapshots in `kept` (an earlier session's work the author chose not to restore
 * yet) still expire by age but do not count toward MAX_SNAPSHOTS, so new autosaves can't evict them.
 */
export function appendSnapshot(
    record: RecoveryRecord,
    snapshot: RecoverySnapshot,
    now = Date.now(),
    kept: ReadonlySet<string> = new Set(),
): RecoveryRecord {
    const recentSnapshots = pruneSnapshots(record.snapshots, now, kept);
    if (recentSnapshots.some((candidate) => sameStateContent(candidate, snapshot))) {
        return { version: 1, snapshots: recentSnapshots };
    }
    return {
        version: 1,
        snapshots: pruneSnapshots([...recentSnapshots, snapshot], now, kept),
    };
}

/** The record left after a save: only the kept snapshots of an earlier session, if any remain. */
export function keptAfterSave(
    record: RecoveryRecord,
    kept: ReadonlySet<string>,
    now = Date.now(),
): RecoveryRecord | null {
    const snapshots = pruneSnapshots(
        record.snapshots.filter((snapshot) => kept.has(snapshot.id)),
        now,
        kept,
    );
    return snapshots.length ? { version: 1, snapshots } : null;
}

function pruneSnapshots(
    snapshots: RecoverySnapshot[],
    now: number,
    kept: ReadonlySet<string> = new Set(),
): RecoverySnapshot[] {
    const recent = snapshots.filter((candidate) => candidate.timestamp >= now - MAX_AGE_MS);
    const counts = new Map<string | undefined, number>();
    return recent
        .reverse()
        .filter((candidate) => {
            if (kept.has(candidate.id)) return true;
            const count = counts.get(candidate.sessionId) ?? 0;
            counts.set(candidate.sessionId, count + 1);
            return count < MAX_SNAPSHOTS;
        })
        .reverse();
}

export function recoveryKey(source: DataSource): string {
    if (source instanceof GitHubDataSource) {
        const { owner, name, branch } = source.client.repo;
        return `github:${JSON.stringify([owner, name, branch])}`;
    }
    if (source instanceof LocalDevDataSource) return 'local:dev';
    throw new Error('Cannot create a recovery key for an unsupported data source.');
}

function openRecoveryDatabase(): Promise<IDBDatabase> {
    const factory = globalThis.indexedDB;
    if (!factory) throw new Error('IndexedDB is unavailable; recovery storage cannot be used.');
    return new Promise((resolve, reject) => {
        const request = factory.open(DATABASE_NAME, 1);
        request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains(OBJECT_STORE_NAME))
                database.createObjectStore(OBJECT_STORE_NAME);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
            reject(request.error ?? new Error('Failed to open recovery storage.'));
    });
}

async function runStoreRequest<T>(
    mode: IDBTransactionMode,
    requestFor: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
    const database = await openRecoveryDatabase();
    return new Promise<T>((resolve, reject) => {
        let transaction: IDBTransaction;
        let result: T;
        try {
            transaction = database.transaction(OBJECT_STORE_NAME, mode);
            const request = requestFor(transaction.objectStore(OBJECT_STORE_NAME));
            request.onsuccess = () => {
                result = request.result;
            };
            request.onerror = () =>
                reject(request.error ?? new Error('Recovery storage request failed.'));
            transaction.oncomplete = () => resolve(result);
            transaction.onerror = () =>
                reject(transaction.error ?? new Error('Recovery storage transaction failed.'));
            transaction.onabort = () =>
                reject(transaction.error ?? new Error('Recovery storage transaction was aborted.'));
        } catch (error) {
            reject(error);
        }
    }).finally(() => database.close());
}

export async function readRecovery(key: string): Promise<RecoveryRecord | null> {
    const stored = await runStoreRequest<unknown>('readonly', (store) => store.get(key));
    if (stored === undefined) return null;
    const snapshots = readStoredSnapshots(stored);
    const now = Date.now();
    const pruned = pruneSnapshots(snapshots, now);
    if (snapshots.length === pruned.length) return { version: 1, snapshots };
    const current = await updateRecovery(
        key,
        (record) => pruneSnapshots(record, now),
        readStoredSnapshots,
    );
    return current.snapshots.length ? current : null;
}

export async function writeRecovery(key: string, record: RecoveryRecord): Promise<void> {
    const validRecord = {
        version: 1,
        snapshots: snapshotArray(record).map((snapshot, index) =>
            assertSnapshot(snapshot, index, true),
        ),
    };
    await runStoreRequest<IDBValidKey>('readwrite', (store) => store.put(validRecord, key));
}

export async function deleteRecovery(key: string): Promise<void> {
    await runStoreRequest<undefined>('readwrite', (store) => store.delete(key));
}

function readStoredSnapshots(value: unknown): RecoverySnapshot[] {
    return snapshotArray(value).map((snapshot, index) => assertSnapshot(snapshot, index, true));
}

/** Reading and changing a scope in the same transaction serializes writes across tabs. */
async function updateRecovery(
    key: string,
    update: (snapshots: RecoverySnapshot[]) => RecoverySnapshot[],
    read: (value: unknown) => RecoverySnapshot[] = (value) =>
        snapshotArray(value) as RecoverySnapshot[],
): Promise<RecoveryRecord> {
    const database = await openRecoveryDatabase();
    try {
        return await new Promise((resolve, reject) => {
            const transaction = database.transaction(OBJECT_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(OBJECT_STORE_NAME);
            const request = store.get(key);
            let record: RecoveryRecord;
            request.onsuccess = () => {
                try {
                    const snapshots = request.result === undefined ? [] : read(request.result);
                    const next = update(snapshots);
                    record = { version: 1, snapshots: next };
                    if (next === snapshots) return;
                    if (next.length) store.put(record, key);
                    else store.delete(key);
                } catch (error) {
                    reject(error);
                    transaction.abort();
                }
            };
            transaction.oncomplete = () => resolve(record);
            transaction.onerror = transaction.onabort = () =>
                reject(transaction.error ?? new Error('Recovery storage transaction failed.'));
        });
    } finally {
        database.close();
    }
}

export async function persistSnapshot(
    key: string,
    snapshot: RecoverySnapshot,
    sessionId: string,
    now = Date.now(),
): Promise<RecoveryRecord> {
    const next = assertSnapshot({ ...snapshot, sessionId }, 0, true);
    return updateRecovery(key, (snapshots) => {
        const latest = [...snapshots].reverse().find((entry) => entry.sessionId === sessionId);
        if (latest && latest.id !== next.id && sameStateContent(latest, next)) return snapshots;
        const ids = new Set(
            pruneSnapshots(
                [
                    ...snapshots.filter(
                        (entry) => entry.sessionId === sessionId && entry.id !== next.id,
                    ),
                    next,
                ],
                now,
            ).map((entry) => entry.id),
        );
        return [
            ...snapshots.filter(
                (entry) =>
                    entry.sessionId !== sessionId || (entry.id !== next.id && ids.has(entry.id)),
            ),
            next,
        ];
    });
}

export function retireRecoverySession(key: string, sessionId: string): Promise<RecoveryRecord> {
    return updateRecovery(key, (snapshots) =>
        snapshots.filter((snapshot) => snapshot.sessionId !== sessionId),
    );
}

/** An explicit discard removes only the snapshot IDs the author was shown. */
export function discardRecoverySnapshots(
    key: string,
    ids: ReadonlySet<string>,
    unreadable = false,
    sessionId?: string,
): Promise<RecoveryRecord> {
    return updateRecovery(
        key,
        (snapshots) =>
            snapshots.filter(
                (snapshot) =>
                    !ids.has(snapshot.id) &&
                    (sessionId === undefined || snapshot.sessionId !== sessionId),
            ),
        (value) => {
            try {
                return unreadable
                    ? readStoredSnapshots(value)
                    : (snapshotArray(value) as RecoverySnapshot[]);
            } catch (error) {
                if (!unreadable) throw error;
                return [];
            }
        },
    );
}
