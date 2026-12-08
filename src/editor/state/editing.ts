import {
    isRecord,
    identityValue,
    statRegistry,
    movementSpec,
    localeFields,
    localeId,
    type EntitySpec,
    type FieldSpec,
} from '../../core';
import { LOCALE_FILE, MOVEMENT_FILE } from './paths';

export const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const canonical = (value: unknown): unknown =>
    Array.isArray(value)
        ? value.map(canonical)
        : isRecord(value)
          ? Object.fromEntries(
                Object.keys(value)
                    .sort()
                    .map((key) => [key, canonical(value[key])]),
            )
          : value;
/** Deep equality that ignores object key order. */
export const sameValue = (a: unknown, b: unknown) =>
    JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export const identityKey = (spec: EntitySpec) =>
    spec.uniqueKey ?? spec.fields.find((f) => f.kind === 'hash')?.key ?? 'Name';

export interface EntityRow {
    key?: string;
    item: Record<string, unknown>;
    deleted: boolean;
    old: Record<string, unknown> | undefined;
}

export interface ValueGroup {
    value: number;
    rows: EntityRow[];
}

/** The field whose shared values group a collection's rows (`groupBy` in the registry). */
export const groupByField = (spec: EntitySpec): FieldSpec | undefined =>
    spec.fields.find((field) => field.groupBy);

export function groupValue(field: FieldSpec, value: unknown): unknown {
    return field.groupByValue && isRecord(value) ? value[field.groupByValue] : value;
}

/** `Base cooldown (s)` -> `{ name: 'Base cooldown', unit: 's' }`. */
export function labelParts(field: FieldSpec): { name: string; unit: string } {
    const label = field.label ?? field.key;
    const match = /^(.*?)\s*\(([^)]*)\)$/.exec(label);
    return match ? { name: match[1]!, unit: match[2]! } : { name: label, unit: '' };
}

/** The grouping field's value per row id, captured so groups stay put while a value is typed. */
export function groupSnapshot(
    rows: readonly EntityRow[],
    idKey: string,
    field: string,
): Map<string, unknown> {
    return new Map(rows.map((row) => [row.key ?? String(row.item[idKey]), row.item[field]]));
}

/**
 * Where each row sits in the list: its group value and sort name when the list was last
 * (re)grouped. Edits never move a row by themselves; the author regroups explicitly, or the list
 * regroups on the next visit to the tab.
 */
export interface ListPlacement {
    groups: Map<string, unknown>;
    names: Map<string, string>;
}

export function listPlacement(
    rows: readonly (EntityRow & { sortName: string })[],
    idKey: string,
    field: string | undefined,
): ListPlacement {
    const id = (row: EntityRow) => row.key ?? String(row.item[idKey]);
    return {
        groups: field ? groupSnapshot(rows, idKey, field) : new Map(),
        names: new Map(rows.map((row) => [id(row), row.sortName])),
    };
}

/** Rows whose live group or sort position differs from the frozen placement. */
export function stalePlacement(
    rows: readonly (EntityRow & { sortName: string })[],
    placement: ListPlacement,
    idKey: string,
    groupField: FieldSpec | undefined,
): { group: number; order: number } {
    let group = 0,
        order = 0;
    for (const row of rows) {
        if (row.deleted) continue;
        const id = row.key ?? String(row.item[idKey]);
        if (
            groupField &&
            placement.groups.has(id) &&
            groupValue(groupField, placement.groups.get(id)) !==
                groupValue(groupField, row.item[groupField.key])
        )
            group++;
        else if (placement.names.has(id) && placement.names.get(id) !== row.sortName) order++;
    }
    return { group, order };
}

/** Rows grouped by equal finite numeric values (ascending); the rest are ungrouped. */
export function groupRowsByValue(
    rows: readonly EntityRow[],
    valueOf: (row: EntityRow) => unknown,
): { groups: ValueGroup[]; ungrouped: EntityRow[] } {
    const grouped = new Map<number, EntityRow[]>(),
        ungrouped: EntityRow[] = [];
    for (const row of rows) {
        const value = valueOf(row);
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            ungrouped.push(row);
            continue;
        }
        const group = grouped.get(value);
        if (group) group.push(row);
        else grouped.set(value, [row]);
    }
    return {
        groups: [...grouped]
            .map(([value, groupedRows]) => ({ value, rows: groupedRows }))
            .sort((a, b) => a.value - b.value),
        ungrouped,
    };
}

export function sharedEntityFields(
    spec: EntitySpec,
    members: readonly Record<string, unknown>[],
    idKey: string,
): FieldSpec[] {
    const first = members[0];
    if (!first || members.length < 2) return [];
    return spec.fields.filter(
        (field) =>
            field.key !== idKey &&
            members.every((member) => equal(first[field.key], member[field.key])),
    );
}

export function updateEntityGroupField(
    items: readonly Record<string, unknown>[],
    idKey: string,
    memberIds: readonly string[],
    field: string,
    valueForMember: (item: Record<string, unknown>) => unknown,
): Record<string, unknown>[] {
    const indexed = entityRowKeys(items, idKey);
    const ids = new Set(memberIds);
    if (ids.size !== memberIds.length || ids.size === 0)
        throw new Error('An ability group must contain distinct member identities');
    if (memberIds.some((id) => !indexed.has(id)))
        throw new Error('An ability group member no longer exists');
    return items.map((item) => {
        if (!ids.has(entityRowKey(item, idKey))) return item;
        return replaceEntityRow(item, updateNestedField(item, field, valueForMember(item)));
    });
}

const rowKeys = new WeakMap<Record<string, unknown>, string>();
const rowBaselines = new WeakMap<Record<string, unknown>, Record<string, unknown>>();
let nextRowId = 0;

export function entityRowKey(item: Record<string, unknown>, idKey: string): string {
    return rowKeys.get(item) ?? String(item[idKey]);
}

/** Keep an edited row's navigation key independent of its mutable source identity. */
export function replaceEntityRow(item: Record<string, unknown>, next: Record<string, unknown>) {
    const key = rowKeys.get(item);
    if (key !== undefined) rowKeys.set(next, key);
    const original = rowBaselines.get(item);
    if (original) rowBaselines.set(next, original);
    return next;
}

export function entityRowKeys(items: readonly Record<string, unknown>[], idKey: string) {
    const reserved = new Set(
        items.flatMap((item) => {
            const key = rowKeys.get(item);
            return key === undefined ? [] : [key];
        }),
    );
    const byId = new Map<string, Record<string, unknown>>();
    for (const item of items) {
        const existing = rowKeys.get(item);
        let key = existing ?? String(item[idKey]);
        if (key === 'draft' || byId.has(key) || (existing === undefined && reserved.has(key))) {
            do {
                key = '@row-' + ++nextRowId;
            } while (byId.has(key) || reserved.has(key));
        }
        rowKeys.set(item, key);
        byId.set(key, item);
    }
    return byId;
}

export function indexEntityRows(
    items: Record<string, unknown>[],
    saved: Record<string, unknown>[],
    idKey: string,
) {
    const originalById = entityRowKeys(saved, idKey);
    const currentById = entityRowKeys(items, idKey);
    const savedById = new Map<string, Record<string, unknown>>();
    const unmatched = new Map(originalById);
    const originalKeys = new Map([...originalById].map(([key, item]) => [item, key]));
    const originalHashes = new Map(
        [...originalById].map(([key, item]) => [String(item[idKey]), key]),
    );
    function match(
        workingKey: string,
        item: Record<string, unknown>,
        savedKey: string | undefined,
    ) {
        const original = savedKey === undefined ? undefined : unmatched.get(savedKey);
        if (!original) return;
        savedById.set(workingKey, original);
        rowBaselines.set(item, original);
        unmatched.delete(savedKey!);
    }
    for (const [key, item] of currentById) {
        const prior = rowBaselines.get(item);
        if (prior) match(key, item, originalKeys.get(prior));
    }
    for (const [key, item] of currentById) {
        if (savedById.has(key)) continue;
        const hashKey = originalHashes.get(String(item[idKey]));
        const savedItem = hashKey === undefined ? undefined : unmatched.get(hashKey);
        // After a commit, edited hashes can swap positions in the newly parsed originals.
        if (hashKey !== key && savedItem && sameValue(item, savedItem)) match(key, item, hashKey);
    }
    for (const [key, item] of currentById) {
        if (!savedById.has(key)) match(key, item, key);
    }
    for (const [key, item] of currentById) {
        if (!savedById.has(key)) match(key, item, originalHashes.get(String(item[idKey])));
    }
    const rows: EntityRow[] = [
        ...[...currentById].map(([key, item]) => ({
            key,
            item,
            deleted: false,
            old: savedById.get(key),
        })),
        ...[...unmatched].map(([key, item]) => ({ key, item, deleted: true, old: item })),
    ];
    for (const [key, item] of unmatched) savedById.set(key, item);
    return { currentById, savedById, rows };
}

export interface EntityFormSession {
    baseline?: string | null;
    selected: string | null;
    token: number;
}

export function selectEntityFormSession(
    session: EntityFormSession,
    selected: string | null,
): EntityFormSession {
    return session.selected === selected
        ? session
        : { selected, baseline: selected, token: session.token + 1 };
}

export function followEntityIdentity(
    session: EntityFormSession,
    selected: string,
): EntityFormSession {
    return { ...session, selected };
}

export function hasDraftIdentity(spec: EntitySpec, value: Record<string, unknown>): boolean {
    const key = identityKey(spec);
    const identity = value[key];
    const hashField = spec.fields.find((field) => field.key === key && field.kind === 'hash');
    const validIdentity = hashField
        ? typeof identity === 'number' && Number.isFinite(identity)
        : typeof identity === 'string' && identity.trim().length > 0;
    return validIdentity && typeof value.Name === 'string' && value.Name.trim().length > 0;
}

export function numericDefault(field: FieldSpec, array = false): number {
    const c = array ? (field.items ?? {}) : field;
    const low = c.min ?? (c.exclusiveMin === undefined ? 0 : c.exclusiveMin + 0.1);
    return Math.min(c.max ?? Infinity, Math.max(low, 1));
}
export function fieldDefault(field: FieldSpec): unknown {
    if (field.kind === 'enum') return field.values?.[0]?.value ?? '';
    if (field.kind === 'object' || field.kind === 'objectArray') {
        const object = () =>
            Object.fromEntries(
                (field.entity?.fields ?? [])
                    .filter((f) => f.required)
                    .map((f) => [f.key, fieldDefault(f)]),
            );
        return field.kind === 'object'
            ? object()
            : Array.from({ length: field.minItems ?? 0 }, object);
    }
    if (field.kind === 'string' || field.kind === 'localeRef') return 'New item';
    if (field.kind === 'numberArray' || field.kind === 'intArray')
        return Array.from({ length: field.minItems ?? 0 }, () => numericDefault(field, true));
    if (field.kind === 'curve') return { Values: [] };
    return numericDefault(field);
}
export function updateNestedField(
    value: Record<string, unknown>,
    path: string,
    next: unknown,
): Record<string, unknown> {
    const [key, ...rest] = path.split('.');
    if (!key) return value;
    const result = { ...value };
    if (!rest.length) {
        if (next === undefined) delete result[key];
        else result[key] = structuredClone(next);
    } else if (Array.isArray(value[key])) {
        const [index, ...tail] = rest;
        const array = [...value[key]];
        const row = array[Number(index)];
        if (tail.length && isRecord(row))
            array[Number(index)] = updateNestedField(row, tail.join('.'), next);
        else if (next === undefined) array.splice(Number(index), 1);
        else array[Number(index)] = structuredClone(next);
        result[key] = array;
    } else {
        result[key] = updateNestedField(
            isRecord(value[key]) ? value[key] : {},
            rest.join('.'),
            next,
        );
    }
    return result;
}
/** Match reorderable nested rows by their registry identity when each side has one match. */
export function savedNestedRow(
    rows: readonly unknown[],
    saved: readonly unknown[],
    row: Record<string, unknown>,
    key: string | undefined,
    index: number,
): Record<string, unknown> | undefined {
    if (!key) return isRecord(saved[index]) ? saved[index] : undefined;
    const matches = (entry: unknown): entry is Record<string, unknown> =>
        isRecord(entry) &&
        row[key] !== undefined &&
        identityValue(entry[key]) === identityValue(row[key]);
    if (rows.filter(matches).length !== 1) return undefined;
    const originals = saved.filter(matches);
    return originals.length === 1 ? originals[0] : undefined;
}

/**
 * The saved row a working row reverts to. When the row's identity (`key`, such as `Match`) was
 * edited, no saved row matches it any more; then the saved row at the same index is used, as long
 * as the row count is unchanged and no current row still claims that saved row's identity.
 * `fallback` tells the caller to name the restored row explicitly.
 */
export function savedRowMatch(
    rows: readonly unknown[],
    saved: readonly unknown[],
    row: Record<string, unknown>,
    key: string | undefined,
    index: number,
): { row: Record<string, unknown>; fallback: boolean } | undefined {
    const exact = savedNestedRow(rows, saved, row, key, index);
    if (exact) return { row: exact, fallback: false };
    if (!key || rows.length !== saved.length) return undefined;
    const candidate = saved[index];
    if (!isRecord(candidate)) return undefined;
    const claimed = rows.some(
        (entry) =>
            isRecord(entry) &&
            entry[key] !== undefined &&
            identityValue(entry[key]) === identityValue(candidate[key]),
    );
    return claimed ? undefined : { row: candidate, fallback: true };
}

export function updateParallelArrays(
    row: Record<string, unknown>,
    fields: readonly FieldSpec[],
    key: string,
    values: number[],
    removedIndex?: number,
): Record<string, unknown> {
    const next = { ...row, [key]: values };
    const previous = row[key];
    if (removedIndex === undefined && Array.isArray(previous) && previous.length === values.length)
        return next;
    for (const field of fields) {
        const parallel = row[field.key];
        if (field.lengthOf !== key || !Array.isArray(parallel)) continue;
        const remaining = [...parallel];
        if (removedIndex !== undefined) remaining.splice(removedIndex, 1);
        next[field.key] = values.map((value, index) => remaining[index] ?? value);
    }
    return next;
}

export function createItemDraft(
    spec: EntitySpec,
    _items: Record<string, unknown>[],
    copy?: Record<string, unknown>,
) {
    const value = copy
        ? structuredClone(copy)
        : Object.fromEntries(
              spec.fields
                  .filter((f) => f.required)
                  .map((f) => [f.key, f.itemRef && f.kind === 'intArray' ? [] : fieldDefault(f)]),
          );
    value[identityKey(spec)] = '';
    value.Name = '';
    return value;
}
export interface ChangeTarget {
    stat: string;
    tab: string;
    itemKey?: string;
    field: string;
}
export interface EditorChange extends ChangeTarget {
    id: string;
    file: string;
    item?: string;
    before: unknown;
    after: unknown;
    kind: 'added' | 'modified' | 'deleted';
    affectedStats?: string[];
}
export function collectChanges(
    originals: Record<string, string>,
    values: Record<string, unknown>,
    parsedOriginals?: Record<string, unknown>,
): EditorChange[] {
    const changes: EditorChange[] = [];
    function add(
        file: string,
        stat: string,
        tab: string,
        field: string,
        before: unknown,
        after: unknown,
        itemKey?: string,
        item?: string,
    ) {
        if (sameValue(before, after)) return;
        changes.push({
            id: `${file}:${stat}:${tab}:${itemKey ?? ''}:${field}`,
            file,
            stat,
            tab,
            field,
            before,
            after,
            kind: before === undefined ? 'added' : after === undefined ? 'deleted' : 'modified',
            ...(itemKey === undefined ? {} : { itemKey }),
            ...(item === undefined ? {} : { item }),
        });
    }
    function localeLeaves(
        file: string,
        stat: string,
        before: unknown,
        after: unknown,
        path: string,
    ) {
        if (isRecord(before) || isRecord(after)) {
            const a = isRecord(before) ? before : {},
                b = isRecord(after) ? after : {};
            for (const key of new Set([...Object.keys(a), ...Object.keys(b)]))
                localeLeaves(file, stat, a[key], b[key], `${path}.${key}`);
        } else add(file, stat, 'Text', path, before, after);
    }
    function fieldChanges(
        file: string,
        stat: string,
        tab: string,
        spec: FieldSpec,
        before: unknown,
        after: unknown,
        path: string,
        itemKey?: string,
        item?: string,
    ) {
        if (sameValue(before, after)) return;
        if (spec.entity && spec.kind === 'object' && isRecord(before) && isRecord(after)) {
            for (const field of spec.entity.fields)
                fieldChanges(
                    file,
                    stat,
                    tab,
                    field,
                    before[field.key],
                    after[field.key],
                    `${path}.${field.key}`,
                    itemKey,
                    item,
                );
        } else if (
            spec.entity &&
            spec.kind === 'objectArray' &&
            Array.isArray(before) &&
            Array.isArray(after) &&
            before.length === after.length &&
            before.every((row, index) => {
                const next = after[index];
                const key = spec.entity!.uniqueKey;
                return !key || (isRecord(row) && isRecord(next) && sameValue(row[key], next[key]));
            })
        ) {
            before.forEach((old, index) => {
                const next = after[index];
                if (isRecord(old) && isRecord(next)) {
                    for (const field of spec.entity!.fields)
                        fieldChanges(
                            file,
                            stat,
                            tab,
                            field,
                            old[field.key],
                            next[field.key],
                            `${path}.${index}.${field.key}`,
                            itemKey,
                            item,
                        );
                } else add(file, stat, tab, `${path}.${index}`, old, next, itemKey, item);
            });
        } else add(file, stat, tab, path, before, after, itemKey, item);
    }
    for (const [file, value] of Object.entries(values)) {
        const saved: unknown = parsedOriginals
            ? parsedOriginals[file]
            : JSON.parse(originals[file] ?? '{}');
        if (!isRecord(value) || !isRecord(saved)) continue;
        if (file === LOCALE_FILE) {
            for (const key of new Set([...Object.keys(saved), ...Object.keys(value)])) {
                const ownSection =
                    key === movementSpec.name || statRegistry.some((spec) => spec.name === key);
                const consumers = ownSection ? [] : sharedLocaleConsumers(key);
                const start = changes.length;
                localeLeaves(
                    file,
                    ownSection ? key : (consumers[0]?.name ?? statRegistry[0]!.name),
                    saved[key],
                    value[key],
                    key,
                );
                if (!ownSection)
                    for (const change of changes.slice(start)) {
                        change.item = 'Shared locale';
                        change.affectedStats = consumers.map((spec) => spec.name);
                    }
            }
            continue;
        }
        const movement = file === MOVEMENT_FILE;
        const spec = movement ? movementSpec : statRegistry.find((s) => s.name === value.Name);
        if (!spec) continue;
        const a = movement ? saved : isRecord(saved.Fields) ? saved.Fields : {};
        const b = movement ? value : isRecord(value.Fields) ? value.Fields : {};
        for (const field of spec.fields)
            fieldChanges(file, spec.name, 'Fields', field, a[field.key], b[field.key], field.key);
        for (const [tab, entity] of Object.entries(spec.collections)) {
            const key = identityKey(entity);
            const oldItems = (Array.isArray(saved[tab]) ? saved[tab] : []).filter(isRecord);
            const newItems = (Array.isArray(value[tab]) ? value[tab] : []).filter(isRecord);
            const { currentById: newMap, savedById: oldMap } = indexEntityRows(
                newItems,
                oldItems,
                key,
            );
            for (const id of new Set([...oldMap.keys(), ...newMap.keys()])) {
                const old = oldMap.get(id),
                    next = newMap.get(id),
                    name = String(next?.Name ?? old?.Name ?? id);
                if (!old || !next) add(file, spec.name, tab, '', old, next, id, name);
                else
                    for (const field of entity.fields)
                        fieldChanges(
                            file,
                            spec.name,
                            tab,
                            field,
                            old[field.key],
                            next[field.key],
                            field.key,
                            id,
                            name,
                        );
            }
        }
    }
    return changes;
}
/** Stats whose text uses a top-level shared locale ID such as `ChargeBasedScaling`. */
export function sharedLocaleConsumers(key: string) {
    return statRegistry.filter((spec) =>
        [
            ...localeFields(
                Object.values(spec.collections).some((entity) => entity.role === 'ability'),
            ),
            ...spec.fields.filter((f) => f.kind === 'localeRef'),
        ].some((field) => localeId(spec.name, field.key) === key),
    );
}

/**
 * Maps a core validation path (`stats[3].Abilities[16].Name`, `movement.Rules.WalkSpeed`,
 * `locale.Melee.BaseStatTooltip`) to the editor location that holds the value. `field` may
 * point below the deepest rendered control; navigation falls back to its closest ancestor.
 */
export function issueTarget(
    path: string,
    sources: { stats: readonly unknown[]; movement: unknown },
): ChangeTarget | undefined {
    const [root, ...parts] = path.replace(/\[(\d+)\]/g, '.$1').split('.');
    if (root === 'locale') {
        const section = parts[0];
        if (!section) return undefined;
        const own =
            section === movementSpec.name || statRegistry.some((spec) => spec.name === section);
        const stat = own ? section : sharedLocaleConsumers(section)[0]?.name;
        return stat ? { stat, tab: 'Text', field: parts.join('.') } : undefined;
    }
    let source: unknown, rest: string[];
    if (root === 'stats') {
        source = sources.stats[Number(parts[0])];
        rest = parts.slice(1);
    } else if (root === 'movement') {
        source = sources.movement;
        rest = parts;
    } else return undefined;
    if (!isRecord(source)) return undefined;
    const movement = root === 'movement';
    const spec = movement ? movementSpec : statRegistry.find((s) => s.name === source.Name);
    if (!spec) return undefined;
    const [head, index, ...below] = rest;
    const collections: Readonly<Record<string, EntitySpec>> = spec.collections;
    const entity = head === undefined ? undefined : collections[head];
    if (head !== undefined && entity) {
        const items = source[head];
        const item = Array.isArray(items) ? items[Number(index)] : undefined;
        if (Array.isArray(items)) entityRowKeys(items.filter(isRecord), identityKey(entity));
        return isRecord(item)
            ? {
                  stat: spec.name,
                  tab: head,
                  itemKey: entityRowKey(item, identityKey(entity)),
                  field: below.join('.'),
              }
            : { stat: spec.name, tab: head, field: '' };
    }
    const fieldPath = movement ? rest : head === 'Fields' ? rest.slice(1) : [];
    return { stat: spec.name, tab: 'Fields', field: fieldPath.join('.') };
}

export function adjacentChange(
    changes: EditorChange[],
    current: string | undefined,
    direction: number,
): EditorChange | undefined {
    if (!changes.length) return undefined;
    const index = current ? changes.findIndex((c) => c.id === current) : -1;
    return changes[
        ((index < 0 ? (direction > 0 ? -1 : 0) : index) + direction + changes.length) %
            changes.length
    ];
}

export function changeAffectsStat(change: EditorChange, stat: string): boolean {
    return change.stat === stat || !!change.affectedStats?.includes(stat);
}
