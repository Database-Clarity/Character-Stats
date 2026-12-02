import { describe, it, expect } from 'vitest';
import {
    validateField,
    validateNumber,
    validateEntity,
    validateCollection,
    abilitySpec,
    superAbilitySpec,
    overrideSpec,
    movementClassSpec,
    validateSources,
    enumField,
    objectField,
    objectArrayField,
    numberField,
    curve,
    numberArrayField,
    notesField,
    exportEntity,
    fieldSchema,
    type EntitySpec,
} from '../src/core';
import { fixture, fixtureLocale } from './fixtures';
describe('reusable validators', () => {
    it('checks finite numbers, safe integers and inclusive/exclusive ranges', () => {
        expect(validateNumber(NaN)).not.toEqual([]);
        expect(validateNumber(Infinity)).not.toEqual([]);
        expect(validateNumber('1')).not.toEqual([]);
        expect(validateNumber(1.5, {}, true)).not.toEqual([]);
        expect(validateNumber(Number.MAX_SAFE_INTEGER + 1, {}, true)).not.toEqual([]);
        expect(validateNumber(0.1, { exclusiveMin: 0.1, max: 1 })).not.toEqual([]);
        expect(validateNumber(1, { exclusiveMin: 0.1, max: 1 })).toEqual([]);
        expect(validateNumber(2, { exclusiveMax: 2 })).not.toEqual([]);
        expect(validateNumber(-1, { min: 0 })).not.toEqual([]);
    });
    it('uses short author-facing messages', () => {
        expect(validateNumber(NaN)).toEqual(['Enter a number']);
        expect(
            validateField({ key: 'x', kind: 'string', required: true, description: '' }, ' ')[0]
                ?.message,
        ).toBe('Required');
        expect(
            validateField(
                { key: 'x', kind: 'number', required: true, description: '' },
                undefined,
            )[0]?.message,
        ).toBe('Required');
    });
    it('checks required, string, hash and array constraints', () => {
        expect(
            validateField({ key: 'x', kind: 'string', required: true, description: '' }, ''),
        ).not.toEqual([]);
        expect(
            validateField({ key: 'x', kind: 'number', required: true, description: '' }, undefined),
        ).not.toEqual([]);
        expect(validateField({ key: 'x', kind: 'hash', description: '' }, -1)).not.toEqual([]);
        expect(validateField({ key: 'x', kind: 'hash', description: '' }, 4294967296)).not.toEqual(
            [],
        );
        expect(validateField({ key: 'x', kind: 'hash', description: '' }, 0)).toEqual([]);
        expect(
            validateField({ key: 'x', kind: 'intArray', description: '', minItems: 2 }, [1.5]),
        ).toHaveLength(2);
        expect(
            validateField({ key: 'x', kind: 'numberArray', description: '', maxItems: 1 }, [1, 2]),
        ).not.toEqual([]);
    });
    it('validates integer items on number arrays', () => {
        const field = numberArrayField('Counts', { items: { integer: true }, description: '' });
        expect(validateField(field, [1, 2])).toEqual([]);
        expect(validateField(field, [1.5])).toMatchObject([
            { path: 'Counts[0]', message: 'Enter a whole number' },
        ]);
    });
});
describe('entity validation', () => {
    const ability = {
        Hash: 1,
        Name: 'A',
        BaseCooldown: { pve: 12 },
        ChunkEnergyScalar: { pve: 0.5 },
    };
    it('validates ability fields, charge scaling, and editor-only notes', () => {
        expect(validateEntity(abilitySpec, ability)).toEqual([]);
        for (const patch of [
            { Hash: -1 },
            { Name: '' },
            { BaseCooldown: { pve: 0 } },
            { ChunkEnergyScalar: { pve: -0.1 } },
            { ChargeBasedScaling: [] },
            { ChargeBasedScaling: [1, 0] },
        ]) {
            expect(validateEntity(abilitySpec, { ...ability, ...patch }).length).toBeGreaterThan(0);
        }
        expect(
            validateEntity(abilitySpec, { ...ability, ChargeBasedScaling: [1, 2], Notes: 'why' }),
        ).toEqual([]);
        expect(validateEntity(abilitySpec, { ...ability, Notes: '' })).toEqual([]);
        for (const ChunkEnergyScalar of [0, 0.1, 1.1, 10])
            expect(
                validateEntity(abilitySpec, {
                    ...ability,
                    ChunkEnergyScalar: { pve: ChunkEnergyScalar },
                    ChargeBasedScaling: [1],
                }),
            ).toEqual([]);
        expect(validateEntity(abilitySpec, { ...ability, Unknown: 1 })).not.toEqual([]);
    });
    it('allows nonnegative Super regen without an arbitrary upper bound, rejects retired tier', () => {
        const superAbility = {
            Hash: 1,
            Name: 'S',
            BaseCooldown: { pve: 100 },
            ActiveRegenScalar: { pve: 1 },
        };
        expect(validateEntity(superAbilitySpec, superAbility)).toEqual([]);
        for (const ActiveRegenScalar of [0, 2, 10]) {
            expect(
                validateEntity(superAbilitySpec, {
                    ...superAbility,
                    ActiveRegenScalar: { pve: ActiveRegenScalar },
                }),
            ).toEqual([]);
        }
        expect(
            validateEntity(superAbilitySpec, { ...superAbility, ActiveRegenScalar: { pve: -1 } }),
        ).not.toEqual([]);
        expect(validateEntity(superAbilitySpec, { ...superAbility, SuperTier: 1 })).not.toEqual([]);
    });
    it('validates published numeric precision and enhanced Super tooltip dependencies', () => {
        expect(
            validateEntity(abilitySpec, { ...ability, BaseCooldown: { pve: 0.0004 } }),
        ).toMatchObject([
            {
                path: 'Ability.BaseCooldown.pve',
                message: expect.stringContaining('after rounding'),
            },
        ]);
        expect(validateEntity(abilitySpec, { ...ability, BaseCooldown: { pve: 0.0006 } })).toEqual(
            [],
        );
        expect(
            validateEntity(superAbilitySpec, {
                Hash: 1,
                Name: 'S',
                BaseCooldown: { pve: 100 },
                ActiveRegenScalar: { pve: 1 },
                EnhancedDurationTooltip: 'Super.Duration',
            }),
        ).toMatchObject([
            {
                path: 'SuperAbility.BaseDuration',
                message: 'Required when EnhancedDurationTooltip is set',
            },
        ]);
    });
    it('validates rule selectors, activity values, and unique match identities', () => {
        const override = { Hash: 2, Name: 'O' };
        const a = { Match: { Ability: 1, Super: 2 }, Scalar: { pvp: 1 } };
        const b = { Match: { Super: 2, Ability: 1 }, ChunkEnergyOverride: { pve: 0 } };
        expect(validateEntity(overrideSpec, { ...override, Rules: [a] })).toEqual([]);
        expect(validateEntity(overrideSpec, { ...override, Rules: [b] })).toEqual([]);
        expect(validateEntity(overrideSpec, { ...override, Rules: [a, b] })).toMatchObject([
            {
                path: 'Override.Rules[1].Match',
                message: expect.stringContaining('Duplicate Match'),
            },
        ]);
        for (const Rules of [
            [],
            [{ Match: {} }],
            [{ Match: {}, Scalar: {} }],
            [{ Match: { Subclass: -1 }, Scalar: { pve: 2 } }],
        ])
            expect(validateEntity(overrideSpec, { ...override, Rules })).not.toEqual([]);
        expect(
            validateCollection(overrideSpec, [
                { ...override, Rules: [a], AlsoMatches: [3] },
                { ...override, Hash: 3, Rules: [b] },
            ]),
        ).toMatchObject([
            { path: 'Override[1].Hash', message: expect.stringContaining('Duplicate') },
        ]);
    });
    it('enforces uniqueness within each collection, including movement class hashes', () => {
        expect(
            validateCollection(abilitySpec, [ability, ability]).some((e) =>
                e.message.includes('Duplicate Hash'),
            ),
        ).toBe(true);
        const c = fixture().movement.Classes[0]!;
        expect(
            validateCollection(movementClassSpec, [c, c]).some((e) =>
                e.message.includes('Duplicate ClassHash'),
            ),
        ).toBe(true);
        expect(validateCollection(abilitySpec, null)).not.toEqual([]);
    });
    it('validates full source sets and rejects unknown ability, subclass, and Super selector hashes', () => {
        const data = fixture();
        expect(validateSources(data, fixtureLocale())).toEqual([]);
        data.stats.find((s) => s.Name === 'Melee')!.Overrides = [
            {
                Hash: 3,
                Name: 'O',
                Rules: [{ Match: { Ability: 999, Subclass: 997, Super: 998 }, Scalar: { pve: 1 } }],
            },
        ];
        expect(validateSources(data)).toEqual([
            expect.objectContaining({
                severity: 'error',
                message: expect.stringContaining('999'),
            }),
            expect.objectContaining({
                severity: 'error',
                message: expect.stringContaining('997'),
            }),
            expect.objectContaining({
                severity: 'error',
                message: expect.stringContaining('998'),
            }),
        ]);
        data.stats[0]!.Hash = 0;
        expect(validateSources(data).some((e) => e.severity === 'error')).toBe(true);
        expect(validateSources(null)).not.toEqual([]);
        expect(
            validateSources({ stats: [null, { Name: 'Nope' }], movement: null }).length,
        ).toBeGreaterThan(0);
    });
    it('checks cooldown and hold-jump invariants across the curves', () => {
        const data = fixture();
        const values = Array<number>(101).fill(1);
        values[0] = 1.01;
        values[50] = 0;
        data.stats.find((stat) => stat.Name === 'Class')!.Fields.CooldownScalars = {
            Values: values,
        };
        const holdMax = Array<number>(101).fill(2);
        holdMax[48] = 1.8;
        data.movement.Rules.HoldJumpHeightMax = { Values: holdMax };
        expect(validateSources(data)).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    path: expect.stringMatching(/\.CooldownScalars\[0\]$/),
                    message: 'Must start at 1',
                }),
                expect.objectContaining({
                    path: expect.stringMatching(/\.CooldownScalars\[50\]$/),
                    message: 'Must be > 0',
                }),
                expect.objectContaining({
                    path: 'movement.Rules.HoldJumpHeightMax[48]',
                    message: 'Must be >= HoldJumpHeightMin',
                }),
            ]),
        );
    });
});

describe('generic nested fields and unpublished data', () => {
    const entry: EntitySpec = {
        name: 'Entry',
        uniqueKey: 'Kind',
        fields: [
            enumField(
                'Kind',
                [
                    { value: 'A', description: 'First kind.' },
                    { value: 'B', description: 'Second kind.' },
                ],
                { description: 'Choice.' },
            ),
            numberField('Number', { min: 0, round: 1, description: 'Nested number.' }),
            curve('Hidden', { domain: [0, 1], published: false, description: 'Measured later.' }),
            curve('Curve', { domain: [0, 1], description: 'Published curve.' }),
            notesField(),
        ],
    };
    const value = {
        Kind: 'A',
        Number: 1.234,
        Hidden: { Values: [0, 0] },
        Curve: { Values: [1, 2] },
        Notes: 'Keep in source',
    };
    const object = objectField('Settings', entry, { description: 'One nested entity.' });
    const array = objectArrayField('Entries', entry, {
        minItems: 1,
        maxItems: 2,
        description: 'Nested entities.',
    });
    it('validates nested objects, enums, lengths, duplicate keys and precise paths', () => {
        expect(validateField(object, value)).toEqual([]);
        expect(validateField(array, [value])).toEqual([]);
        expect(validateField(array, [])).toContainEqual(
            expect.objectContaining({ message: 'Must contain at least 1 items' }),
        );
        expect(
            validateField(array, [value, { ...value, Kind: 'B' }, { ...value, Kind: 'C' }]).some(
                (issue) => issue.message.includes('at most'),
            ),
        ).toBe(true);
        expect(validateField(array, [value, value])).toContainEqual(
            expect.objectContaining({ path: 'Entries[1].Kind', message: 'Duplicate Kind: A' }),
        );
        expect(
            validateField(array, [{ ...value, Kind: 'C', Number: -1, Extra: true }]).map(
                (issue) => issue.path,
            ),
        ).toEqual(['Entries[0].Kind', 'Entries[0].Number', 'Entries[0].Extra']);
        expect(validateField(object, null)[0]?.path).toBe('Settings');
        expect(validateField(array, [null])[0]?.path).toBe('Entries[0]');
        expect(validateField(array, 'bad')).not.toEqual([]);
    });
    it('recursively exports values, rounds and expands curves, and keeps unpublished input untouched', () => {
        const input = { Settings: value, Entries: [value] };
        const before = JSON.stringify(input);
        const result = exportEntity({ name: 'Container', fields: [object, array] }, input);
        const expected = { Kind: 'A', Number: 1.2, Curve: [1, 2] };
        expect(result).toEqual({ Settings: expected, Entries: [expected] });
        expect(JSON.stringify(input)).toBe(before);
        const schema = fieldSchema(array);
        expect(schema).toMatchObject({
            type: 'array',
            minItems: 1,
            maxItems: 2,
            items: {
                properties: {
                    Kind: {
                        type: 'string',
                        enum: ['A', 'B'],
                        oneOf: [
                            { const: 'A', description: 'First kind.' },
                            { const: 'B', description: 'Second kind.' },
                        ],
                    },
                },
            },
        });
        expect(JSON.stringify(schema)).not.toContain('Hidden');
        expect(
            JSON.stringify(fieldSchema({ ...object, entity: { ...entry, anyOf: [['Hidden']] } })),
        ).not.toContain('Hidden');
        expect(JSON.stringify(schema)).not.toContain('Notes');
        const published = {
            ...object,
            entity: {
                ...entry,
                fields: entry.fields.map((field) =>
                    field.key === 'Hidden' ? { ...field, published: true } : field,
                ),
            },
        };
        expect(
            exportEntity({ name: 'Container', fields: [published] }, input).Settings,
        ).toHaveProperty('Hidden', [0, 0]);
        expect(JSON.stringify(fieldSchema(published))).toContain('Hidden');
    });
    it('validates unpublished placeholders rather than allowing invalid author data', () => {
        expect(validateField(object, { ...value, Hidden: { Values: [0] } })).not.toEqual([]);
    });
});
