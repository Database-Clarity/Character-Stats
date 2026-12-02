import {
    identityValue,
    isRecord,
    movementSpec,
    statRegistry,
    validateEntity,
    validateField,
    type FieldSpec,
    type EntitySpec,
} from '../../core';
import { identityKey } from './editing';
import { LOCALE_FILE, MOVEMENT_FILE } from './paths';

/** A key in an object, or one entity of an identity-keyed array. */
export type PathSegment = string | { id: string; key: string };

export interface MergeConflict {
    /** Stable per file + location. */
    id: string;
    file: string;
    /** Empty for a whole-file conflict. Absent values are `undefined`. */
    path: PathSegment[];
    base: unknown;
    ours: unknown;
    theirs: unknown;
    /** A conflict on parallel columns. The path names the row identity column. */
    columns?: string[];
}

export type Resolution = 'ours' | 'theirs';

export interface MergeResult {
    /** The merged value; each conflict holds our value until it is resolved. */
    value: unknown;
    conflicts: MergeConflict[];
}

/** Identity field of the entity array at `path`, or undefined to merge the array as one value. */
export type IdentityAt = (path: readonly PathSegment[]) => string | undefined;
interface MergeRegistry {
    orderedAt?(path: readonly PathSegment[]): boolean;
    validAt?(path: readonly PathSegment[], value: unknown): boolean;
}

/** JSON-pointer-style escaping, plus the characters that delimit entity segments. */
const ESCAPED = '~/[]=';
const escapeText = (text: string) =>
    text.replace(/[~/[\]=]/g, (character) => `~${ESCAPED.indexOf(character)}`);
const segmentText = (segment: PathSegment) =>
    typeof segment === 'string'
        ? escapeText(segment)
        : `[${escapeText(segment.key)}=${escapeText(segment.id)}]`;
export const conflictId = (file: string, path: readonly PathSegment[]) =>
    `${file}#/${path.map(segmentText).join('/')}`;

function identities(items: readonly unknown[], key: string): string[] | undefined {
    const ids: string[] = [];
    for (const item of items) {
        if (!isRecord(item) || item[key] === undefined || item[key] === null) return undefined;
        ids.push(identityValue(item[key]));
    }
    return new Set(ids).size === ids.length ? ids : undefined;
}

const keep = (ids: readonly string[], other: readonly string[]) =>
    ids.filter((id) => other.includes(id));
const reordered = (side: readonly string[], base: readonly string[]) =>
    keep(side, base).join('\0') !== keep(base, side).join('\0');

function sameValue(a: unknown, b: unknown): boolean {
    if (a === b || Object.is(a, b)) return true;
    if (Array.isArray(a) && Array.isArray(b))
        return a.length === b.length && a.every((value, index) => sameValue(value, b[index]));
    if (!isRecord(a) || !isRecord(b)) return false;
    const keys = Object.keys(a);
    return (
        keys.length === Object.keys(b).length &&
        keys.every((key) => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
    );
}

function pickColumns(entity: Record<string, unknown>, columns: readonly string[]) {
    return Object.fromEntries(
        columns.filter((key) => Object.hasOwn(entity, key)).map((key) => [key, entity[key]]),
    );
}

function mergeOrder(
    base: readonly string[],
    ours: readonly string[],
    theirs: readonly string[],
    ids: readonly string[],
): string[] | undefined {
    const positions = [base, ours, theirs].map(
        (side) => new Map(side.map((id, index) => [id, index])),
    );
    function precedes(side: number, a: string, b: string): boolean | undefined {
        const first = positions[side]?.get(a);
        const second = positions[side]?.get(b);
        return first === undefined || second === undefined ? undefined : first < second;
    }
    // Removing a row while the other side moves that row is an overlapping structural edit.
    for (const id of base) {
        if (ours.includes(id) === theirs.includes(id)) continue;
        const side = ours.includes(id) ? 1 : 2;
        if (
            base.some((other) => {
                const after = precedes(side, id, other);
                return after !== undefined && after !== precedes(0, id, other);
            })
        )
            return undefined;
    }

    const after = new Map(ids.map((id) => [id, new Set<string>()]));
    for (const [index, a] of ids.entries()) {
        for (const b of ids.slice(index + 1)) {
            const before = precedes(0, a, b);
            const local = precedes(1, a, b);
            const remote = precedes(2, a, b);
            if (
                before === undefined &&
                local !== undefined &&
                remote !== undefined &&
                local !== remote
            )
                return undefined;
            const first = local === undefined || local === before ? (remote ?? before) : local;
            if (first === true) after.get(b)!.add(a);
            if (first === false) after.get(a)!.add(b);
        }
    }
    const sorted: string[] = [];
    while (after.size) {
        // An ordered collection needs a single precedence when both sides make changes.
        const ready = [...after].filter(([, predecessors]) => !predecessors.size);
        if (ready.length !== 1) return undefined;
        const id = ready[0]![0];
        sorted.push(id);
        after.delete(id);
        for (const predecessors of after.values()) predecessors.delete(id);
    }

    return sorted;
}

/**
 * Three-way merge of JSON values at path level. Non-overlapping changes apply, identical changes
 * collapse, and a path changed differently on both sides is a conflict. Entity arrays merge per
 * entity; every other array and scalar merges as one value.
 */
export function mergeJson(
    file: string,
    base: unknown,
    ours: unknown,
    theirs: unknown,
    identityAt: IdentityAt = () => undefined,
    registry: MergeRegistry = {},
): MergeResult {
    const conflicts: MergeConflict[] = [];
    function node(b: unknown, o: unknown, t: unknown, path: PathSegment[]): unknown {
        if (sameValue(o, t)) return o;
        if (sameValue(b, o)) return t;
        if (sameValue(b, t)) return o;
        const checkpoint = conflicts.length;
        let merged: unknown;
        if (isRecord(o) && isRecord(t) && isRecord(b)) {
            const result: Record<string, unknown> = {};
            for (const key of new Set([...Object.keys(t), ...Object.keys(o)])) {
                const child = node(b[key], o[key], t[key], [...path, key]);
                if (child !== undefined) result[key] = child;
            }
            merged = result;
        } else if (Array.isArray(o) && Array.isArray(t) && Array.isArray(b)) {
            const key = identityAt(path);
            if (key !== undefined) merged = mergeEntities(b, o, t, key, path);
        }
        const { validAt } = registry;
        if (
            merged !== undefined &&
            (!validAt || validAt(path, merged) || !validAt(path, o) || !validAt(path, t))
        )
            return merged;
        conflicts.length = checkpoint;
        conflicts.push({ id: conflictId(file, path), file, path, base: b, ours: o, theirs: t });
        return o;
    }
    function mergeEntities(
        b: unknown[],
        o: unknown[],
        t: unknown[],
        key: string,
        path: PathSegment[],
    ): unknown[] | undefined {
        const ids = { b: identities(b, key), o: identities(o, key), t: identities(t, key) };
        if (!ids.b || !ids.o || !ids.t) return undefined;
        const byId = (items: unknown[], list: string[]) =>
            new Map(list.map((id, index) => [id, items[index]]));
        const maps = { b: byId(b, ids.b), o: byId(o, ids.o), t: byId(t, ids.t) };
        const ordered = registry.orderedAt?.(path);
        // A row conflict alone cannot restore its precedence or account for a changed identity.
        if (
            ordered &&
            ids.b.some((id) => {
                if (maps.o.has(id) === maps.t.has(id)) return false;
                const retained = maps.o.has(id) ? maps.o.get(id) : maps.t.get(id);
                return !sameValue(maps.b.get(id), retained);
            })
        )
            return undefined;
        // Our order wins only when we alone reordered; otherwise follow the remote order.
        const oursFirst = reordered(ids.o, ids.b) && !reordered(ids.t, ids.b);
        const order = oursFirst ? [...ids.o, ...ids.t] : [...ids.t, ...ids.o];
        const sequence = ordered ? mergeOrder(ids.b, ids.o, ids.t, [...new Set(order)]) : order;
        if (!sequence) return undefined;
        const merged: unknown[] = [];
        for (const id of new Set(sequence)) {
            const value = node(maps.b.get(id), maps.o.get(id), maps.t.get(id), [
                ...path,
                { id, key },
            ]);
            if (value !== undefined) merged.push(value);
        }
        return merged;
    }
    const value = node(base, ours, theirs, []);
    return { value, conflicts };
}

function findIndex(items: unknown[], segment: { id: string; key: string }): number {
    return items.findIndex(
        (item) => isRecord(item) && identityValue(item[segment.key]) === segment.id,
    );
}

/** Returns `root` with the value at `path` replaced; `undefined` removes it. Pure. */
export function setAtPath(root: unknown, path: readonly PathSegment[], value: unknown): unknown {
    const [head, ...rest] = path;
    if (head === undefined) return value;
    if (typeof head === 'string') {
        const object: Record<string, unknown> = isRecord(root) ? { ...root } : {};
        const next = setAtPath(object[head], rest, value);
        if (next === undefined) delete object[head];
        else object[head] = next;
        return object;
    }
    const items = Array.isArray(root) ? [...root] : [];
    const index = findIndex(items, head);
    const next = setAtPath(index < 0 ? undefined : items[index], rest, value);
    if (next === undefined) {
        if (index >= 0) items.splice(index, 1);
    } else if (index < 0) items.push(next);
    else items[index] = next;
    return items;
}

/** The value at `path` in `root`, or undefined when any step is missing. Pure. */
export function getAtPath(root: unknown, path: readonly PathSegment[]): unknown {
    let current = root;
    for (const segment of path) {
        if (typeof segment === 'string') {
            if (!isRecord(current)) return undefined;
            current = current[segment];
        } else {
            if (!Array.isArray(current)) return undefined;
            current = current[findIndex(current, segment)];
        }
    }
    return current;
}

/** True when the working value at the conflict's path is no longer the one captured at merge. */
export function workingConflictValue(root: unknown, conflict: MergeConflict): unknown {
    if (!conflict.columns) return getAtPath(root, conflict.path);
    const parent = getAtPath(root, conflict.path.slice(0, -1));
    return isRecord(parent) ? pickColumns(parent, conflict.columns) : undefined;
}

export const editedSinceMerge = (root: unknown, conflict: MergeConflict) =>
    !sameValue(workingConflictValue(root, conflict), conflict.ours);

/**
 * Applies the author's choice for one conflict to the current file value. A path edited after the
 * merge counts as resolved "mine": the newer edit is never overwritten.
 */
export function resolveConflict(
    root: unknown,
    conflict: MergeConflict,
    choice: Resolution,
): unknown {
    if (choice === 'ours' || editedSinceMerge(root, conflict)) return root;
    if (conflict.columns && isRecord(conflict.theirs)) {
        const parent = conflict.path.slice(0, -1);
        const replacement = { ...(getAtPath(root, parent) as Record<string, unknown>) };
        for (const key of conflict.columns) delete replacement[key];
        return setAtPath(root, parent, {
            ...replacement,
            ...pickColumns(conflict.theirs, conflict.columns),
        });
    }
    return setAtPath(root, conflict.path, conflict.theirs);
}

/** Entity identity per collection key for a file, from the registry. */
function collectionsFor(file: string, value: unknown): Readonly<Record<string, EntitySpec>> {
    if (file === LOCALE_FILE) return {};
    const spec =
        file === MOVEMENT_FILE
            ? movementSpec
            : isRecord(value)
              ? statRegistry.find((candidate) => candidate.name === value.Name)
              : undefined;
    return spec?.collections ?? {};
}

function collectionLocation(
    collections: Readonly<Record<string, EntitySpec>>,
    path: readonly PathSegment[],
) {
    const [collection, ...rest] = path;
    if (typeof collection !== 'string') return undefined;
    let entity = collections[collection];
    let field: FieldSpec | undefined;
    let fields = entity?.fields;
    for (const segment of rest) {
        if (typeof segment !== 'string') {
            field = undefined;
            continue;
        }
        field = fields?.find((candidate) => candidate.key === segment);
        if (!field) return undefined;
        entity = field.entity;
        fields = entity?.fields;
    }
    return { entity, field };
}

export function identityResolver(file: string, value: unknown): IdentityAt {
    const collections = collectionsFor(file, value);
    return (path) => {
        const entity = collectionLocation(collections, path)?.entity;
        if (!entity) return undefined;
        return path.length === 1 ? identityKey(entity) : entity.uniqueKey;
    };
}

/** Merges one tracked file using registry identities. `base` is the value as last loaded. */
export function mergeFile(
    file: string,
    base: unknown,
    ours: unknown,
    theirs: unknown,
): MergeResult {
    const named = isRecord(theirs) ? theirs : ours;
    const collections = collectionsFor(file, named);
    return mergeJson(file, base, ours, theirs, identityResolver(file, named), {
        orderedAt: (path) => collectionLocation(collections, path)?.entity?.orderSensitive === true,
        validAt: (path, value) => {
            const location = collectionLocation(collections, path);
            if (!location) return true;
            const { field, entity } = location;
            const issues = field
                ? validateField(field, value)
                : entity && typeof path.at(-1) === 'object'
                  ? validateEntity(entity, value)
                  : [];
            return !issues.some((issue) => issue.severity === 'error');
        },
    });
}

/** True when every dirty file already matches the remote text, e.g. our earlier save landed. */
export function alreadyOnRemote(
    dirty: readonly string[],
    ours: Readonly<Record<string, string>>,
    remote: Readonly<Record<string, string>>,
): boolean {
    return dirty.length > 0 && dirty.every((path) => ours[path] === remote[path]);
}
