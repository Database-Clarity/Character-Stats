import type { FieldSpec, NumericConstraints } from '../../core';

/**
 * One table drives every editable leaf: whether it is unset, inherited, zero, a stored number or
 * an invalid draft decides the placeholder, the clear (×) slot and the meta line. Emptiness is
 * always `=== undefined`, never truthiness, because zero is a real value in the data.
 */

/** A complete decimal token: `-0`, `.5`, `1.`, `1e-3`. Partial input such as `-`, `.` or `1e` is not. */
const NUMBER_TOKEN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

export type NumericCommit = { kind: 'value'; value: number | undefined } | { kind: 'draft' };

/** True when the field must hold a value whenever it is shown. */
export const isRequiredLeaf = (spec: Pick<FieldSpec, 'required' | 'onlyWhen'>): boolean =>
    !!(spec.required || (spec.onlyWhen && !spec.onlyWhen.optional));

/**
 * Turns raw input text into a store update. `''` unsets an optional field and is a draft on a
 * required one; partial or browser-rejected input (`badInput`) is a draft that never reaches the
 * store. It never calls `Number('')`, which would silently turn blank into 0.
 */
export function commitNumeric(
    raw: string,
    spec: Pick<FieldSpec, 'required' | 'onlyWhen'>,
    badInput = false,
): NumericCommit {
    if (badInput) return { kind: 'draft' };
    const text = raw.trim();
    if (text === '')
        return isRequiredLeaf(spec) ? { kind: 'draft' } : { kind: 'value', value: undefined };
    if (!NUMBER_TOKEN.test(text)) return { kind: 'draft' };
    const value = Number(text);
    if (!Number.isFinite(value)) return { kind: 'draft' };
    return { kind: 'value', value: Object.is(value, -0) ? 0 : value };
}

/**
 * The on-screen keyboard for a numeric field. Only non-negative fields get the `decimal`/`numeric`
 * keypads; iOS's decimal keypad has no minus key, so signed fields omit `inputmode`.
 */
export function numericInputMode(
    constraints: NumericConstraints | undefined,
    integer: boolean,
): 'numeric' | 'decimal' | undefined {
    const low = constraints?.min ?? constraints?.exclusiveMin;
    if (low === undefined || low < 0) return undefined;
    return integer ? 'numeric' : 'decimal';
}

export interface LeafState {
    /**
     * Text shown in an empty input, or `''`. An inherited value is the bare number: the input's
     * reserved clear slot shows `=` while it is inherited (and × once a value is set).
     */
    placeholder: string;
    /** The clear (×) button is visible: the field is optional and holds a value (0 included). */
    clearable: boolean;
    /** Inherited value used for stepping from an empty input. */
    inherited?: number;
    /** Muted meta-line text at rest, and the accessible description of an empty input. */
    note: string;
}

const formatValue = (value: unknown) =>
    typeof value === 'number' ? String(value) : JSON.stringify(value);

/**
 * The resting meta-line text under a field label: the source key only when it differs from the
 * label (`Hash` under "Manifest hash"), plus `optional`. A label that is the key (`Name`, `Notes`)
 * is never printed twice, so a required one rests on an empty (still reserved) meta line. The dot
 * is tied to `optional` with a non-breaking space, so a wrapped line never ends on the dot.
 */
export function keyNote(spec: Pick<FieldSpec, 'key' | 'label'>, optional = false): string {
    return [
        spec.label !== undefined && spec.label !== spec.key ? spec.key : '',
        optional ? 'optional' : '',
    ]
        .filter(Boolean)
        .join(' · ');
}

/**
 * Derives the placeholder, clear slot and resting meta text of one leaf from its spec and
 * siblings. `siblingSpecs` are the other fields of the same object (for `fallbackTo` labels and
 * the "no effect" wording of an optional fallback source).
 */
export function leafState(
    spec: FieldSpec,
    value: unknown,
    siblings: Record<string, unknown>,
    siblingSpecs: readonly FieldSpec[] = [],
): LeafState {
    const required = isRequiredLeaf(spec);
    if (value !== undefined) return { placeholder: '', clearable: !required, note: keyNote(spec) };
    if (required) return { placeholder: 'Required', clearable: false, note: keyNote(spec) };
    const note = keyNote(spec, true);
    if (spec.fallbackTo !== undefined) {
        const source = siblings[spec.fallbackTo];
        const sourceSpec = siblingSpecs.find((field) => field.key === spec.fallbackTo);
        const sourceLabel = sourceSpec?.label ?? spec.fallbackTo;
        if (typeof source === 'number' && Number.isFinite(source))
            return {
                placeholder: formatValue(source),
                clearable: false,
                inherited: source,
                note: `Uses ${sourceLabel}`,
            };
    }
    if (spec.itemRef)
        return {
            placeholder: spec.unsetLabel ?? `Any ${(spec.label ?? spec.key).toLowerCase()}`,
            clearable: false,
            note,
        };
    // An optional fallback source (PvE in a rule that allows PvP-only values) means "no effect".
    const isFallbackSource = siblingSpecs.some((field) => field.fallbackTo === spec.key);
    return {
        placeholder: '—',
        clearable: false,
        note: isFallbackSource ? `No ${spec.label ?? spec.key} effect` : note,
    };
}

/** Meta-line message for a numeric input holding text that cannot be stored. */
export function draftMessage(previous: unknown): string {
    return previous === undefined || previous === ''
        ? 'Enter a number · Esc restores the empty value'
        : `Enter a number · Esc restores ${formatValue(previous)}`;
}

/**
 * Next array after removing one element. Removing the last element of an optional array unsets
 * it (never `[]`, which fails `minItems`); required arrays keep at least `minItems` elements.
 */
export function removeArrayElement<T>(
    spec: Pick<FieldSpec, 'required' | 'minItems'>,
    array: readonly T[],
    index: number,
): T[] | undefined {
    if (!canRemoveArrayElement(spec, array.length)) return [...array];
    const next = array.filter((_, i) => i !== index);
    return !spec.required && next.length === 0 ? undefined : next;
}

export function canRemoveArrayElement(
    spec: Pick<FieldSpec, 'required' | 'minItems'>,
    length: number,
): boolean {
    return !spec.required || length > (spec.minItems ?? 0);
}
