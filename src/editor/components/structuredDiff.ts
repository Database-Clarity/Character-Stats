import { identityValue, isRecord, type FieldSpec } from '../../core';
import { sameValue } from '../state/editing';
import { singular } from './textFormat';

export type StructuredChangeKind = 'index' | 'segment' | 'row';

export interface StructuredChange {
    label: string;
    before: unknown;
    after: unknown;
}

export interface StructuredDiff {
    kind: StructuredChangeKind;
    formatChange?: string;
    changes: StructuredChange[];
}

interface Collection {
    kind: StructuredChangeKind;
    values: unknown[];
}

function collection(value: unknown): Collection | undefined {
    if (Array.isArray(value)) return { kind: 'index', values: value };
    if (!isRecord(value)) return undefined;
    if (Array.isArray(value.Values)) return { kind: 'index', values: value.Values };
    if (Array.isArray(value.Segments)) return { kind: 'segment', values: value.Segments };
    return undefined;
}

const equal = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

const ARROW = String.fromCharCode(0x2192);

/** Property-level changes inside one segment, or the whole segment when its shape changed. */
function segmentChanges(index: number, before: unknown, after: unknown): StructuredChange[] {
    const label = `Segment ${index + 1}`;
    if (!isRecord(before) || !isRecord(after) || before.Type !== after.Type)
        return [{ label, before, after }];
    const changes: StructuredChange[] = [];
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (equal(before[key], after[key])) continue;
        const old = before[key];
        const next = after[key];
        if (key === 'Points' && Array.isArray(old) && Array.isArray(next)) {
            for (let point = 0; point < Math.max(old.length, next.length); point++) {
                const a: unknown = old[point];
                const b: unknown = next[point];
                if (equal(a, b)) continue;
                if (Array.isArray(a) && Array.isArray(b))
                    (['x', 'y'] as const).forEach((axis, i) => {
                        if (!equal(a[i], b[i]))
                            changes.push({
                                label: `${label} · Point ${point} ${axis}`,
                                before: a[i],
                                after: b[i],
                            });
                    });
                else changes.push({ label: `${label} · Point ${point}`, before: a, after: b });
            }
        } else changes.push({ label: `${label} · ${key}`, before: old, after: next });
    }
    return changes;
}

function fieldChanges(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    fields: readonly FieldSpec[],
    prefix = '',
): StructuredChange[] {
    return fields.flatMap((field) => {
        const old = before[field.key];
        const next = after[field.key];
        if (sameValue(old, next)) return [];
        const label = prefix + (field.label ?? field.key);
        const nested = field.kind === 'object' && objectChanges(old, next, field, label + ' · ');
        return nested && nested.changes.length
            ? nested.changes
            : [{ label, before: old, after: next }];
    });
}

function objectChanges(
    before: unknown,
    after: unknown,
    spec: FieldSpec,
    prefix?: string,
): StructuredDiff | undefined {
    if (
        !spec.entity ||
        (!isRecord(before) && before !== undefined) ||
        (!isRecord(after) && after !== undefined)
    )
        return undefined;
    return {
        kind: 'row',
        changes: fieldChanges(before ?? {}, after ?? {}, spec.entity.fields, prefix),
    };
}

function entityRows(before: unknown, after: unknown, spec: FieldSpec): StructuredDiff | undefined {
    const entity = spec.entity;
    const key = entity?.uniqueKey;
    if (!entity || !key || !Array.isArray(before) || !Array.isArray(after)) return undefined;
    function positions(list: unknown[]) {
        const rows = new Map<string, { value: Record<string, unknown>; position: number }>();
        for (const [index, value] of list.entries()) {
            if (!isRecord(value) || value[key!] === undefined) return undefined;
            const id = identityValue(value[key!]);
            if (rows.has(id)) return undefined;
            rows.set(id, { value, position: index + 1 });
        }
        return rows;
    }
    const previous = positions(before);
    const current = positions(after);
    if (!previous || !current) return undefined;
    const label = singular(spec.label ?? spec.key);
    const previousShared = [...previous.keys()].filter((id) => current.has(id));
    const currentShared = [...current.keys()].filter((id) => previous.has(id));
    const changes: StructuredChange[] = [];
    for (const id of new Set([...previous.keys(), ...current.keys()])) {
        const old = previous.get(id);
        const next = current.get(id);
        if (old && next) {
            if (previousShared.indexOf(id) !== currentShared.indexOf(id)) {
                changes.push({
                    label: `${label} ${old.position} position`,
                    before: old.position,
                    after: next.position,
                });
            }
            changes.push(
                ...fieldChanges(
                    old.value,
                    next.value,
                    entity.fields,
                    `${label} ${next.position} · `,
                ),
            );
        } else {
            changes.push({
                label: `${old ? 'Removed' : 'Added'} ${label.toLowerCase()} ${old?.position ?? next?.position}`,
                before: old?.value,
                after: next?.value,
            });
        }
    }
    return { kind: 'row', changes };
}

function referenceChanges(before: unknown, after: unknown): StructuredDiff | undefined {
    const previous = Array.isArray(before) ? before : [];
    const current = Array.isArray(after) ? after : [];
    const changes = [
        ...previous.flatMap((hash, index) =>
            current.includes(hash)
                ? []
                : [{ label: `Removed reference ${index + 1}`, before: hash, after: undefined }],
        ),
        ...current.flatMap((hash, index) =>
            previous.includes(hash)
                ? []
                : [{ label: `Added reference ${index + 1}`, before: undefined, after: hash }],
        ),
    ];
    return changes.length ? { kind: 'row', changes } : undefined;
}

export function structuredDiff(
    before: unknown,
    after: unknown,
    spec?: FieldSpec,
): StructuredDiff | undefined {
    const structured =
        spec?.kind === 'objectArray'
            ? entityRows(before, after, spec)
            : spec?.kind === 'object'
              ? objectChanges(before, after, spec)
              : spec?.itemRef && spec.uniqueItems
                ? referenceChanges(before, after)
                : undefined;
    if (structured?.changes.length) return structured;
    const previous = collection(before);
    const next = collection(after);
    if (!previous && !next) return undefined;

    const kind = next?.kind ?? previous!.kind;
    const changes: StructuredChange[] = [];
    for (const key of ['Round', 'Domain']) {
        const oldValue = isRecord(before) ? before[key] : undefined;
        const newValue = isRecord(after) ? after[key] : undefined;
        if (!equal(oldValue, newValue))
            changes.push({ label: key, before: oldValue, after: newValue });
    }
    if (previous && next && previous.kind !== next.kind) {
        const name = (k: StructuredChangeKind) => (k === 'segment' ? 'Segments' : 'Values');
        const noun = next.kind === 'segment' ? 'segment' : 'value';
        const count = `${next.values.length} ${next.values.length === 1 ? noun : `${noun}s`}`;
        return {
            kind,
            formatChange: `Converted ${name(previous.kind)} ${ARROW} ${name(next.kind)} (${count})`,
            changes,
        };
    }
    const beforeValues = previous?.values ?? [];
    const afterValues = next?.values ?? [];
    for (let index = 0; index < Math.max(beforeValues.length, afterValues.length); index++) {
        const oldValue = beforeValues[index];
        const newValue = afterValues[index];
        if (equal(oldValue, newValue)) continue;
        if (kind === 'segment' && index < beforeValues.length && index < afterValues.length)
            changes.push(...segmentChanges(index, oldValue, newValue));
        else
            changes.push({
                label:
                    kind === 'segment'
                        ? `Segment ${index + 1}`
                        : spec?.stackCounts
                          ? `Stack ${index + 1}`
                          : spec?.positionLabels
                            ? `Value ${spec.positionLabels[index] ?? index}`
                            : `${spec?.indexLabel ?? 'Index'} ${index}`,
                before: oldValue,
                after: newValue,
            });
    }
    return { kind, changes };
}

export function formatChangeValue(value: unknown, pretty = false): string {
    if (value === undefined) return '(not set)';
    return JSON.stringify(value, null, pretty ? 2 : undefined) ?? String(value);
}
