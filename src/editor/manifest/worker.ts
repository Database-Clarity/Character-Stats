import { buildManifestEntries } from './build';
import {
    pruneCachedIndexes,
    readCachedIndex,
    readLatestCachedIndex,
    writeCachedIndex,
} from './cache';
import { createManifestSearchIndex } from './search';
import type {
    ManifestEntry,
    ManifestStatus,
    ManifestWorkerRequest,
    ManifestWorkerResponse,
} from './types';

type WorkerScope = {
    addEventListener(
        type: 'message',
        listener: (event: MessageEvent<ManifestWorkerRequest>) => void,
    ): void;
    postMessage(message: ManifestWorkerResponse): void;
};

const BUNGIE_ORIGIN = 'https://www.bungie.net';
const workerScope = self as unknown as WorkerScope;

function sendStatus(step: string, progress?: number): void {
    const status: Extract<ManifestStatus, { state: 'loading' }> =
        progress === undefined ? { state: 'loading', step } : { state: 'loading', step, progress };
    workerScope.postMessage({ type: 'progress', status });
}

function record(value: unknown): Record<string, unknown> | undefined {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;
}

async function fetchJson(url: string, headers?: HeadersInit): Promise<unknown> {
    const init: RequestInit = headers ? { headers } : {};
    const response = await fetch(url, init);
    if (!response.ok) throw new Error(`Bungie request failed (${response.status})`);
    return response.json() as Promise<unknown>;
}

function bungieUrl(path: unknown): string {
    if (typeof path !== 'string' || !path.trim())
        throw new Error('Manifest is missing a definition path');
    const url = new URL(path, BUNGIE_ORIGIN);
    if (url.origin !== BUNGIE_ORIGIN)
        throw new Error('Manifest returned an invalid definition URL');
    return url.toString();
}

function safeError(error: unknown): string {
    if (error instanceof Error && error.message) return error.message.slice(0, 400);
    return 'Manifest loading failed';
}

function sendReady(version: string, entries: ManifestEntry[]): void {
    const index = createManifestSearchIndex(entries);
    workerScope.postMessage({ type: 'ready', version, index });
}

async function load(request: ManifestWorkerRequest): Promise<void> {
    sendStatus('Checking local cache');
    const cached = await readLatestCachedIndex();
    if (cached)
        workerScope.postMessage({
            type: 'cached',
            version: cached.version,
            index: createManifestSearchIndex(cached.entries),
        });
    sendStatus('Checking manifest');
    const envelope = record(
        await fetchJson(`${BUNGIE_ORIGIN}/Platform/Destiny2/Manifest/`, {
            'X-API-Key': request.apiKey,
        }),
    );
    const response = record(envelope?.Response);
    const version = typeof response?.version === 'string' ? response.version : undefined;
    const worldPaths = record(record(response?.jsonWorldComponentContentPaths)?.en);
    if (!version || !worldPaths) throw new Error('Bungie returned an incomplete manifest response');
    const checkedAt = Date.now();

    if (!request.force) {
        if (cached?.version === version) {
            workerScope.postMessage({ type: 'current', version });
            await pruneCachedIndexes(version).catch(() => undefined);
            return;
        }
        const current = await readCachedIndex(version);
        if (current) {
            sendReady(version, current);
            await writeCachedIndex(version, current, checkedAt).catch(() => undefined);
            return;
        }
    }

    sendStatus('Downloading definitions');
    const paths = [
        worldPaths.DestinyInventoryItemLiteDefinition,
        worldPaths.DestinyClassDefinition,
        worldPaths.DestinyStatDefinition,
        worldPaths.DestinyItemCategoryDefinition,
        worldPaths.DestinyEquipableItemSetDefinition,
        worldPaths.DestinySandboxPerkDefinition,
    ].map(bungieUrl);
    const [
        itemDefinitions,
        classDefinitions,
        statDefinitions,
        itemCategoryDefinitions,
        itemSetDefinitions,
        sandboxPerkDefinitions,
    ] = await Promise.all(paths.map((url) => fetchJson(url)));

    sendStatus('Building compact index', 0);
    const entries = buildManifestEntries(
        itemDefinitions,
        classDefinitions,
        statDefinitions,
        (processed, total) => {
            if (total > 0)
                sendStatus('Building compact index', Math.round((processed / total) * 100));
        },
        itemCategoryDefinitions,
        itemSetDefinitions,
        sandboxPerkDefinitions,
    );
    sendReady(version, entries);
    try {
        await writeCachedIndex(version, entries, checkedAt);
    } catch {
        // The manifest remains usable when browser storage is unavailable or full.
    }
}

workerScope.addEventListener('message', (event) => {
    if (event.data.type !== 'load') return;
    void load(event.data)
        .then(() => workerScope.postMessage({ type: 'done' }))
        .catch((error: unknown) => {
            workerScope.postMessage({ type: 'error', error: safeError(error) });
        });
});
