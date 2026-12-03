import type { ManifestEntry, ManifestSearchIndex } from './types';

export interface ManifestSearchOptions {
    filter?: (entry: ManifestEntry) => boolean;
    limit?: number;
}

export interface ManifestGroupOptions {
    groups: number;
    groupFor(entry: ManifestEntry): number | undefined;
    limit?: number;
}

export function createManifestSearchIndex(entries: ManifestEntry[]): ManifestSearchIndex {
    const byHash = new Map<number, ManifestEntry>();
    const byTableHash = new Map<ManifestEntry['table'], Map<number, ManifestEntry>>();
    const lowerNames = new Array<string>(entries.length);
    const words = new Array<string[]>(entries.length);
    const subclassEntries: ManifestEntry[] = [];

    entries.forEach((entry, index) => {
        if (!byHash.has(entry.hash)) byHash.set(entry.hash, entry);
        let tableEntries = byTableHash.get(entry.table);
        if (!tableEntries) {
            tableEntries = new Map<number, ManifestEntry>();
            byTableHash.set(entry.table, tableEntries);
        }
        if (!tableEntries.has(entry.hash)) tableEntries.set(entry.hash, entry);
        lowerNames[index] = entry.name.toLowerCase();
        words[index] = lowerNames[index].split(/[\s_-]+/u).filter(Boolean);
        if (entry.isSubclass) subclassEntries.push(entry);
    });

    return { entries, byHash, byTableHash, lowerNames, words, subclassEntries };
}

export function lookupManifestEntry(
    index: ManifestSearchIndex,
    hash: number,
    table?: ManifestEntry['table'],
): ManifestEntry | undefined {
    if (!Number.isFinite(hash) || hash < 0) return undefined;
    return table ? index.byTableHash.get(table)?.get(hash) : index.byHash.get(hash);
}

export function searchManifestEntries(
    index: ManifestSearchIndex,
    query: string,
    options: ManifestSearchOptions = {},
): ManifestEntry[] {
    return (
        searchManifestGroups(index, query, {
            groups: 1,
            groupFor: (entry) => (!options.filter || options.filter(entry) ? 0 : undefined),
            limit: options.limit ?? 50,
        })[0] ?? []
    );
}

/** Rank and route each match once, keeping the limit independent for each group. */
export function searchManifestGroups(
    index: ManifestSearchIndex,
    query: string,
    options: ManifestGroupOptions,
): ManifestEntry[][] {
    const groups = Array.from({ length: options.groups }, (): ManifestEntry[][] => [
        [],
        [],
        [],
        [],
    ]);
    const limit = options.limit ?? 50;
    if (!Number.isFinite(limit) || limit < 1) return groups.map(() => []);
    const maxResults = Math.floor(limit);

    const normalizedQuery = query.trim().toLowerCase();
    const hashQuery = /^\d+$/.test(normalizedQuery) ? Number(normalizedQuery) : undefined;

    for (let indexInList = 0; indexInList < index.entries.length; indexInList += 1) {
        const entry = index.entries[indexInList];
        if (!entry) continue;

        let rank: number;
        if (!normalizedQuery || entry.hash === hashQuery) {
            rank = 0;
        } else {
            const lowerName = index.lowerNames[indexInList] ?? '';
            if (lowerName.startsWith(normalizedQuery)) rank = 1;
            else if (
                (index.words[indexInList] ?? []).some((word) => word.startsWith(normalizedQuery))
            ) {
                rank = 2;
            } else if (lowerName.includes(normalizedQuery)) rank = 3;
            else continue;
        }

        const group = options.groupFor(entry);
        if (group === undefined) continue;
        const bucket = groups[group]?.[rank];
        if (!bucket || bucket.length >= maxResults) continue;
        bucket.push(entry);
        if (!normalizedQuery && groups.every(([first]) => first!.length >= maxResults)) break;
    }

    return groups.map((buckets) => buckets.flat().slice(0, maxResults));
}
