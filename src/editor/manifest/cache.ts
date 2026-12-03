import type { ManifestEntry } from './types';

const DATABASE_NAME = 'destiny-manifest-index';
const DATABASE_VERSION = 2;
const CACHE_FORMAT_VERSION = 2;
const STORE_NAME = 'indexes';
const CACHED_AT = 'cachedAt';
const FORMAT_SUFFIX = `:format-${CACHE_FORMAT_VERSION}`;

function cacheKey(version: string): string {
    return version + FORMAT_SUFFIX;
}

interface CachedManifestIndex {
    version: string;
    entries: ManifestEntry[];
    cachedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
        request.onupgradeneeded = () => {
            const database = request.result;
            const store = database.objectStoreNames.contains(STORE_NAME)
                ? request.transaction!.objectStore(STORE_NAME)
                : database.createObjectStore(STORE_NAME, { keyPath: 'version' });
            store.createIndex(CACHED_AT, CACHED_AT);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Unable to open manifest cache'));
        request.onblocked = () => {
            request.onsuccess = () => request.result.close();
            reject(new Error('Manifest cache upgrade blocked'));
        };
    });
}

export async function readLatestCachedIndex(): Promise<
    { version: string; entries: ManifestEntry[] } | undefined
> {
    let database: IDBDatabase | undefined;
    try {
        database = await openDatabase();
        const store = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
        const request = store.index(CACHED_AT).openCursor(null, 'prev');
        return await new Promise((resolve, reject) => {
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const cursor = request.result;
                if (!cursor) return resolve(undefined);
                const { version, entries } = cursor.value as CachedManifestIndex;
                if (
                    typeof version === 'string' &&
                    version.endsWith(FORMAT_SUFFIX) &&
                    Array.isArray(entries)
                ) {
                    resolve({ version: version.slice(0, -FORMAT_SUFFIX.length), entries });
                } else cursor.continue();
            };
        });
    } catch {
        return undefined;
    } finally {
        database?.close();
    }
}

export async function readCachedIndex(version: string): Promise<ManifestEntry[] | undefined> {
    let database: IDBDatabase | undefined;
    try {
        database = await openDatabase();
        const transaction = database.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(cacheKey(version));
        const cached = await new Promise<CachedManifestIndex | undefined>((resolve, reject) => {
            request.onsuccess = () => resolve(request.result as CachedManifestIndex | undefined);
            request.onerror = () =>
                reject(request.error ?? new Error('Unable to read manifest cache'));
        });
        return Array.isArray(cached?.entries) ? cached.entries : undefined;
    } catch {
        return undefined;
    } finally {
        database?.close();
    }
}

async function updateCache(update: (store: IDBObjectStore) => void): Promise<void> {
    let database: IDBDatabase | undefined;
    try {
        database = await openDatabase();
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        update(transaction.objectStore(STORE_NAME));
        await new Promise<void>((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () =>
                reject(transaction.error ?? new Error('Unable to write manifest cache'));
            transaction.onabort = () =>
                reject(transaction.error ?? new Error('Manifest cache write aborted'));
        });
    } finally {
        database?.close();
    }
}

export async function writeCachedIndex(
    version: string,
    entries: ManifestEntry[],
    checkedAt = Date.now(),
): Promise<void> {
    return updateCache((store) => {
        const latest = store.index(CACHED_AT).openKeyCursor(null, 'prev');
        latest.onsuccess = () => {
            const cursor = latest.result;
            if (cursor && typeof cursor.key === 'number' && cursor.key > checkedAt) return;
            // Replace the previous cache in the same transaction. An aborted put leaves it intact.
            store.clear();
            store.put({
                version: cacheKey(version),
                entries,
                cachedAt: checkedAt,
            } satisfies CachedManifestIndex);
        };
    });
}

/** Clean up caches written by older clients once the latest cached version is confirmed. */
export async function pruneCachedIndexes(version: string): Promise<void> {
    return updateCache((store) => {
        const key = cacheKey(version);
        const latest = store.index(CACHED_AT).openKeyCursor(null, 'prev');
        latest.onsuccess = () => {
            if (latest.result?.primaryKey !== key) return;
            const keys = store.getAllKeys();
            keys.onsuccess = () => {
                for (const oldKey of keys.result) if (oldKey !== key) store.delete(oldKey);
            };
        };
    });
}
