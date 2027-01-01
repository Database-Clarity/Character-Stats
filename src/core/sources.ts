import type {
    Ability,
    SuperAbility,
    Override,
    SuperOverride,
    MovementClass,
    MovementRules,
    MovementSourceEntry,
    VariableEffect,
} from './entities';
import type { Curve } from './curves';
import { entityRegistry } from './entities';
import { statRegistry } from './stats';
import { movementSpec } from './movement';
import { isRecord, type EntitySpec, type FieldSpec, type ValidationIssue } from './fields';

export type FieldValue = number | string | FieldValue[] | Curve | { [key: string]: FieldValue };

export interface StatSource {
    Hash: number;
    Name: string;
    Fields: Record<string, FieldValue>;
    Abilities?: (Ability | SuperAbility)[];
    Overrides?: (Override | SuperOverride)[];
    Notes?: string;
}

export interface MovementSource {
    Rules: MovementRules;
    Classes: MovementClass[];
    Sources: MovementSourceEntry[];
    VariableEffects: VariableEffect[];
    Notes?: string;
}

export interface SourceSet {
    stats: StatSource[];
    movement: MovementSource;
}

/** Parsing checks JSON syntax and the root object; validateSources checks its contents. */
export type ParseResult<T> =
    { value: T; issues: [] } | { value?: never; issues: ValidationIssue[] };

function parse(text: string): ParseResult<Record<string, unknown>> {
    try {
        const value: unknown = JSON.parse(text);
        if (!isRecord(value)) {
            return {
                issues: [{ path: '$', message: 'Expected source object', severity: 'error' }],
            };
        }
        return { value, issues: [] };
    } catch (e) {
        return {
            issues: [
                {
                    path: '$',
                    message: e instanceof Error ? e.message : String(e),
                    severity: 'error',
                },
            ],
        };
    }
}

export const parseStatSource = (text: string): ParseResult<Record<string, unknown>> => parse(text);

export const parseMovementSource = (text: string): ParseResult<Record<string, unknown>> =>
    parse(text);

function compare(a: string, b: string): number {
    if (a < b) {
        return -1;
    }
    if (a > b) {
        return 1;
    }
    return 0;
}

const entityCollections: Readonly<Record<string, EntitySpec>> = Object.fromEntries([
    ...statRegistry.flatMap((stat) => Object.entries(stat.collections)),
    ...Object.entries(movementSpec.collections),
]);

const order = [
    ...new Set([
        'Hash',
        'Name',
        'Fields',
        ...movementSpec.fields.map((f) => f.key),
        ...Object.keys(movementSpec.collections),
        'ClassHash',
        ...statRegistry.flatMap((s) => s.fields.map((f) => f.key)),
        ...Object.values(entityRegistry).flatMap((e) => e.fields.map((f) => f.key)),
        ...statRegistry.flatMap((stat) => Object.keys(stat.collections)),
        'Values',
        'Domain',
        'Round',
        'Segments',
        'Type',
        'From',
        'To',
        'Value',
        'Points',
        'Expression',
        'Notes',
    ]),
];

function canonical(
    value: unknown,
    collections?: Readonly<Record<string, EntitySpec>>,
    collection?: EntitySpec,
    fields?: readonly FieldSpec[],
): unknown {
    if (Array.isArray(value)) {
        const list = [...value];
        if (collection && !collection.orderSensitive) {
            list.sort((a: unknown, b: unknown) =>
                compare(
                    isRecord(a) ? String(a.Name ?? '') : '',
                    isRecord(b) ? String(b.Name ?? '') : '',
                ),
            );
        }
        return list.map((v) => canonical(v, undefined, undefined, collection?.fields));
    }
    if (!isRecord(value)) {
        return value;
    }
    const entryFields =
        fields ??
        Object.values(entityRegistry).find((entity) =>
            entity.fields.some(
                (field) => field.refTypeField && Object.hasOwn(value, field.refTypeField),
            ),
        )?.fields;
    const fieldOrder = entryFields
        ? [...new Set([...entryFields.map((field) => field.key), ...order])]
        : order;
    return Object.fromEntries(
        Object.keys(value)
            .sort((a, b) => {
                const ai = fieldOrder.indexOf(a),
                    bi = fieldOrder.indexOf(b);
                return (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi) || compare(a, b);
            })
            .map((k) => {
                const field = entryFields?.find((field) => field.key === k);
                return [
                    k,
                    canonical(
                        value[k],
                        undefined,
                        collections?.[k] ??
                            (field?.kind === 'objectArray' ? field.entity : undefined),
                        field?.kind === 'object' ? field.entity?.fields : undefined,
                    ),
                ];
            }),
    );
}

/** Stable four-space JSON with LF endings. Only unordered collections sort by entity name. */
export function serializeSource(value: unknown): string {
    const stat = isRecord(value)
        ? statRegistry.find((spec) => spec.name === value.Name)
        : undefined;
    return JSON.stringify(canonical(value, stat?.collections ?? entityCollections), null, 4) + '\n';
}

export const serializeStatSource = serializeSource;

export const serializeMovementSource = serializeSource;
