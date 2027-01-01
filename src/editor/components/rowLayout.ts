import type { EntitySpec, FieldSpec } from '../../core';

/** One control on a row's selector line; `path` is relative to the row (`Match.Ability`). */
export interface SelectorCell {
    path: string;
    field: FieldSpec;
    /** The object field the selector was flattened from, if any. */
    parent?: FieldSpec;
}

/** Activity values as a matrix: one column per value field, one row per activity leaf. */
export interface MatrixLayout {
    columns: FieldSpec[];
    /** Leaves of the activity object: primary first, then the leaves that fall back to them. */
    rows: FieldSpec[];
}

/** A full-width line under the selectors, such as a numeric array. */
export interface LineCell {
    path: string;
    field: FieldSpec;
    /** Set for a `lengthOf` array: the key of the array it is drawn directly under. */
    source?: string;
}

export interface RowLayout {
    selectors: SelectorCell[];
    matrix?: MatrixLayout;
    lines: LineCell[];
}

const isSelectorObject = (field: FieldSpec) =>
    field.kind === 'object' &&
    !field.activityValue &&
    !!field.entity?.fields.length &&
    field.entity.fields.every((child) => child.kind === 'hash' && child.itemRef !== undefined);

const isArrayLeaf = (field: FieldSpec) => field.kind === 'numberArray' || field.kind === 'intArray';

/**
 * Derives the compact row-table layout of an `objectArray` row from its entity spec alone, so
 * every object array renders as rows without consulting collection or field names.
 */
export function rowLayout(entity: EntitySpec): RowLayout {
    const selectors: SelectorCell[] = [];
    const columns: FieldSpec[] = [];
    const lines: LineCell[] = [];
    for (const field of entity.fields) {
        if (field.activityValue && field.entity) columns.push(field);
        else if (isSelectorObject(field))
            selectors.push(
                ...field.entity!.fields.map((child) => ({
                    path: `${field.key}.${child.key}`,
                    field: child,
                    parent: field,
                })),
            );
        else if (field.kind === 'enum' || field.kind === 'hash')
            selectors.push({ path: field.key, field });
        else if (!(isArrayLeaf(field) && field.lengthOf)) lines.push({ path: field.key, field });
    }
    // Parallel arrays sit directly under the array whose length they follow.
    for (const field of entity.fields.filter((item) => isArrayLeaf(item) && item.lengthOf)) {
        const index = lines.findIndex((line) => line.field.key === field.lengthOf);
        const cell = { path: field.key, field, source: field.lengthOf! };
        if (index < 0) lines.push(cell);
        else lines.splice(index + 1, 0, cell);
    }
    const leaves = columns[0]?.entity?.fields ?? [];
    const rows = [
        ...leaves.filter((leaf) => leaf.fallbackTo === undefined),
        ...leaves.filter((leaf) => leaf.fallbackTo !== undefined),
    ];
    return {
        selectors,
        ...(columns.length ? { matrix: { columns, rows } } : {}),
        lines,
    };
}

/**
 * The part of a layout one row shows: fields whose `onlyWhen` sibling matches, without the `rare`
 * ones that are unset. `showRare` brings those back, for the paths it accepts.
 */
export function visibleLayout(
    layout: RowLayout,
    row: Record<string, unknown>,
    showRare: (path: string) => boolean,
): RowLayout {
    const visible = (field: FieldSpec, path: string) =>
        (!field.onlyWhen || row[field.onlyWhen.key] === field.onlyWhen.value) &&
        (!field.rare || readPath(row, path) !== undefined || showRare(path));
    const columns = layout.matrix?.columns.filter((field) => visible(field, field.key)) ?? [];
    return {
        selectors: layout.selectors.filter(({ field, path }) => visible(field, path)),
        ...(layout.matrix && columns.length ? { matrix: { ...layout.matrix, columns } } : {}),
        lines: layout.lines.filter(({ field, path }) => visible(field, path)),
    };
}

export const hasRareFields = (layout: RowLayout): boolean =>
    [...layout.selectors, ...layout.lines].some(({ field }) => field.rare) ||
    !!layout.matrix?.columns.some((field) => field.rare);

/** Reads a dotted row-relative path (`Match.Ability`). */
export function readPath(row: Record<string, unknown>, path: string): unknown {
    return path.split('.').reduce<unknown>((value, key) => {
        if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
        return (value as Record<string, unknown>)[key];
    }, row);
}
