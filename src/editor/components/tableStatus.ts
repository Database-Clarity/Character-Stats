/**
 * The reserved status line of a row table (and of any field that collects several cell drafts).
 * Cells report their invalid draft text under their own key, so one cell mounting, unmounting or
 * resolving never clears another cell's message.
 */
export type DraftMap = ReadonlyMap<string, string>;

/** The map with `key` set to `message`, or removed when `message` is undefined. Same map if unchanged. */
export function withDraft(map: DraftMap, key: string, message: string | undefined): DraftMap {
    if (map.get(key) === message) return map;
    if (message === undefined && !map.has(key)) return map;
    const next = new Map(map);
    if (message === undefined) next.delete(key);
    else next.set(key, message);
    return next;
}

/** First draft message: the focused cell's, else the earliest reported one. */
export function firstDraft(map: DraftMap, focused?: string): string | undefined {
    if (focused !== undefined) {
        const own = map.get(focused);
        if (own !== undefined) return own;
    }
    return map.values().next().value;
}

export interface TableStatus {
    text: string;
    tone: 'error' | 'warning' | 'muted';
}

/**
 * Priority: the focused cell's draft, then any other draft, then the undo notice, then the first
 * issue, then the idle summary. Undo keeps its own fixed button slot regardless of the text.
 */
export function tableStatus({
    drafts,
    focused,
    undo,
    issue,
    idle,
}: {
    drafts: DraftMap;
    focused?: string | undefined;
    undo?: string | undefined;
    issue?: { text: string; tone: 'error' | 'warning' } | undefined;
    idle: string;
}): TableStatus {
    const draft = firstDraft(drafts, focused);
    if (draft !== undefined) return { text: draft, tone: 'error' };
    if (undo) return { text: undo, tone: 'muted' };
    if (issue) return issue;
    return { text: idle, tone: 'muted' };
}
