import { readFile } from 'node:fs/promises';
import { describe, it, expect } from 'vitest';
import {
    exportSources,
    generateSchema,
    serializeSchema,
    statRegistry,
    serializeSource,
    parseStatSource,
    parseMovementSource,
    abilitySpec,
    superAbilitySpec,
    movementSourceSpec,
    exportEntity,
    validateField,
    fieldSchema,
    healthSpec,
    overrideRuleSpec,
    validateSources,
} from '../src/core';
import { validateExport } from '../src/cli/io';
import { fixture } from './fixtures';
describe('exports and generated schema', () => {
    it('exports manifest hash keys, locale IDs, expanded curves and no editor-only fields', () => {
        const sources = fixture();
        const meleeSource = sources.stats.find((source) => source.Name === 'Melee')!;
        meleeSource.Fields.EnergyGainScalar = {
            Domain: [0, 100],
            Segments: [{ Type: 'Constant', From: 0, To: 100, Value: 0.01 }],
        };
        const result = exportSources(sources);
        expect(Object.keys(result).sort()).toEqual(
            [...statRegistry.map((s) => String(s.hash)), 'Movement'].sort(),
        );
        const melee = result['4244567218'] as Record<string, unknown>;
        expect(melee.CooldownScalars).toHaveLength(101);
        expect(melee.PVEMeleeDamageIncrease).toHaveLength(101);
        expect(melee.PVPMeleeDamageIncrease).toHaveLength(101);
        expect(melee.EnergyGainScalar).toEqual(Array(101).fill(0.01));
        expect(melee.Overview).toBe('Melee.Overview');
        expect(melee.ChargeBasedScalingTooltip).toBe('ChargeBasedScaling');
        expect(melee.Abilities).toEqual([
            {
                Hash: 1,
                Name: 'Test ability',
                BaseCooldown: { pve: 100 },
                ChunkEnergyScalar: { pve: 0.5 },
            },
        ]);
        expect(JSON.stringify(result)).not.toContain('Notes');
        expect(result.Movement).toMatchObject({
            Overview: 'Movement.Overview',
            WalkSpeed: 'Movement.WalkSpeed',
            TapJumpHeight: 'Movement.TapJumpHeight',
            HoldJumpHeight: 'Movement.HoldJumpHeight',
            Rules: {
                MaxMobility: 100,
            },
        });
        const exportedRules = (
            result.Movement as {
                Rules: {
                    WalkSpeed: number[];
                    TapJumpHeight: number[];
                    HoldJumpHeightMin: number[];
                    HoldJumpHeightMax: number[];
                };
            }
        ).Rules;
        expect(exportedRules.WalkSpeed).toHaveLength(101);
        expect(exportedRules.WalkSpeed[0]).toBe(5.6);
        expect(exportedRules.WalkSpeed[70]).toBe(7);
        expect(exportedRules.WalkSpeed[100]).toBe(7.6);
        expect(exportedRules.TapJumpHeight).toHaveLength(101);
        expect(exportedRules.HoldJumpHeightMin).toHaveLength(101);
        expect(exportedRules.HoldJumpHeightMax).toHaveLength(101);
        expect(exportedRules.TapJumpHeight[0]).toBe(1.385);
        expect(exportedRules.HoldJumpHeightMin[0]).toBe(1.87);
        expect(exportedRules.HoldJumpHeightMax[0]).toBe(2.066);
        expect(validateExport(result, generateSchema())).toEqual([]);
    });
    it('labels percentage and scalar inputs with their units', () => {
        const fields = statRegistry.flatMap((spec) => spec.fields);
        expect(healthSpec.fields.find((field) => field.key === 'PVEDamageResistance')?.label).toBe(
            'Health damage resistance vs. combatants (%)',
        );
        expect(healthSpec.fields.find((field) => field.key === 'FlinchResistance')?.label).toBe(
            'Flinch resistance while aiming (%)',
        );
        for (const key of [
            'FlinchResistance',
            'PVEDamageResistance',
            'HealthRegenSpeed',
            'BaseShieldRechargeSpeed',
            'ShieldRechargeSpeed',
            'PVEMeleeDamageIncrease',
            'PVPMeleeDamageIncrease',
            'PVEGrenadeDamageIncrease',
            'PVPGrenadeDamageIncrease',
            'PVEGrappleMeleeBossDamageIncrease',
            'SuperDamageIncrease',
            'PVPSuperDamageIncrease',
            'SuperDurationIncrease',
            'NonBossDamageIncrease',
            'SpecialDamageIncrease',
            'PowerDamageIncrease',
            'PVPDamageIncrease',
            'LargeAmmoBrickChance',
        ]) {
            expect(fields.find((field) => field.key === key)?.label).toContain('%');
        }
        for (const key of ['CooldownScalars', 'EnergyGainScalar', 'PVPEnergyGainScalar']) {
            expect(fields.find((field) => field.key === key)?.label?.toLowerCase()).toContain(
                'scalar',
            );
        }
        expect(abilitySpec.fields.find((field) => field.key === 'ChunkEnergyScalar')?.label).toBe(
            'Chunk energy scalar',
        );
        expect(abilitySpec.fields.find((field) => field.key === 'ChargeBasedScaling')?.label).toBe(
            'Charge rate scalar',
        );
        expect(
            superAbilitySpec.fields.find((field) => field.key === 'ActiveRegenScalar')?.label,
        ).toBe('Active regeneration scalar');
        expect(overrideRuleSpec.fields.find((field) => field.key === 'Scalar')?.label).toBe(
            'Cooldown scalar',
        );
    });
    it('supports the single top-level placement switch in both export and schema', () => {
        const data = exportSources(fixture(), { placement: 'topLevel' });
        expect((data['4244567218'] as Record<string, unknown>).Abilities).toBeUndefined();
        expect(data.Abilities).toHaveProperty('4244567218');
        expect(data.Abilities).toHaveProperty(
            String(statRegistry.find(({ name }) => name === 'Super')!.hash),
        );
        expect(validateExport(data, generateSchema({ placement: 'topLevel' }))).toEqual([]);
    });
    it('documents explicit scalar-percent formatting in the consumer schema', () => {
        const definitions = generateSchema().definitions as Record<string, { description: string }>;
        const dynamicLocale = definitions.DynamicLocaleString;
        if (!dynamicLocale) throw new Error('Missing DynamicLocaleString schema definition');
        expect(dynamicLocale.description).toContain('{{EnergyGainScalar|ScalarPercent}}');
        expect(dynamicLocale.description).toContain('literal percent sign');
        const health = definitions.Health as unknown as {
            properties: Record<string, { description: string }>;
        };
        const flinchResistance = health.properties.FlinchResistance;
        if (!flinchResistance) throw new Error('Missing FlinchResistance schema field');
        expect(flinchResistance.description).toContain('ADS-only');
    });
    it('rounds base cooldown and rejects invalid exports', () => {
        expect(
            exportEntity(abilitySpec, {
                Hash: 1,
                Name: 'A',
                BaseCooldown: { pve: 1.23456 },
                ChunkEnergyScalar: { pve: 0.5 },
            }).BaseCooldown,
        ).toEqual({ pve: 1.235 });
        const data = exportSources(fixture());
        (data['392767087'] as Record<string, unknown>).FlinchResistance = [1];
        expect(validateExport(data, generateSchema()).length).toBeGreaterThan(0);
    });
    it('enforces activity rules and set thresholds in the consumer schema', () => {
        const data = exportSources(fixture());
        const stat = data['1735777505'] as { Overrides: unknown[] };
        const movement = data.Movement as { Sources: unknown[] };
        stat.Overrides = [
            { Hash: 20, Name: 'PvP', Rules: [{ Match: {}, ChunkEnergyOverride: { pvp: 0 } }] },
        ];
        const set = {
            Hash: 2618364783,
            Name: 'Per Audacia',
            RefType: 'equipableItemSet',
            RequiredPieces: 4,
            PerkHash: 3091068917,
            Activation: 'Always',
            Effects: [{ Type: 'Mobility', Values: [15] }],
        };
        movement.Sources = [set];
        const schema = generateSchema();
        expect(validateExport(data, schema)).toEqual([]);
        movement.Sources = [{ ...set, RequiredPieces: undefined }];
        expect(validateExport(data, schema)).not.toEqual([]);
        movement.Sources = [{ ...set, RefType: 'item' }];
        expect(validateExport(data, schema)).not.toEqual([]);
        movement.Sources = [set];
        for (const bad of [
            { Match: {}, ChunkEnergyOverride: {} },
            { Match: {} },
            { Match: { Ability: 0 }, Scalar: { pve: 1 } },
        ]) {
            stat.Overrides = [{ Hash: 20, Name: 'Bad', Rules: [bad] }];
            expect(validateExport(data, schema)).not.toEqual([]);
        }
    });
    it('uses configurable default rounding while respecting an explicit curve Round', () => {
        const sources = fixture();
        const melee = sources.stats.find((s) => s.Name === 'Melee')!;
        melee.Fields.CooldownScalars = {
            Domain: [0, 100],
            Segments: [{ Type: 'Constant', From: 0, To: 100, Value: 1.23456 }],
        };
        const result = exportSources(sources, { rounding: 1 });
        expect((result['4244567218'] as Record<string, unknown>).CooldownScalars).toEqual(
            Array(101).fill(1.2),
        );
    });
    it('is deterministic and committed schema.json equals generated output', async () => {
        const first = serializeSchema();
        expect(serializeSchema()).toBe(first);
        expect(await readFile('schema.json', 'utf8')).toBe(first);
        expect(first).toContain('CBSD_example.md');
        expect(first).toContain('{{EnergyGainScalar|ScalarPercent}}');
        expect(first).not.toContain('stat point.s');
        const superDef = (generateSchema().definitions as Record<string, Record<string, unknown>>)
            .Super!;
        expect(superDef.required).not.toContain('CooldownScalars');
        expect(superDef.properties).not.toHaveProperty('CooldownScalars');
    });
    it('exports optional support Super duration data and a dynamic tooltip reference', () => {
        const superAbility = superAbilitySpec.fields;
        expect(superAbility.find((field) => field.key === 'BaseDuration')).toMatchObject({
            kind: 'number',
            required: false,
            exclusiveMin: 0,
        });
        expect(superAbility.find((field) => field.key === 'EnhancedDurationTooltip')).toMatchObject(
            {
                kind: 'localeRef',
                required: false,
            },
        );
        const definitions = generateSchema().definitions as Record<
            string,
            {
                description?: string;
                properties?: Record<string, Record<string, unknown>>;
            }
        >;
        expect(definitions.SuperAbility?.properties?.BaseDuration).toBeDefined();
        expect(definitions.SuperAbility?.properties?.EnhancedDurationTooltip).toBeDefined();
        expect(definitions.DynamicLocaleString?.description).toContain(
            'SuperDuration is the calculated',
        );
    });
    it('places movement aliases immediately after identity fields in forms, exports and schema', () => {
        const fields = ['Hash', 'Name', 'RefType', 'AlsoMatches', 'Activation', 'Effects'];
        expect(movementSourceSpec.fields.slice(0, 4).map((field) => field.key)).toEqual(
            fields.slice(0, 4),
        );
        const entry = {
            Hash: 123,
            Name: 'Source',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'ForwardMultiplier', Values: [1.1] }],
            AlsoMatches: [456],
        };
        expect(Object.keys(exportEntity(movementSourceSpec, entry))).toEqual(fields);
        const definitions = generateSchema().definitions as Record<
            string,
            { properties: Record<string, Record<string, unknown>> }
        >;
        expect(Object.keys(definitions.MovementSource!.properties)).toEqual([
            ...fields.slice(0, 4),
            'RequiredPieces',
            'PerkHash',
            'Activation',
            'HeldWeaponCategories',
            'HeldAmmoType',
            'Effects',
            'BoostRequiresAll',
        ]);
        expect(definitions.MovementSource!.properties.AlsoMatches!.uniqueItems).toBe(true);
        expect(Object.keys(JSON.parse(serializeSource(entry)))).toEqual(fields);
    });
    it('derives index mappings from domains without repeating Health fallback sentences', () => {
        for (const domain of [
            [0, 100],
            [0, 200],
            [101, 200],
            [100, 200],
        ] as const) {
            expect(
                fieldSchema({ key: 'Curve', kind: 'curve', description: 'Example.', domain })
                    .description,
            ).toBe(
                `Example. Stat values ${domain[0]}-${domain[1]}: index = stat value${domain[0] === 0 ? '' : ' - ' + domain[0]}.`,
            );
        }
        const flinch = fieldSchema(
            healthSpec.fields.find((field) => field.key === 'FlinchResistance')!,
        );
        expect(String(flinch.description).match(/Stat values above 100/g)).toHaveLength(1);
        const shield = fieldSchema(
            healthSpec.fields.find((field) => field.key === 'PVEBonusShieldHP')!,
        );
        expect(String(shield.description).match(/Below 101/g)).toHaveLength(1);
        expect(flinch.minItems).toBe(101);
        expect(shield.minItems).toBe(101);
        expect(generateSchema().$id).toBe(
            'https://github.com/Database-Clarity/Character-Stats/blob/master/schema.json',
        );
        expect(serializeSchema()).not.toContain('"abilityKind"');
        expect(serializeSchema()).not.toContain('"role"');
    });
    it('declarative field additions drive validation, schema and export', () => {
        const spec = {
            key: 'New',
            kind: 'number' as const,
            required: true,
            min: 1,
            description: 'A new field.',
        };
        expect(validateField(spec, 0)).not.toEqual([]);
        expect(exportEntity({ name: 'NewEntity', fields: [spec] }, { New: 2 })).toEqual({ New: 2 });
        expect(fieldSchema(spec)).toMatchObject({
            type: 'number',
            minimum: 1,
            description: 'A new field.',
        });
    });
});
describe('source parsing and stable serialization', () => {
    it('returns parse errors instead of throwing', () => {
        expect(parseStatSource('{bad').issues.length).toBe(1);
        expect(parseMovementSource('null').issues.length).toBe(1);
    });
    it('leaves parsed source members unknown until content validation', () => {
        const parsed = parseStatSource('{"Name":"Grenade","Fields":null,"Abilities":[null]}');
        expect(parsed.issues).toEqual([]);
        expect(validateSources({ stats: [parsed.value], movement: {} })).toContainEqual(
            expect.objectContaining({ path: 'stats[0].Fields', severity: 'error' }),
        );
    });
    it('sorts entities and round trips without mutating curve points', () => {
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        source.Abilities = [
            { Hash: 2, Name: 'Zulu', BaseCooldown: { pve: 1 }, ChunkEnergyScalar: { pve: 1 } },
            { Hash: 1, Name: 'Alpha', BaseCooldown: { pve: 2 }, ChunkEnergyScalar: { pve: 0.5 } },
        ];
        const before = JSON.stringify(source);
        const text = serializeSource(source);
        expect(text.endsWith('\n')).toBe(true);
        expect(text).not.toContain('\r');
        expect(text.indexOf('Alpha')).toBeLessThan(text.indexOf('Zulu'));
        expect(text).toContain('    "Hash"');
        expect(serializeSource(parseStatSource(text).value!)).toBe(text);
        expect(JSON.stringify(source)).toBe(before);
    });
});
