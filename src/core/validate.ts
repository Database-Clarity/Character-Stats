import {
    collectionItems,
    isAbilityRole,
    isRecord,
    validateEntity,
    validateCollection,
    type ValidationIssue,
    type FieldSpec,
} from './fields';
import { statRegistry, localeFields } from './stats';
import { isSubclassHash } from './subclasses';
import { movementSpec } from './movement';
import { localeId, resolveLocale, validatePlaceholders, type LocaleData } from './locale';

/** Checks a complete source set; warnings are reported but do not block publishing. */
export function validateSources(input: unknown, locale?: LocaleData): ValidationIssue[] {
    const issues: ValidationIssue[] = [];

    const error = (path: string, message: string) =>
        issues.push({ path, message, severity: 'error' });

    if (!isRecord(input)) {
        return [{ path: '$', message: 'Expected SourceSet', severity: 'error' }];
    }
    if (!Array.isArray(input.stats)) {
        error('stats', 'Expected stat source array');
    }
    const stats: unknown[] = Array.isArray(input.stats) ? input.stats : [];
    const seen = new Set<string>();
    const registered = (source: Record<string, unknown>, role: 'ability' | 'superAbility') => {
        const spec = statRegistry.find((entry) => entry.name === source.Name);
        return new Set(
            collectionItems(source, spec?.collections ?? {}, (entity) =>
                role === 'superAbility' ? entity.role === role : isAbilityRole(entity.role),
            ).map((entry) => entry.Hash),
        );
    };
    const superStat = statRegistry.find((spec) =>
        Object.values(spec.collections).some((entity) => entity.role === 'superAbility'),
    );
    const superSource = stats.find((source) => isRecord(source) && source.Name === superStat?.name);
    const supers = isRecord(superSource) ? registered(superSource, 'superAbility') : undefined;

    function checkSelectors(
        field: FieldSpec,
        value: unknown,
        path: string,
        abilities: Set<unknown>,
        /** The other overrides of this stat. */
        overrides: ReadonlySet<unknown>,
    ) {
        if (
            field.itemRef === 'override' &&
            typeof value === 'number' &&
            value > 0 &&
            !overrides.has(value)
        )
            error(path, 'Not the hash of another override in this stat: ' + value);
        const hashes =
            field.itemRef === 'ability'
                ? abilities
                : field.itemRef === 'super'
                  ? supers
                  : undefined;
        if (hashes && typeof value === 'number' && value > 0 && !hashes.has(value))
            error(
                path,
                (field.itemRef === 'super'
                    ? 'Unknown Super hash '
                    : 'Ability hash is not present in this stat: ') + value,
            );
        if (
            field.itemRef === 'subclass' &&
            typeof value === 'number' &&
            value > 0 &&
            !isSubclassHash(value)
        )
            error(path, 'Unknown playable subclass hash ' + value);
        if (!field.entity) return;
        const check = (entry: unknown, at: string) => {
            if (!isRecord(entry)) return;
            const refs = field.entity!.fields.filter(
                ({ key, itemRef }) => itemRef === 'override' && entry[key] !== undefined,
            );
            for (const [index, ref] of refs.entries())
                if (refs.slice(0, index).some(({ key }) => entry[key] === entry[ref.key]))
                    error(
                        at + '.' + ref.key,
                        'The same override cannot be both required and excluded',
                    );
            for (const child of field.entity!.fields)
                checkSelectors(child, entry[child.key], at + '.' + child.key, abilities, overrides);
        };
        if (Array.isArray(value))
            value.forEach((entry, index) => check(entry, path + '[' + index + ']'));
        else check(value, path);
    }
    stats.forEach((source, i) => {
        const path = 'stats[' + i + ']';
        if (!isRecord(source)) {
            error(path, 'Expected stat source object');
            return;
        }
        const spec = statRegistry.find((s) => s.name === source.Name);
        if (!spec) {
            error(path + '.Name', 'Unknown stat');
            return;
        }
        if (seen.has(spec.name)) {
            error(path + '.Name', 'Duplicate stat ' + spec.name);
        }
        seen.add(spec.name);
        if (source.Hash !== spec.hash) {
            error(path + '.Hash', 'Expected manifest hash ' + spec.hash);
        }
        issues.push(
            ...validateEntity(
                { name: spec.name, fields: spec.fields },
                source.Fields,
                path + '.Fields',
            ),
        );
        for (const key of Object.keys(source)) {
            if (
                !['Hash', 'Name', 'Fields', 'Notes', ...Object.keys(spec.collections)].includes(key)
            ) {
                error(path + '.' + key, 'Unknown source field or collection');
            }
        }
        for (const [key, entity] of Object.entries(spec.collections)) {
            issues.push(...validateCollection(entity, source[key], path + '.' + key));
            if (locale && Array.isArray(source[key])) {
                source[key].forEach((entry: unknown, index: number) => {
                    if (!isRecord(entry)) return;
                    for (const field of entity.fields.filter((item) => item.kind === 'localeRef')) {
                        const id = entry[field.key];
                        if (typeof id !== 'string') continue;
                        const text = resolveLocale(locale, id);
                        if (text === undefined) {
                            error(
                                path + '.' + key + '[' + index + '].' + field.key,
                                'Missing locale string ' + id,
                            );
                        } else {
                            issues.push(
                                ...validatePlaceholders(
                                    text,
                                    [...spec.fields, ...entity.fields],
                                    'locale.' + id,
                                ),
                            );
                        }
                    }
                });
            }
        }
        const abilities = registered(source, 'ability');
        for (const [key, entity] of Object.entries(spec.collections)) {
            if (entity.role !== 'override' || !Array.isArray(source[key])) continue;
            const rows: unknown[] = source[key];
            rows.forEach((override: unknown, index: number) => {
                if (!isRecord(override)) return;
                const others = new Set(
                    rows.flatMap((row) => (isRecord(row) && row !== override ? [row.Hash] : [])),
                );
                for (const field of entity.fields)
                    checkSelectors(
                        field,
                        override[field.key],
                        `${path}.${key}[${index}].${field.key}`,
                        abilities,
                        others,
                    );
            });
        }
        if (locale) {
            for (const f of localeFields(
                Object.values(spec.collections).some((entity) => entity.role === 'ability'),
            )) {
                const id = localeId(spec.name, f.key),
                    text = resolveLocale(locale, id);
                if (text === undefined) {
                    error('locale.' + id, 'Missing English locale string');
                } else {
                    issues.push(...validatePlaceholders(text, spec.fields, 'locale.' + id));
                }
            }
        }
    });
    for (const spec of statRegistry) {
        if (!seen.has(spec.name)) {
            error('stats', 'Missing stat ' + spec.name);
        }
    }
    const movement = input.movement;
    if (!isRecord(movement)) {
        error('movement', 'Expected Movement source');
    } else {
        const fields = Object.fromEntries(movementSpec.fields.map((f) => [f.key, movement[f.key]]));
        issues.push(
            ...validateEntity(
                { name: 'Movement', fields: movementSpec.fields },
                fields,
                'movement',
            ),
        );
        for (const [key, spec] of Object.entries(movementSpec.collections)) {
            issues.push(...validateCollection(spec, movement[key], 'movement.' + key));
        }
        if (Array.isArray(movement.Sources)) {
            movement.Sources.forEach((source: unknown, index: number) => {
                if (!isRecord(source)) return;
                const path = 'movement.Sources[' + index + ']';
                if (Array.isArray(source.Effects))
                    source.Effects.forEach((effect: unknown, effectIndex: number) => {
                        if (!isRecord(effect)) return;
                        if (
                            effect.Posture !== undefined &&
                            ['Mobility', 'JumpHeightMultiplier', 'SprintBoost'].includes(
                                String(effect.Type),
                            )
                        ) {
                            error(
                                path + '.Effects[' + effectIndex + '].Posture',
                                'Only speed multipliers and additive effects support posture restrictions',
                            );
                        }
                        if (
                            effect.BoostedValues !== undefined &&
                            !Array.isArray(source.BoostRequiresAll)
                        )
                            error(
                                path + '.BoostRequiresAll',
                                'BoostedValues requires BoostRequiresAll',
                            );
                        for (const key of ['Values', 'BoostedValues']) {
                            const values = effect[key];
                            if (!Array.isArray(values)) continue;
                            values.forEach((value: unknown, valueIndex: number) => {
                                if (typeof value !== 'number') return;
                                const fieldPath =
                                    path +
                                    '.Effects[' +
                                    effectIndex +
                                    '].' +
                                    key +
                                    '[' +
                                    valueIndex +
                                    ']';
                                if (effect.Type === 'Mobility') {
                                    if (!Number.isInteger(value)) {
                                        error(fieldPath, 'Mobility values must be whole numbers');
                                    }
                                } else if (
                                    effect.Type === 'StrafeAdditive' ||
                                    effect.Type === 'CrouchAdditive'
                                ) {
                                    if (!Number.isFinite(value)) {
                                        error(fieldPath, 'Movement effect values must be finite');
                                    }
                                } else if (value <= 0) {
                                    error(
                                        fieldPath,
                                        effect.Type === 'SprintBoost'
                                            ? 'Sprint boost speed must be positive'
                                            : 'Movement multipliers must be positive',
                                    );
                                }
                            });
                        }
                    });
            });
        }
        if (Array.isArray(movement.Weapons))
            movement.Weapons.forEach((weapon: unknown, index: number) => {
                if (!isRecord(weapon) || !Array.isArray(weapon.Effects)) return;
                weapon.Effects.forEach((effect: unknown, effectIndex: number) => {
                    if (!isRecord(effect) || !Array.isArray(effect.Values)) return;
                    const expected = effect.DependsOn === undefined ? 1 : 2;
                    if (effect.Values.length !== expected)
                        error(
                            `movement.Weapons[${index}].Effects[${effectIndex}].Values`,
                            expected === 1
                                ? 'A fixed value needs exactly one entry'
                                : 'Needs two values: at 0 and at 100 of the stat in DependsOn',
                        );
                    if (!String(effect.Type).endsWith('Penalty')) return;
                    effect.Values.forEach((value: unknown, valueIndex: number) => {
                        if (typeof value === 'number' && value >= 1)
                            error(
                                `movement.Weapons[${index}].Effects[${effectIndex}].Values[${valueIndex}]`,
                                'A penalty is a share of speed and must be below 1',
                            );
                    });
                });
            });
        if (locale)
            for (const key of movementSpec.localeKeys) {
                const id = 'Movement.' + key;
                const text = resolveLocale(locale, id);
                if (text === undefined) error('locale.' + id, 'Missing English locale string');
                else issues.push(...validatePlaceholders(text, [], 'locale.' + id));
            }
        for (const key of Object.keys(movement)) {
            if (
                ![
                    ...movementSpec.fields.map((f) => f.key),
                    ...Object.keys(movementSpec.collections),
                    'Notes',
                ].includes(key)
            ) {
                error('movement.' + key, 'Unknown movement field');
            }
        }
    }
    return issues;
}

export const validateSourceSet = validateSources;
