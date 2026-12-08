import { afterEach, expect, it, vi } from 'vitest';
import { loadManifestInWorker } from './client';
import { createManifestSearchIndex } from './search';
import type { ManifestWorkerResponse } from './types';

class TestWorker extends EventTarget {
    static current: TestWorker;
    terminate = vi.fn();

    constructor() {
        super();
        TestWorker.current = this;
    }

    postMessage() {}
    send(data: ManifestWorkerResponse) {
        this.dispatchEvent(new MessageEvent('message', { data }));
    }
}

afterEach(() => vi.unstubAllGlobals());

it('exposes cached and fresh indexes before the worker completes its cache writes', async () => {
    vi.stubGlobal('Worker', TestWorker);
    const cached = vi.fn();
    const index = createManifestSearchIndex([]);
    const ready = loadManifestInWorker('key', false, new AbortController().signal, vi.fn(), cached);
    const worker = TestWorker.current;
    worker.send({ type: 'cached', version: 'v1', index });
    expect(cached).toHaveBeenCalledWith({ version: 'v1', index });
    worker.send({ type: 'ready', version: 'v2', index });
    await expect(ready).resolves.toEqual({ version: 'v2', index });
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.send({ type: 'done' });
    expect(worker.terminate).toHaveBeenCalledOnce();
});

it('delivers the warm cache before a background refresh error', async () => {
    vi.stubGlobal('Worker', TestWorker);
    const cached = vi.fn();
    const index = createManifestSearchIndex([]);
    const ready = loadManifestInWorker('key', false, new AbortController().signal, vi.fn(), cached);
    const worker = TestWorker.current;
    worker.send({ type: 'cached', version: 'v1', index });
    worker.send({ type: 'error', error: 'Network error' });
    await expect(ready).rejects.toThrow('Network error');
    expect(cached).toHaveBeenCalledWith({ version: 'v1', index });
});
