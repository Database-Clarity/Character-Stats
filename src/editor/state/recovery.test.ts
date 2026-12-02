import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubClient } from '../github/client';
import { GitHubDataSource, LocalDevDataSource } from '../data';
import {
    appendSnapshot,
    decodeConflicts,
    encodeConflicts,
    MAX_AGE_MS,
    MAX_SNAPSHOTS,
    parseRecovery,
    readRecovery,
    persistSnapshot,
    retireRecoverySession,
    discardRecoverySnapshots,
    serializeRecovery,
    recoveryKey,
    deleteRecovery,
    keptAfterSave,
    writeRecovery,
    type RecoverySnapshot,
} from './recovery';
import { createRecoveryWriteQueue, restoreWithCheckpoint } from './useRecovery';

function snapshot(id = 'snapshot-1', timestamp = 1): RecoverySnapshot {
    return {
        id,
        timestamp,
        head: 'head-1',
        originals: {
            'sources/movement.json': '{"Rules":{"WalkSpeed":5}}',
            'locale/en.json': '{"Movement":{"WalkSpeed":"Walk speed"}}',
        },
        values: {
            'sources/movement.json': { Rules: { WalkSpeed: 5 } },
            'locale/en.json': { Movement: { WalkSpeed: 'Walk speed' } },
        },
        drafts: { 'movement:WalkSpeed': { text: '6', error: '' } },
        itemDrafts: { 'sources/movement.json:Classes': { 'class-1': { text: 'Scout' } } },
        changeCount: 1,
    };
}

function createIndexedDBMock() {
    const values = new Map<string, unknown>();
    let hasObjectStore = false;
    let database: IDBDatabase;

    const clone = <T>(value: T): T => structuredClone(value);
    let tail = Promise.resolve();
    let failNextPut = false;
    const transaction = (): IDBTransaction => {
        const previous = tail;
        let resolve!: () => void;
        tail = new Promise<void>((complete) => {
            resolve = complete;
        });
        let pending = 0;
        let finished = false;
        const value = {
            error: null as DOMException | null,
            oncomplete: null as ((event: Event) => void) | null,
            onerror: null as ((event: Event) => void) | null,
            onabort: null as ((event: Event) => void) | null,
            objectStore: () => ({
                get: (key: IDBValidKey) => request(() => clone(values.get(String(key)))),
                put: (entry: unknown, key: IDBValidKey) =>
                    request(() => {
                        if (failNextPut) {
                            failNextPut = false;
                            throw new DOMException('Storage full', 'QuotaExceededError');
                        }
                        values.set(String(key), clone(entry));
                        return key;
                    }),
                delete: (key: IDBValidKey) => request(() => values.delete(String(key))),
            }),
            abort: () => finish('abort'),
        };
        function finish(event: 'complete' | 'error' | 'abort') {
            if (finished) return;
            finished = true;
            value[`on${event}`]?.(new Event(event));
            resolve();
        }
        function request<T>(run: () => T): IDBRequest<T> {
            const result = {
                result: undefined as T,
                error: null as DOMException | null,
                onsuccess: null as ((event: Event) => void) | null,
                onerror: null as ((event: Event) => void) | null,
            };
            pending++;
            void previous.then(() => {
                if (finished) return;
                try {
                    result.result = run();
                    result.onsuccess?.(new Event('success'));
                    if (--pending === 0) finish('complete');
                } catch (error) {
                    result.error = value.error = error as DOMException;
                    result.onerror?.(new Event('error'));
                    finish('error');
                }
            });
            return result as unknown as IDBRequest<T>;
        }
        return value as unknown as IDBTransaction;
    };

    database = {
        objectStoreNames: {
            contains: (name: string) => name === 'snapshots' && hasObjectStore,
        },
        createObjectStore: () => {
            hasObjectStore = true;
            return {} as IDBObjectStore;
        },
        transaction: () => transaction(),
        close: () => undefined,
    } as unknown as IDBDatabase;

    const factory = {
        open: () => {
            const result = {
                result: database,
                error: null as DOMException | null,
                onupgradeneeded: null as ((event: IDBVersionChangeEvent) => void) | null,
                onsuccess: null as ((event: Event) => void) | null,
                onerror: null as ((event: Event) => void) | null,
            };
            queueMicrotask(() => {
                if (!hasObjectStore)
                    result.onupgradeneeded?.(new Event('upgradeneeded') as IDBVersionChangeEvent);
                result.onsuccess?.(new Event('success'));
            });
            return result as unknown as IDBOpenDBRequest;
        },
    } as unknown as IDBFactory;

    return {
        factory,
        failPut() {
            failNextPut = true;
        },
        set(key: string, value: unknown) {
            values.set(key, value);
        },
        get(key: string) {
            return clone(values.get(key));
        },
        has(key: string) {
            return values.has(key);
        },
    };
}

afterEach(() => vi.unstubAllGlobals());

describe('recovery snapshots with merge conflicts', () => {
    const conflict = {
        id: 'sources/movement.json#/Rules/WalkSpeed',
        file: 'sources/movement.json',
        path: ['Rules', { id: '7', key: 'Hash' }],
        base: 4,
        ours: 5,
        theirs: undefined,
    };
    const withMerge = (): RecoverySnapshot => ({
        ...snapshot(),
        conflicts: encodeConflicts([conflict]),
        mergedFiles: ['sources/movement.json'],
    });

    it('accepts snapshots written before conflicts were stored', () => {
        const record = { version: 1, snapshots: [snapshot()] };
        expect(parseRecovery(record)).toEqual(record);
        expect(decodeConflicts(snapshot().conflicts)).toEqual([]);
    });
    it('round-trips conflicts through JSON, with absent values staying absent', () => {
        const stored = JSON.parse(JSON.stringify({ version: 1, snapshots: [withMerge()] }));
        const parsed = parseRecovery(stored);
        expect(parsed.snapshots[0]!.mergedFiles).toEqual(['sources/movement.json']);
        const [restored] = decodeConflicts(parsed.snapshots[0]!.conflicts);
        expect(restored).toEqual(conflict);
        expect(restored!.theirs).toBeUndefined();
        expect(encodeConflicts([conflict])[0]).not.toHaveProperty('theirs');
    });
    it('rejects malformed conflicts and merged files', () => {
        const parse = (extra: object) =>
            parseRecovery({ version: 1, snapshots: [{ ...withMerge(), ...extra }] });
        const stored = withMerge().conflicts![0]!;
        expect(() => parse({ conflicts: {} })).toThrow('conflicts must be an array');
        expect(() => parse({ conflicts: [{ ...stored, file: 'sources/other.json' }] })).toThrow(
            'file must be one of the snapshot files',
        );
        expect(() => parse({ conflicts: [{ ...stored, path: [1] }] })).toThrow('path must be');
        expect(() => parse({ conflicts: [stored, stored] })).toThrow('unique');
        expect(() => parse({ conflicts: [{ ...stored, base: () => 1 }] })).toThrow('JSON values');
        expect(() => parse({ mergedFiles: [1] })).toThrow('mergedFiles must be an array');
    });
    it('keeps a snapshot that differs only in its conflicts', () => {
        const plain = snapshot('a', 1);
        const conflicted = { ...withMerge(), id: 'b', timestamp: 2 };
        const record = appendSnapshot({ version: 1, snapshots: [plain] }, conflicted, 3);
        expect(record.snapshots.map((candidate) => candidate.id)).toEqual(['a', 'b']);
        expect(appendSnapshot(record, { ...conflicted, id: 'c' }, 3).snapshots).toHaveLength(2);
    });
});

describe('recovery snapshots', () => {
    it('parses valid records and rejects incompatible or malformed data', () => {
        const record = { version: 1, snapshots: [snapshot()] };
        expect(parseRecovery(record)).toEqual(record);
        expect(() => parseRecovery({ version: 2, snapshots: [] })).toThrow(
            'Invalid recovery data: version must be 1',
        );
        expect(() =>
            parseRecovery({
                version: 1,
                snapshots: [{ ...snapshot(), timestamp: Number.NaN }],
            }),
        ).toThrow('timestamp must be a non-negative safe integer');
        expect(() =>
            parseRecovery({
                version: 1,
                snapshots: [{ ...snapshot(), head: '' }],
            }),
        ).toThrow('head must be a non-empty string');
        expect(() =>
            parseRecovery({
                version: 1,
                snapshots: [{ ...snapshot(), originals: { 'sources/movement.json': '{' } }],
            }),
        ).toThrow('is not valid JSON');
        expect(() =>
            parseRecovery({
                version: 1,
                snapshots: [
                    {
                        ...snapshot(),
                        values: { ...snapshot().values, 'sources/other.json': {} },
                    },
                ],
            }),
        ).toThrow('unsupported file path');
        expect(() =>
            parseRecovery({
                version: 1,
                snapshots: [{ ...snapshot(), values: { 'sources/movement.json': {} } }],
            }),
        ).toThrow('must contain identical file paths');
    });

    it('rejects values that are not JSON-compatible or contain cycles', () => {
        const withDate = snapshot();
        withDate.values['sources/movement.json'] = { when: new Date() };
        expect(() => parseRecovery({ version: 1, snapshots: [withDate] })).toThrow(
            'only JSON values',
        );

        const withUndefined = snapshot();
        withUndefined.values['sources/movement.json'] = { missing: undefined };
        expect(() => parseRecovery({ version: 1, snapshots: [withUndefined] })).toThrow(
            'only JSON values',
        );

        const cycle: Record<string, unknown> = {};
        cycle.self = cycle;
        const withCycle = snapshot();
        withCycle.values['sources/movement.json'] = cycle;
        expect(() => parseRecovery({ version: 1, snapshots: [withCycle] })).toThrow(
            'cannot contain cycles',
        );
    });

    it('deduplicates state while ignoring identity, timestamp, and change count', () => {
        const original = snapshot('first', 100);
        const duplicate = { ...snapshot('second', 200), changeCount: 9 };
        const result = appendSnapshot({ version: 1, snapshots: [original] }, duplicate, 200);
        expect(result.snapshots).toEqual([original]);
    });

    it('removes aged snapshots and keeps only the newest configured count', () => {
        const now = MAX_AGE_MS + 1000;
        const aged = snapshot('aged', 1);
        const fresh = Array.from({ length: MAX_SNAPSHOTS + 2 }, (_, index) => ({
            ...snapshot(`fresh-${index}`, now - MAX_AGE_MS + index + 1),
            head: `head-${index}`,
        }));
        const result = appendSnapshot(
            { version: 1, snapshots: [aged, ...fresh.slice(0, -1)] },
            fresh[fresh.length - 1]!,
            now,
        );
        expect(result.snapshots).toHaveLength(MAX_SNAPSHOTS);
        expect(result.snapshots[0]!.id).toBe('fresh-2');
        expect(result.snapshots.at(-1)!.id).toBe(`fresh-${MAX_SNAPSHOTS + 1}`);
    });

    it('never evicts kept snapshots for new autosaves, but still expires them by age', () => {
        const now = MAX_AGE_MS + 1000;
        const old = snapshot('old', now - 10);
        const kept = new Set(['old']);
        let record = { version: 1 as const, snapshots: [old] };
        for (let index = 0; index < MAX_SNAPSHOTS + 5; index++) {
            record = appendSnapshot(
                record,
                { ...snapshot(`new-${index}`, now + index), head: `head-${index}` },
                now + index,
                kept,
            );
        }
        expect(record.snapshots[0]!.id).toBe('old');
        expect(record.snapshots).toHaveLength(MAX_SNAPSHOTS + 1);
        expect(
            appendSnapshot(record, snapshot('later', 0), now + MAX_AGE_MS, kept).snapshots,
        ).not.toContainEqual(old);
    });

    it('keeps only continued-past snapshots after a save', () => {
        const record = {
            version: 1 as const,
            snapshots: [snapshot('old', 100), { ...snapshot('new', 200), head: 'head-2' }],
        };
        expect(keptAfterSave(record, new Set(['old']), 300)).toEqual({
            version: 1,
            snapshots: [record.snapshots[0]],
        });
        expect(keptAfterSave(record, new Set(), 300)).toBeNull();
    });

    it('scopes keys by repository, branch, and local development source without credentials', () => {
        const getToken = async () => 'sensitive-token';
        const tokens = { getToken, refreshToken: getToken };
        const source = (owner: string, name: string, branch: string) =>
            new GitHubDataSource(new GitHubClient(tokens, { owner, name, branch }));
        const key = recoveryKey(source('owner', 'repo', 'main'));
        expect(key).toBe(recoveryKey(source('owner', 'repo', 'main')));
        expect(key).not.toBe(recoveryKey(source('owner', 'repo', 'feature')));
        expect(key).not.toBe(recoveryKey(source('other', 'repo', 'main')));
        expect(key).not.toContain('sensitive-token');
        expect(recoveryKey(new LocalDevDataSource())).toBe('local:dev');
    });
});

describe('recovery IndexedDB persistence', () => {
    it('merges concurrent tab writes and scopes save and discard-all retirement to their owners', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const now = Date.now();
        const scope = recoveryKey(new LocalDevDataSource());
        await Promise.all([
            persistSnapshot(scope, snapshot('tab-a', now), 'a'),
            persistSnapshot(scope, snapshot('tab-b', now), 'b'),
        ]);
        expect((await readRecovery(scope))?.snapshots.map(({ sessionId }) => sessionId)).toEqual([
            'a',
            'b',
        ]);
        await Promise.all([
            retireRecoverySession(scope, 'a'),
            persistSnapshot(scope, { ...snapshot('tab-b-new', now), head: 'updated' }, 'b'),
        ]);
        expect((await readRecovery(scope))?.snapshots.map(({ id }) => id)).toEqual([
            'tab-b',
            'tab-b-new',
        ]);
        await persistSnapshot(scope, snapshot('new-a', now), 'a');
        await retireRecoverySession(scope, 'b');
        expect((await readRecovery(scope))?.snapshots.map(({ id }) => id)).toEqual(['new-a']);
    });

    it('discards displayed snapshots without deleting ones written by another tab afterward', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const now = Date.now();
        await persistSnapshot('scope', snapshot('seen', now), 'first');
        const shown = await readRecovery('scope');
        await persistSnapshot('scope', snapshot('unseen', now), 'second');
        await discardRecoverySnapshots('scope', new Set(shown?.snapshots.map(({ id }) => id)));
        expect((await readRecovery('scope'))?.snapshots.map(({ id }) => id)).toEqual(['unseen']);
    });

    it('round-trips blank numeric cells in IndexedDB and JSON exports', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const draft = snapshot('blank-number', Date.now());
        draft.values['sources/movement.json'] = {
            Rules: { WalkSpeed: Number.NaN, Values: [Infinity, -Infinity] },
            Notes: '$recovery:number:NaN',
        };
        draft.itemDrafts['draft'] = { NumericCell: NaN };
        const saved = await persistSnapshot('scope', draft, 'tab');
        expect(await readRecovery('scope')).toEqual(saved);
        expect(saved.snapshots[0]?.values).toEqual(draft.values);
        expect(parseRecovery(JSON.parse(serializeRecovery(saved)))).toEqual(saved);
        await persistSnapshot('scope', { ...draft, id: 'later', head: 'new-head' }, 'tab');
        expect((await readRecovery('scope'))?.snapshots).toHaveLength(2);
    });

    it('keeps the previous history after a failed write and persists a later edit', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const now = Date.now();
        await persistSnapshot('scope', snapshot('saved', now), 'tab');
        indexedDB.failPut();
        await expect(
            persistSnapshot('scope', { ...snapshot('failed', now), head: 'failed' }, 'tab'),
        ).rejects.toThrow('Storage full');
        await persistSnapshot('scope', { ...snapshot('recovered', now), head: 'recovered' }, 'tab');
        expect((await readRecovery('scope'))?.snapshots.map(({ id }) => id)).toEqual([
            'saved',
            'recovered',
        ]);
    });

    it('persists a checkpoint before restoring dirty work and leaves editing intact if checkpointing fails', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const now = Date.now();
        const older = snapshot('older', now);
        const checkpoint = { ...snapshot('current', now), head: 'current-head' };
        const restore = vi.fn();
        const saveCheckpoint = async () => {
            try {
                await persistSnapshot('scope', checkpoint, 'tab');
                return true;
            } catch {
                return false;
            }
        };
        indexedDB.failPut();
        await restoreWithCheckpoint(older, saveCheckpoint, restore);
        expect(restore).not.toHaveBeenCalled();
        await restoreWithCheckpoint(older, saveCheckpoint, (target) => {
            expect(indexedDB.get('scope')).toEqual({
                version: 1,
                snapshots: [{ ...checkpoint, sessionId: 'tab' }],
            });
            restore(target);
        });
        expect(restore).toHaveBeenCalledWith(older);
    });

    it('propagates unavailable IndexedDB instead of falling back silently', async () => {
        vi.stubGlobal('indexedDB', undefined);
        await expect(readRecovery('scope')).rejects.toThrow(
            'IndexedDB is unavailable; recovery storage cannot be used.',
        );
    });

    it('round-trips records, keeps source scopes separate, and deletes records', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);

        const getToken = async () => 'test-token';
        const tokens = { getToken, refreshToken: getToken };
        const firstKey = recoveryKey(
            new GitHubDataSource(
                new GitHubClient(tokens, { owner: 'a', name: 'b', branch: 'main' }),
            ),
        );
        const otherKey = recoveryKey(
            new GitHubDataSource(
                new GitHubClient(tokens, { owner: 'a', name: 'b', branch: 'dev' }),
            ),
        );
        const record = { version: 1 as const, snapshots: [snapshot('snapshot-1', Date.now())] };

        await writeRecovery(firstKey, record);
        expect(await readRecovery(firstKey)).toEqual(record);
        expect(await readRecovery(otherKey)).toBeNull();
        await deleteRecovery(firstKey);
        expect(await readRecovery(firstKey)).toBeNull();
    });

    it('rejects corrupt and incompatible data stored in IndexedDB', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        indexedDB.set('incompatible', { version: 2, snapshots: [] });
        indexedDB.set('corrupt', {
            version: 1,
            snapshots: [{ ...snapshot(), originals: { 'sources/movement.json': 'not JSON' } }],
        });

        await expect(readRecovery('incompatible')).rejects.toThrow('version must be 1');
        await expect(readRecovery('corrupt')).rejects.toThrow('is not valid JSON');
    });

    it('prunes aged and excess snapshots when reading a stored record', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        const now = Date.now();
        const snapshots = Array.from({ length: MAX_SNAPSHOTS + 2 }, (_, index) => ({
            ...snapshot(`snapshot-${index}`, now - 1000 + index),
            head: `head-${index}`,
        }));
        snapshots[0] = { ...snapshots[0]!, timestamp: now - MAX_AGE_MS - 1 };
        indexedDB.set('pruned', { version: 1, snapshots });

        const result = await readRecovery('pruned');
        expect(result?.snapshots).toHaveLength(MAX_SNAPSHOTS);
        expect(result?.snapshots[0]!.id).toBe('snapshot-2');
        expect(result?.snapshots.at(-1)!.id).toBe(`snapshot-${MAX_SNAPSHOTS + 1}`);
        const persisted = indexedDB.get('pruned') as { snapshots: RecoverySnapshot[] };
        expect(persisted.snapshots).toHaveLength(MAX_SNAPSHOTS);
        expect(persisted.snapshots[0]!.id).toBe('snapshot-2');
    });

    it('deletes the stored record when every snapshot has expired', async () => {
        const indexedDB = createIndexedDBMock();
        vi.stubGlobal('indexedDB', indexedDB.factory);
        indexedDB.set('expired', {
            version: 1,
            snapshots: [snapshot('expired', Date.now() - MAX_AGE_MS - 1)],
        });

        expect(await readRecovery('expired')).toBeNull();
        expect(indexedDB.has('expired')).toBe(false);
    });
});

describe('recovery write scheduling', () => {
    it('keeps one write in flight, skips superseded writes, and clears queued work on retirement', async () => {
        const queue = createRecoveryWriteQueue();
        const writes: string[] = [];
        let release!: () => void;
        const pending = new Promise<void>((done) => {
            release = done;
        });
        queue.scheduleLatest(async () => {
            writes.push('first');
            await pending;
        });
        await Promise.resolve();
        queue.scheduleLatest(async () => {
            writes.push('skipped');
        });
        queue.scheduleLatest(async () => {
            writes.push('latest');
        });
        expect(writes).toEqual(['first']);
        release();
        await queue.enqueue(async () => {
            writes.push('checkpoint');
        });
        expect(writes).toEqual(['first', 'latest', 'checkpoint']);
        queue.scheduleLatest(async () => {
            writes.push('discarded');
        });
        queue.clearPending();
        const retirement = queue.enqueue(async () => {
            writes.push('retired');
        });
        queue.scheduleLatest(async () => {
            writes.push('post-save');
        });
        await retirement;
        await queue.enqueue(async () => {});
        expect(writes).toEqual(['first', 'latest', 'checkpoint', 'retired', 'post-save']);
    });
});
