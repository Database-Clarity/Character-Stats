import { afterEach, describe, expect, it, vi } from 'vitest';
import { pruneCachedIndexes, readLatestCachedIndex, writeCachedIndex } from './cache';
import type { ManifestEntry } from './types';

const entry = { table: 'item', hash: 123, name: 'Example' } satisfies ManifestEntry;

function manifestStorage() {
    const records = new Map([
        ['v0:format-2', { version: 'v0:format-2', entries: [entry], cachedAt: 0 }],
        ['v1:format-3', { version: 'v1:format-3', entries: [entry], cachedAt: 1 }],
        ['v2:format-3', { version: 'v2:format-3', entries: [entry], cachedAt: 2 }],
    ]);
    const database = {
        close() {},
        transaction() {
            let pending = 0;
            const tx = {
                oncomplete: () => {},
                objectStore: () => ({
                    index: () => ({
                        openKeyCursor: () =>
                            request(() => {
                                const value = latest()[0];
                                return value && { key: value.cachedAt, primaryKey: value.version };
                            }),
                        openCursor: () => {
                            const [value] = latest();
                            return request(() => value && { value });
                        },
                    }),
                    clear: () => request(() => records.clear()),
                    delete: (key: string) => request(() => records.delete(key)),
                    getAllKeys: () => request(() => [...records.keys()]),
                    put: (entry: typeof records extends Map<string, infer T> ? T : never) =>
                        request(() => records.set(entry.version, entry)),
                }),
            };
            const latest = () => [...records.values()].sort((a, b) => b.cachedAt - a.cachedAt);
            function request<T>(read: () => T) {
                pending++;
                const request = { result: undefined as T | undefined, onsuccess: () => {} };
                queueMicrotask(() => {
                    request.result = read();
                    request.onsuccess();
                    if (--pending === 0) tx.oncomplete();
                });
                return request;
            }
            return tx;
        },
    };
    vi.stubGlobal('indexedDB', {
        open() {
            const request = { result: database, onsuccess: () => {} };
            queueMicrotask(() => request.onsuccess());
            return request;
        },
    });
    return records;
}

afterEach(() => vi.unstubAllGlobals());

describe('manifest cache', () => {
    it('serves the latest index and prunes old version and format records on confirmation', async () => {
        const records = manifestStorage();
        expect(await readLatestCachedIndex()).toEqual({ version: 'v2', entries: [entry] });
        await pruneCachedIndexes('v2');
        expect([...records.keys()]).toEqual(['v2:format-3']);
    });

    it('replaces stale versions and preserves the newer index when an older refresh finishes late', async () => {
        const records = manifestStorage();
        await writeCachedIndex('v3', [entry], 3);
        await writeCachedIndex('v2', [entry], 2);
        await pruneCachedIndexes('v2');
        expect([...records.keys()]).toEqual(['v3:format-3']);
        expect(await readLatestCachedIndex()).toEqual({ version: 'v3', entries: [entry] });
    });
});
