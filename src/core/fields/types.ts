import type { Domain } from '../curves';

export interface NumericConstraints {
    min?: number;
    max?: number;
    exclusiveMin?: number;
    exclusiveMax?: number;
}

/** A field definition shared by validation, export, schema generation and editor forms. */
export interface FieldSpec extends NumericConstraints {
    key: string;
    kind:
        | 'int'
        | 'number'
        | 'string'
        | 'hash'
        | 'numberArray'
        | 'intArray'
        | 'curve'
        | 'localeRef'
        | 'enum'
        | 'object'
        | 'objectArray';
    values?: readonly { value: string; description: string }[];
    entity?: EntitySpec;
    required?: boolean;
    description: string;
    /** Editor-only guidance for data authors; `description` stays the consumer-facing schema text. */
    help?: string;
    minItems?: number;
    maxItems?: number;
    uniqueItems?: boolean;
    lengthOf?: string;
    requires?: string;
    /**
     * This field is available only for the given sibling enum value, and required there unless
     * `optional` is set (then it may be omitted but is still invalid for other values).
     */
    onlyWhen?: { key: string; value: string; optional?: boolean };
    /**
     * When this optional field is omitted, consumers use the value of this sibling field instead
     * (for example `pvp` falls back to `pve`). Editors show the inherited value as a placeholder.
     */
    fallbackTo?: string;
    /** Renders the nested numeric activity values together. */
    activityValue?: boolean;
    /** Group rows by this child value instead of the complete object. */
    groupByValue?: string;
    /** Read this sibling to choose the Manifest definition table. */
    refTypeField?: string;
    items?: NumericConstraints & { integer?: boolean; precision?: number };
    domain?: Domain;
    firstValue?: number;
    minimumCurve?: string;
    precision?: number;
    round?: number;
    exported?: boolean;
    published?: boolean;
    warnIfZero?: boolean;
    label?: string;
    /** What the square of this scalar stands for, if texts may insert it as `SquaredPercent`. */
    squaredLabel?: string;
    multiline?: boolean;
    group?: string;
    itemRef?:
        | 'ability'
        | 'subclass'
        | 'super'
        | 'override'
        | 'sandboxPerk'
        | 'item'
        | 'itemCategory'
        | 'any';
    /** Editor-only: seldom needed. Row tables show it once it has a value, or on request. */
    rare?: boolean;
    /**
     * Editor-only: what an empty selector reads, instead of "Any {label}". The selector then also
     * shows its label, because the chosen value alone does not say how it restricts the row.
     */
    unsetLabel?: string;
    indexLabel?: string;
    /** Editor-only: names of an array's cells once it has all of them, such as "at 0" and "at 100". */
    positionLabels?: readonly string[];
    stackCounts?: boolean;
    integerWhen?: { key: string; value: string };
    /** Editor-only: collection rows sharing this field's value are listed and edited as a group. */
    groupBy?: boolean;
    /** Editor-only: offers a 1/y reciprocal view toggle on the curve plot with this label. */
    reciprocalLabel?: string;
}

export type EntityRole = 'ability' | 'superAbility' | 'override' | 'movementClass';

export const isAbilityRole = (role: EntityRole | undefined): boolean =>
    role === 'ability' || role === 'superAbility';

export interface EntitySpec {
    role?: EntityRole;
    name: string;
    fields: readonly FieldSpec[];
    anyOf?: readonly (readonly string[])[];
    uniqueKey?: string;
    /** Alternate identifiers share the primary identity namespace of this collection. */
    aliasesKey?: string;
    /** Collection order participates in resolving the effects of these entries. */
    orderSensitive?: boolean;
}

export interface ValidationIssue {
    path: string;
    message: string;
    severity: 'error' | 'warning';
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads registered collections without assuming their public JSON key names. */
export function collectionItems(
    source: unknown,
    collections: Readonly<Record<string, EntitySpec>>,
    matches: (spec: EntitySpec) => boolean,
): Record<string, unknown>[] {
    if (!isRecord(source)) return [];
    return Object.entries(collections).flatMap(([key, spec]) => {
        const items = source[key];
        return matches(spec) && Array.isArray(items) ? items.filter(isRecord) : [];
    });
}

/** Stable identity for scalar keys and selectors, independent of JSON property order. */
export function identityValue(value: unknown): string {
    return isRecord(value)
        ? JSON.stringify(
              Object.fromEntries(
                  Object.keys(value)
                      .sort()
                      .map((key) => [key, value[key]]),
              ),
          )
        : String(value);
}
