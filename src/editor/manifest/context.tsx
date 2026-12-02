import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { loadManifestInWorker } from './client';
import {
    createManifestSearchIndex,
    lookupManifestEntry,
    searchManifestEntries,
    searchManifestGroups,
} from './search';
import type { ManifestSearchOptions, ManifestGroupOptions } from './search';
import type { ManifestEntry, ManifestSearchIndex, ManifestStatus, ManifestTable } from './types';

export interface ManifestContextValue {
    status: ManifestStatus;
    lookup(hash: number, table?: ManifestTable): ManifestEntry | undefined;
    search(query: string, options?: ManifestSearchOptions): ManifestEntry[];
    searchGroups(query: string, options: ManifestGroupOptions): ManifestEntry[][];
    subclasses(): ManifestEntry[];
    refresh(): void;
}

const emptyIndex = createManifestSearchIndex([]);
const disabledValue: ManifestContextValue = {
    status: { state: 'disabled', reason: 'Manifest is not available outside a provider.' },
    lookup: () => undefined,
    search: () => [],
    searchGroups: (_, { groups }) => Array.from({ length: groups }, () => []),
    subclasses: () => [],
    refresh: () => undefined,
};

const ManifestContext = createContext<ManifestContextValue>(disabledValue);
const disabledStatus = {
    state: 'disabled',
    reason: 'No API key (VITE_BUNGIE_API_KEY is not configured).',
} satisfies ManifestStatus;
const starting = { state: 'loading', step: 'Starting manifest worker' } satisfies ManifestStatus;

export function ManifestProvider(props: { children: ReactNode }): React.JSX.Element {
    const apiKey = import.meta.env.VITE_BUNGIE_API_KEY?.trim() ?? '';
    const [reloadCount, setReloadCount] = useState(0);
    const [{ index, status }, setManifest] = useState<{
        index: ManifestSearchIndex;
        status: ManifestStatus;
    }>({ index: emptyIndex, status: apiKey ? starting : disabledStatus });

    useEffect(() => {
        if (!apiKey) return;
        const controller = new AbortController();
        const progress = (status: Extract<ManifestStatus, { state: 'loading' }>) => {
            setManifest((current) => {
                if (current.status.state !== 'ready') return { ...current, status };
                if (current.status.refreshing) return current;
                return {
                    ...current,
                    status: { state: 'ready', version: current.status.version, refreshing: true },
                };
            });
        };
        progress(starting);
        void loadManifestInWorker(
            apiKey,
            reloadCount > 0,
            controller.signal,
            progress,
            ({ version, index }) => {
                setManifest((current) =>
                    current.status.state === 'ready'
                        ? current
                        : { index, status: { state: 'ready', version, refreshing: true } },
                );
            },
        )
            .then(({ version, index }) => {
                if (!controller.signal.aborted)
                    setManifest({ index, status: { state: 'ready', version } });
            })
            .catch((error: unknown) => {
                if (controller.signal.aborted) return;
                const message = error instanceof Error ? error.message : 'Manifest loading failed';
                setManifest((current) => ({
                    ...current,
                    status:
                        current.status.state === 'ready'
                            ? {
                                  state: 'ready',
                                  version: current.status.version,
                                  refreshError: message,
                              }
                            : { state: 'error', error: message },
                }));
            });
        return () => controller.abort();
    }, [apiKey, reloadCount]);

    const lookup = useCallback(
        (hash: number, table?: ManifestTable) => lookupManifestEntry(index, hash, table),
        [index],
    );
    const search = useCallback(
        (query: string, options?: ManifestSearchOptions) =>
            searchManifestEntries(index, query, options),
        [index],
    );
    const searchGroups = useCallback(
        (query: string, options: ManifestGroupOptions) =>
            searchManifestGroups(index, query, options),
        [index],
    );
    const subclasses = useCallback(() => index.subclassEntries, [index]);
    const refresh = useCallback(() => setReloadCount((count) => count + 1), []);

    const value = useMemo<ManifestContextValue>(
        () => ({ status, lookup, search, searchGroups, subclasses, refresh }),
        [status, lookup, search, searchGroups, subclasses, refresh],
    );
    return <ManifestContext.Provider value={value}>{props.children}</ManifestContext.Provider>;
}

export function useManifest(): ManifestContextValue {
    return useContext(ManifestContext);
}
