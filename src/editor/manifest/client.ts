import type {
    ManifestLoadResult,
    ManifestStatus,
    ManifestWorkerRequest,
    ManifestWorkerResponse,
} from './types';

export function loadManifestInWorker(
    apiKey: string,
    force: boolean,
    signal: AbortSignal,
    onStatus: (status: Extract<ManifestStatus, { state: 'loading' }>) => void,
    onCached: (result: ManifestLoadResult) => void = () => undefined,
): Promise<ManifestLoadResult> {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
        let settled = false;
        let ready = false;
        let cached: ManifestLoadResult | undefined;

        const finish = (callback: () => void) => {
            if (settled) return;
            settled = true;
            signal.removeEventListener('abort', abort);
            worker.terminate();
            callback();
        };
        const abort = () => finish(() => reject(new Error('Manifest load cancelled')));
        const publish = (result: ManifestLoadResult) => {
            ready = true;
            resolve(result);
        };

        if (signal.aborted) {
            abort();
            return;
        }

        signal.addEventListener('abort', abort, { once: true });
        worker.addEventListener('message', (event: MessageEvent<ManifestWorkerResponse>) => {
            const response = event.data;
            if (response.type === 'progress') {
                onStatus(response.status);
            } else if (response.type === 'cached') {
                cached = { version: response.version, index: response.index };
                onCached(cached);
            } else if (response.type === 'ready') {
                // The worker still owns the cache transaction after the UI can use the index.
                publish({ version: response.version, index: response.index });
            } else if (response.type === 'current' && cached?.version === response.version) {
                publish(cached);
            } else if (response.type === 'error') {
                finish(() => reject(new Error(response.error)));
            } else if (response.type === 'done') {
                finish(() => {
                    if (!ready) reject(new Error('Manifest worker completed without an index'));
                });
            }
        });
        worker.addEventListener('error', (event) => {
            finish(() => reject(new Error(event.message || 'Manifest worker failed')));
        });

        const request: ManifestWorkerRequest = { type: 'load', apiKey, force };
        worker.postMessage(request);
    });
}
