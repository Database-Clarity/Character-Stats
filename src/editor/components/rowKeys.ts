/**
 * Stable React keys for the rows of an object array. A row keeps its key through insert, move,
 * remove, restore and edits (the table carries the key from the old row object to its
 * replacement), so a cell's unfinished draft or error can never move to a neighbouring row.
 */
export interface RowKeyState {
    ids: WeakMap<object, string>;
    previous: { rows: readonly unknown[]; keys: readonly string[] };
    next: number;
}

export function createRowKeyState(): RowKeyState {
    return { ids: new WeakMap(), previous: { rows: [], keys: [] }, next: 0 };
}

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;

/**
 * Keys for `rows`. Known row objects keep their key. An unknown object that takes the place of a
 * row which left the array at the same position, with the length unchanged, inherits that row's
 * key (an in-place replacement, such as an external revert). Anything else gets a fresh key, and
 * a key is never used twice in one array.
 */
export function rowKeys(state: RowKeyState, rows: readonly unknown[]): string[] {
    const used = new Set<string>();
    const keys: (string | undefined)[] = rows.map((row) => {
        const key = isObject(row) ? state.ids.get(row) : undefined;
        if (key === undefined || used.has(key)) return undefined;
        used.add(key);
        return key;
    });
    const present = new Set(rows.filter(isObject));
    const sameLength = rows.length === state.previous.rows.length;
    const result = keys.map((known, index) => {
        if (known !== undefined) return known;
        const row = rows[index];
        const previousRow = state.previous.rows[index];
        const previousKey = state.previous.keys[index];
        let key: string;
        if (
            sameLength &&
            previousKey !== undefined &&
            !used.has(previousKey) &&
            !(isObject(previousRow) && present.has(previousRow))
        )
            key = previousKey;
        else key = `row-${state.next++}`;
        used.add(key);
        if (isObject(row) && !state.ids.has(row)) state.ids.set(row, key);
        return key;
    });
    state.previous = { rows, keys: result };
    return result;
}

/** The replacement of an edited row keeps the row's key. */
export function carryRowKey(state: RowKeyState, from: unknown, to: unknown): void {
    if (!isObject(from) || !isObject(to)) return;
    const key = state.ids.get(from);
    if (key !== undefined) state.ids.set(to, key);
}
