/**
 * `{{` autocomplete for locale text: the open placeholder before the caret, the stat's matching
 * placeholder names, and the text after inserting one. Pure, so the textarea logic is tested.
 */
export interface PlaceholderQuery {
    /** Index of the first `{` of the open placeholder. */
    start: number;
    /** Typed name so far (possibly empty). */
    query: string;
}

/** The open `{{name` right before the caret, or undefined when the caret is not in one. */
export function placeholderQuery(text: string, caret: number): PlaceholderQuery | undefined {
    const match = /\{\{([A-Za-z0-9_]*)$/.exec(text.slice(0, caret));
    if (!match) return undefined;
    return { start: match.index, query: match[1] ?? '' };
}

/** Names that start with the query first, then names that contain it (case-insensitive). */
export function placeholderMatches(names: readonly string[], query: string): string[] {
    const lower = query.toLowerCase();
    const starts = names.filter((name) => name.toLowerCase().startsWith(lower));
    const contains = names.filter(
        (name) => !starts.includes(name) && name.toLowerCase().includes(lower),
    );
    return [...starts, ...contains];
}

/**
 * Replaces the open placeholder (`start` up to the caret) with `{{name}}`. A `}}` already right
 * after the caret is reused, so completing inside an existing placeholder never doubles braces.
 */
export function insertPlaceholder(
    text: string,
    start: number,
    caret: number,
    name: string,
): { text: string; caret: number } {
    const after = text.slice(caret);
    const closing = /^[A-Za-z0-9_]*\}\}/.exec(after)?.[0].length ?? 0;
    const inserted = `{{${name}}}`;
    return {
        text: text.slice(0, start) + inserted + after.slice(closing),
        caret: start + inserted.length,
    };
}
