import { describe, it, expect } from 'vitest';
import {
    calculateCooldown,
    calculateChunkEnergy,
    calculateActiveRegen,
    chargeScaling,
    effectiveActiveRegen,
    effectiveCooldown,
    loadoutActiveRegen,
    loadoutCooldown,
    extractPlaceholders,
    formatChargeList,
    validatePlaceholders,
    renderTooltip,
    resolveLocale,
    roundValue,
    statRegistry,
    FORMATTING_TOKENS,
    type Ability,
    type Curve,
    type Override,
    type SuperAbility,
    type SuperOverride,
} from '../src/core';
import { fixture } from './fixtures';
import superData from '../sources/stats/super.json';
import classData from '../sources/stats/class.json';
import grenadeData from '../sources/stats/grenade.json';
import meleeData from '../sources/stats/melee.json';
import type { StatSource } from '../src/core';
const curve: Curve = { Values: Array.from({ length: 101 }, (_, x) => 1 - x / 200) };
const findSuper = (source: StatSource, hash?: number): SuperAbility =>
    source.Abilities!.find(
        (entry): entry is SuperAbility =>
            'ActiveRegenScalar' in entry && (hash === undefined || entry.Hash === hash),
    )!;
const classSource = classData as unknown as StatSource;
const grenadeSource = grenadeData as unknown as StatSource;
const meleeSource = meleeData as unknown as StatSource;
const ARBOR_WARDEN = 523456396;
const BASTION = 1602994569;
const byHash = (source: StatSource, hash: number) =>
    source.Abilities!.find(({ Hash }) => Hash === hash) as Ability;
/** Chunk energy with these item hashes equipped. */
const chunkEnergy = (source: StatSource, target: Ability, hashes: readonly number[]) =>
    calculateChunkEnergy(
        target,
        source.Overrides!.filter(({ Hash, AlsoMatches }) =>
            [Hash, ...(AlsoMatches ?? [])].some((hash) => hashes.includes(hash)),
        ),
    );
const ability = { Hash: 1, Name: 'A', BaseCooldown: { pve: 100 }, ChunkEnergyScalar: { pve: 0.5 } };
describe('context calculations', () => {
    it('clamps above 100 and applies replacement before stacked scalars', () => {
        const overrides: Override[] = [
            { Hash: 2, Name: 'Scale', Rules: [{ Match: { Ability: 1 }, Scalar: { pve: 0.5 } }] },
            {
                Hash: 3,
                Name: 'Replace',
                Rules: [{ Match: {}, CooldownOverride: { pve: 80 }, Scalar: { pve: 2 } }],
            },
            {
                Hash: 4,
                Name: 'Other',
                Rules: [{ Match: { Ability: 99 }, CooldownOverride: { pve: 1 } }],
            },
        ];
        expect(calculateCooldown(ability, overrides, curve, 200)).toEqual({
            cooldown: 40,
            effectiveBase: 80,
            appliedOverrides: [2, 3],
        });
        expect(calculateCooldown(ability, [], curve, 0).cooldown).toBe(100);
    });
    it('matches ordered wildcard, ability, subclass, and conjunctive rules', () => {
        const overrides: Override[] = [
            {
                Hash: 4,
                Name: 'Ordered',
                Rules: [
                    { Match: {}, CooldownOverride: { pve: 80 }, Scalar: { pve: 2 } },
                    { Match: { Ability: 1 }, Scalar: { pve: 0.5 } },
                    { Match: { Subclass: 123 }, CooldownOverride: { pve: 70 } },
                    {
                        Match: { Ability: 1, Super: 456 },
                        CooldownOverride: { pve: 35, pvp: 25 },
                        Scalar: { pvp: 3 },
                    },
                    { Match: { Ability: 99, Super: 456 }, CooldownOverride: { pve: 1 } },
                ],
            },
        ];
        const run = (activity: 'PVE' | 'PVP', context = {}) =>
            calculateCooldown(ability, overrides, curve, 0, activity, context).cooldown;
        expect(run('PVE')).toBe(80);
        expect(run('PVE', { subclassHash: 123, superHash: 999 })).toBe(70);
        expect(run('PVE', { subclassHash: 123, superHash: 456 })).toBe(35);
        expect(run('PVP', { subclassHash: 123, superHash: 456 })).toBe(75);
        expect(
            calculateCooldown(
                ability,
                [{ ...overrides[0]!, Rules: [...overrides[0]!.Rules].reverse() }],
                curve,
                0,
                'PVE',
                { subclassHash: 123, superHash: 456 },
            ).cooldown,
        ).toBe(80);
    });
    it('calculates active Super regen with activity mode and Super overrides', () => {
        const superAbility: SuperAbility = {
            Hash: 1,
            Name: 'S',
            BaseCooldown: { pve: 556 },
            ActiveRegenScalar: { pve: 2.7, pvp: 0.9 },
        };
        const nighthawk: SuperOverride = {
            Hash: 3960926756,
            Name: 'Celestial Nighthawk',
            Rules: [{ Match: { Ability: 1 }, ActiveRegenOverride: { pve: 0.9 } }],
        };
        // The curve is 0.5 at 100, and hits use it twice.
        expect(calculateActiveRegen(superAbility, curve, 100)).toBeCloseTo(0.675, 12);
        expect(calculateActiveRegen(superAbility, curve, 100, [nighthawk], 'PVE')).toBeCloseTo(
            0.225,
            12,
        );
        expect(calculateActiveRegen(superAbility, curve, 100, [], 'PVP')).toBeCloseTo(0.225, 12);
        const superSource = fixture().stats.find((s) => s.Name === 'Super')!;
        expect(effectiveActiveRegen(superSource, superAbility, 100, [nighthawk], 'PVE')).toBe(0.9);
        expect(effectiveActiveRegen(superSource, superAbility, 100, [], 'PVP')).toBe(0.9);
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        expect(effectiveCooldown(source, source.Abilities![0]!, 0).cooldown).toBe(100);
    });
    it('applies the 0.9x PvP active regen penalty to Prismatic Supers and preserves it under Celestial Nighthawk', () => {
        const superSource = superData as unknown as StatSource;
        // Roaming Supers start from a lower base: 1% of the bar against 1.092%.
        const roaming = 0.9157509158;
        const solarMarksman = findSuper(superSource, 375052468);
        const prismMarksman = findSuper(superSource, 2370269390);
        const prismDeadfall = findSuper(superSource, 2370269389);
        const nighthawk = (superSource.Overrides as SuperOverride[]).find(
            (o) => o.Hash === 3960926756,
        )!;
        expect(effectiveActiveRegen(superSource, solarMarksman, 100, [], 'PVP')).toBeCloseTo(
            roaming * 1.15 ** 2,
            12,
        );
        expect(effectiveActiveRegen(superSource, prismMarksman, 100, [], 'PVP')).toBeCloseTo(
            0.9 * roaming * 1.15 ** 2,
            9,
        );
        expect(
            effectiveActiveRegen(superSource, solarMarksman, 100, [nighthawk], 'PVP'),
        ).toBeCloseTo(roaming * 1.15 ** 2, 12);
        expect(
            effectiveActiveRegen(superSource, prismMarksman, 100, [nighthawk], 'PVP'),
        ).toBeCloseTo(0.9 * roaming * 1.15 ** 2, 9);
        expect(effectiveActiveRegen(superSource, prismDeadfall, 100, [], 'PVP')).toBeCloseTo(
            0.9 * 1.15 ** 2,
            12,
        );
    });
    it.each([
        [0, 0.16, 0.16],
        [50, 0.4215, 0.5986],
        [100, 0.81, 1.3225],
        [200, 0.81, 1.3225],
    ])('applies the Super stat twice to energy from damage dealt at %i', (stat, pve, pvp) => {
        const superSource = superData as unknown as StatSource;
        const novaBomb = findSuper(superSource, 1656118682);
        expect(effectiveActiveRegen(superSource, novaBomb, stat, [], 'PVE')).toBeCloseTo(pve, 4);
        expect(effectiveActiveRegen(superSource, novaBomb, stat, [], 'PVP')).toBeCloseTo(pvp, 4);
    });
    it('exempts Prismatic Acrobat’s Dodge from Threaded Specter', () => {
        const classSource = classData as unknown as StatSource;
        const prismAcrobat = classSource.Abilities!.find((a) => a.Hash === 2711519343)!;
        const prismGambler = classSource.Abilities!.find((a) => a.Hash === 2711519340)!;
        const threadedSpecter = (classSource.Overrides as Override[]).find(
            (o) => o.Hash === 2835214897,
        )!;
        expect(
            effectiveCooldown(classSource, prismAcrobat, 0, [threadedSpecter], 'PVE').cooldown,
        ).toBe(prismAcrobat.BaseCooldown.pve);
        expect(
            effectiveCooldown(classSource, prismGambler, 0, [threadedSpecter]).cooldown,
        ).toBeCloseTo(prismGambler.BaseCooldown.pve * 1.6666666667, 2);
    });
    it.each([
        [4165710258, [1, 0.8, 1, 0.8]],
        [3573490508, [0.8, 0.8]],
        [1734674241, [0.5, 0.4, 0.5, 0.4]],
        [508515818, [1, 1, 0.8, 0.8]],
    ] as const)(
        'preserves the Prismatic PvP chunk energy penalty on override %i',
        (hash, expected) => {
            const row = (classData.Overrides as Override[]).find(
                (override) => override.Hash === hash,
            )!;
            expect(
                row.Rules.map(
                    (rule) => rule.ChunkEnergyOverride?.pvp ?? rule.ChunkEnergyOverride?.pve,
                ),
            ).toEqual(expected);
        },
    );
    // Exotic overrides use the current Exotic item hash; older item versions and the intrinsic
    // plug are aliases, and any combination of them applies the override once.
    it.each([
        [523456396, [90009855, 2445247031], 489583096, undefined, 70],
        [4165710258, [1322544481, 2471523345], 2868073560, 2529942645, 101.3],
        [1734674241, [1467044898, 185514250], 2868073561, 2529942645, 70],
        [508515818, [1619425569, 692285813], 2711519340, 2370269391, 42],
    ] as const)(
        'activates class Exotic %i once by its item, older items, or intrinsic plug',
        (item, aliases, abilityHash, superHash, cooldown) => {
            const source = classData as unknown as StatSource;
            expect(source.Overrides!.find(({ Hash }) => Hash === item)?.AlsoMatches).toEqual(
                aliases,
            );
            const ability = source.Abilities!.find(({ Hash }) => Hash === abilityHash)!;
            for (const activity of ['PVE', 'PVP'] as const) {
                for (const activeOverrides of [
                    [item],
                    ...aliases.map((alias) => [alias]),
                    [item, ...aliases, ...aliases],
                ]) {
                    const context = superHash === undefined ? {} : { superHash };
                    expect(
                        loadoutCooldown(source, ability, 0, {
                            activeOverrides,
                            activity,
                            ...context,
                        }),
                    ).toMatchObject({
                        cooldown:
                            activity === 'PVP'
                                ? roundValue(cooldown * Number(source.Fields.PVPCooldownScalar), 3)
                                : cooldown,
                        appliedOverrides: [item],
                    });
                }
            }
            if (superHash !== undefined) {
                expect(
                    loadoutCooldown(source, ability, 0, { activeOverrides: [item] })
                        .appliedOverrides,
                ).toEqual([]);
                expect(
                    loadoutCooldown(source, ability, 0, { activeOverrides: [item], superHash: 1 })
                        .appliedOverrides,
                ).toEqual([]);
            }
        },
    );
    it.each([
        [3960926756, [1321354573, 1667080810, 2663272110], 2370269390, 0.9157509158, 0.8241758242],
        [864224653, [2066430310, 1630940558], 2747500760, 0.9157509158, 0.9157509158],
    ] as const)(
        'activates Super Exotic %i once by its item, older items, or intrinsic plug',
        (item, aliases, superHash, pve, pvp) => {
            const source = superData as unknown as StatSource;
            expect(source.Overrides!.find(({ Hash }) => Hash === item)?.AlsoMatches).toEqual(
                aliases,
            );
            const ability = findSuper(source, superHash);
            for (const activeOverrides of [
                [item],
                ...aliases.map((alias) => [alias]),
                [item, ...aliases, ...aliases],
            ]) {
                expect(
                    loadoutCooldown(source, ability, 0, { activeOverrides }).appliedOverrides,
                ).toEqual([item]);
                expect(loadoutActiveRegen(source, ability, 100, { activeOverrides })).toBeCloseTo(
                    pve * 0.9 ** 2,
                    12,
                );
                expect(
                    loadoutActiveRegen(source, ability, 100, { activeOverrides, activity: 'PVP' }),
                ).toBeCloseTo(pvp * 1.15 ** 2, 12);
            }
        },
    );
    it("keeps Thruster at the Arbor Warden values when Drengr's Lash is also equipped", () => {
        const thruster = byHash(classSource, 2868073563);
        const drengrsLash = 1262901525;
        const read = (...activeOverrides: number[]) => [
            loadoutCooldown(classSource, thruster, 0, { activeOverrides }).cooldown,
            chunkEnergy(classSource, thruster, activeOverrides),
        ];
        expect(read()).toEqual([52.1, 1]);
        expect(read(drengrsLash)).toEqual([79.7, 0.8]);
        expect(read(ARBOR_WARDEN)).toEqual([70, 1]);
        expect(read(drengrsLash, ARBOR_WARDEN)).toEqual([70, 1]);
        // The plug counts as Arbor Warden too.
        expect(read(drengrsLash, 2445247031)).toEqual([70, 1]);
    });
    it('gives Bastion a PvP-only penalty alone, and its own values with Arbor Warden', () => {
        const towering = byHash(classSource, 2722641740);
        const rally = byHash(classSource, 2722641741);
        // `effectiveBase` is the ability's cooldown before the Crucible multiplier.
        const read = (ability: Ability, ...activeOverrides: number[]) => [
            ...(['PVE', 'PVP'] as const).map((activity) =>
                roundValue(
                    loadoutCooldown(classSource, ability, 0, { activeOverrides, activity })
                        .effectiveBase,
                    1,
                ),
            ),
            chunkEnergy(classSource, ability, activeOverrides),
        ];
        expect(read(towering, BASTION)).toEqual([101.3, 142.7, 0.5]);
        expect(read(rally, BASTION)).toEqual([55.1, 108, 0.5]);
        expect(read(towering, ARBOR_WARDEN)).toEqual([70, 70, 0.5]);
        expect(read(rally, ARBOR_WARDEN)).toEqual([38.1, 38.1, 1]);
        expect(read(towering, ARBOR_WARDEN, BASTION)).toEqual([100, 100, 0.5]);
        expect(read(rally, ARBOR_WARDEN, BASTION)).toEqual([80.1, 80.1, 1]);
    });
    it('slows passive recharge in PvP, and more on a Prismatic subclass', () => {
        const prismatic = [4282591831, 1616346845, 3893112950];
        const rate = (source: StatSource, activeOverrides: number[]) => {
            const ability = source.Abilities!.find(
                ({ Name, BaseCooldown }) =>
                    !/Frenzied|Needle/.test(Name) && BaseCooldown.pvp === undefined,
            )!;
            const [pve, pvp] = (['PVE', 'PVP'] as const).map(
                (activity) =>
                    loadoutCooldown(source, ability, 0, { activeOverrides, activity }).cooldown,
            );
            return pve! / pvp!;
        };
        for (const source of [grenadeSource, meleeSource, classSource]) {
            expect(rate(source, []), source.Name).toBeCloseTo(0.8, 4);
            for (const hash of prismatic)
                expect(rate(source, [hash]), source.Name).toBeCloseTo(0.64, 4);
        }
        const supers = superData as unknown as StatSource;
        expect(rate(supers, [])).toBeCloseTo(0.75, 4);
        for (const hash of prismatic) expect(rate(supers, [hash])).toBeCloseTo(0.7125, 4);
    });
    it('adds flat and scaled regeneration bonuses to the recharge rate', () => {
        const gain: Curve = { Values: Array.from({ length: 101 }, (_, x) => 0.4 + x / 200) };
        const bonus = (rule: Omit<Override['Rules'][number], 'Match'>): Override => ({
            Hash: 5,
            Name: 'Bonus',
            Rules: [{ Match: {}, ...rule }],
        });
        const cooldown = (overrides: Override[], stat: number, activity?: 'PVE' | 'PVP') =>
            calculateCooldown(
                ability,
                overrides,
                curve,
                stat,
                activity,
                {},
                {
                    energyGainScalar: gain,
                    pvpCooldownScalar: 1.25,
                },
            );
        const flat = bonus({ FlatRegenBonus: { pve: 0.25 } });
        const scaled = bonus({ ScaledRegenBonus: { pve: 0.5 } });
        // Stat 0 recharges at 1x and stat 100 at 2x here.
        expect(cooldown([flat], 0)).toEqual({
            cooldown: 80,
            effectiveBase: 100,
            appliedOverrides: [5],
        });
        expect(cooldown([flat], 100).cooldown).toBe(roundValue(100 / 2.25, 3));
        expect(cooldown([scaled], 0).cooldown).toBe(roundValue(100 / 1.2, 3));
        expect(cooldown([scaled], 100).cooldown).toBe(roundValue(100 / 2.45, 3));
        expect(cooldown([flat, { ...scaled, Hash: 6 }], 0).cooldown).toBe(
            roundValue(100 / 1.45, 3),
        );
        expect(cooldown([flat], 0, 'PVP').cooldown).toBe(100);
        expect(cooldown([bonus({ FlatRegenBonus: { pvp: 0.25 } })], 0)).toMatchObject({
            cooldown: 100,
            appliedOverrides: [],
        });
        expect(() => calculateCooldown(ability, [scaled], curve, 0)).toThrow('Energy gain curve');
    });
    it('matches the published Starfire Protocol and Eye of Another World bonuses', () => {
        const fusion = byHash(grenadeSource, 1013086087);
        const faster = (hash: number, stat: number) => {
            const read = (activeOverrides: number[]) =>
                loadoutCooldown(grenadeSource, fusion, stat, { activeOverrides }).cooldown;
            return roundValue((read([]) / read([hash]) - 1) * 100, 1);
        };
        // Starfire Protocol adds a flat 0.2, so it is worth less at a high stat.
        expect([faster(599049453, 0), faster(599049453, 100)]).toEqual([20, 7.3]);
        // Eye of Another World adds 0.5 × energy gain (0.4 to 0.9).
        expect([faster(925466717, 0), faster(925466717, 100)]).toEqual([20, 16.4]);
        const incendiary = byHash(grenadeSource, 2581086849);
        expect(
            loadoutCooldown(grenadeSource, incendiary, 0, { activeOverrides: [599049453] })
                .appliedOverrides,
        ).toEqual([]);
    });
    it('adds extra charges that keep the last recharge rate', () => {
        const active = (source: StatSource, ...hashes: number[]) =>
            source.Overrides!.filter(({ Hash }) => hashes.includes(Hash)) as Override[];
        const lightning = byHash(grenadeSource, 2994412667);
        expect(chargeScaling(lightning)).toEqual([1]);
        // Armamentarium and Touch of Thunder add up.
        expect(chargeScaling(lightning, active(grenadeSource, 2999866952, 1656549672))).toEqual([
            1, 1, 1,
        ]);
        const frenzied = byHash(meleeSource, 4094417246);
        expect(chargeScaling(frenzied, active(meleeSource, 4157369212))).toEqual([
            1, 1.35, 1.7, 1.7,
        ]);
        // Ophidia Spathe does not stack with Lightweight Knife's own two charges.
        const ophidia = active(meleeSource, 3642110725);
        expect(chargeScaling(byHash(meleeSource, 4016776974), ophidia)).toEqual([1, 1]);
        expect(chargeScaling(byHash(meleeSource, 4016776972), ophidia)).toEqual([1, 1]);
    });
    it('uses activity fallback, preserves zero and supports PvP-only replacements', () => {
        const overrides: Override[] = [
            {
                Hash: 20,
                Name: 'PvP only',
                Rules: [
                    { Match: {}, CooldownOverride: { pvp: 50 }, ChunkEnergyOverride: { pvp: 0 } },
                ],
            },
        ];
        expect(calculateCooldown(ability, overrides, curve, 0, 'PVE').cooldown).toBe(100);
        expect(calculateCooldown(ability, overrides, curve, 0, 'PVP').cooldown).toBe(50);
        expect(calculateChunkEnergy(ability, overrides, 'PVE')).toBe(0.5);
        expect(calculateChunkEnergy(ability, overrides, 'PVP')).toBe(0);
        const superAbility: SuperAbility = {
            Hash: 1,
            Name: 'S',
            BaseCooldown: { pve: 100 },
            ActiveRegenScalar: { pve: 2 },
        };
        expect(calculateActiveRegen(superAbility, curve, 0, [], 'PVP')).toBe(2);
        expect(
            calculateActiveRegen(
                superAbility,
                curve,
                0,
                [
                    {
                        Hash: 20,
                        Name: 'Suppress PvP only',
                        Rules: [{ Match: { Super: 1 }, ActiveRegenOverride: { pvp: 0 } }],
                    },
                ],
                'PVP',
            ),
        ).toBe(0);
    });
    it('applies only the explicit loadout overrides and uses collection order', () => {
        const source = fixture().stats.find((s) => s.Name === 'Super')!;
        const superAbility = findSuper(source);
        source.Overrides = [
            {
                Hash: 10,
                Name: 'First',
                Rules: [
                    {
                        Match: {},
                        CooldownOverride: { pve: 100 },
                        ActiveRegenOverride: { pve: 0.6 },
                    },
                ],
            },
            {
                Hash: 20,
                Name: 'Second',
                Rules: [
                    { Match: {}, CooldownOverride: { pve: 80 }, ActiveRegenOverride: { pve: 0.8 } },
                ],
            },
            {
                Hash: 30,
                Name: 'Inactive',
                Rules: [
                    { Match: {}, CooldownOverride: { pve: 40 }, ActiveRegenOverride: { pve: 0.4 } },
                ],
            },
        ];
        const options = { activeOverrides: [20, 10] };
        expect(loadoutCooldown(source, superAbility, 0).cooldown).toBe(200);
        expect(loadoutCooldown(source, superAbility, 0, options)).toMatchObject({
            cooldown: 80,
            appliedOverrides: [10, 20],
        });
        expect(loadoutActiveRegen(source, superAbility, 0)).toBe(1);
        expect(loadoutActiveRegen(source, superAbility, 0, options)).toBe(0.8);
    });
    it('supports PvP base cooldowns, cooldown overrides, and scalars when activity is PVP', () => {
        const pvpAbility = {
            Hash: 10,
            Name: "Acrobat's Dodge",
            BaseCooldown: { pve: 73, pvp: 148.5 },
            ChunkEnergyScalar: { pve: 0.7 },
        };
        const pvpOverride: Override = {
            Hash: 20,
            Name: 'Bastion',
            Rules: [
                {
                    Match: { Ability: 10 },
                    CooldownOverride: { pve: 108, pvp: 135 },
                    Scalar: { pvp: 1.1 },
                },
            ],
        };
        expect(calculateCooldown(pvpAbility, [], curve, 0, 'PVE').cooldown).toBe(73);
        expect(calculateCooldown(pvpAbility, [], curve, 0, 'PVP').cooldown).toBe(148.5);
        expect(calculateCooldown(pvpAbility, [pvpOverride], curve, 0, 'PVE').cooldown).toBe(108);
        expect(calculateCooldown(pvpAbility, [pvpOverride], curve, 0, 'PVP').cooldown).toBeCloseTo(
            135 * 1.1,
            12,
        );
    });
    it.each([0, 50, 100, 200])(
        'keeps Super cooldown fixed at stat %i, including overrides',
        (statValue) => {
            const source = fixture().stats.find((s) => s.Name === 'Super')!;
            const superAbility = findSuper(source);
            expect(source.Fields).not.toHaveProperty('CooldownScalars');
            expect(effectiveCooldown(source, superAbility, statValue).cooldown).toBe(200);
            expect(calculateCooldown(superAbility, [], curve, statValue).cooldown).toBe(200);
            expect(
                effectiveCooldown(source, superAbility, statValue, [
                    {
                        Hash: 3,
                        Name: 'Scale',
                        Rules: [{ Match: { Ability: superAbility.Hash }, Scalar: { pve: 0.5 } }],
                    },
                    {
                        Hash: 4,
                        Name: 'Replace',
                        Rules: [{ Match: {}, CooldownOverride: { pve: 80 }, Scalar: { pve: 2 } }],
                    },
                ]).cooldown,
            ).toBe(80);
        },
    );
    it.each([0, 100, 200])(
        'uses identity scaling without a cooldown curve at stat %i',
        (statValue) => {
            const source = fixture().stats.find((s) => s.Name === 'Melee')!;
            delete source.Fields.CooldownScalars;
            const overrides: Override[] = [
                { Hash: 3, Name: 'Replace', Rules: [{ Match: {}, CooldownOverride: { pve: 80 } }] },
                {
                    Hash: 4,
                    Name: 'Scale',
                    Rules: [{ Match: { Ability: ability.Hash }, Scalar: { pve: 0.5 } }],
                },
            ];
            expect(calculateCooldown(ability, [], undefined, statValue).cooldown).toBe(100);
            expect(effectiveCooldown(source, ability, statValue).cooldown).toBe(100);
            expect(effectiveCooldown(source, ability, statValue, overrides).cooldown).toBe(40);
            expect(() => calculateCooldown(ability, [], undefined, NaN)).toThrow('finite');
        },
    );
});
describe('locale helpers', () => {
    it('extracts unique placeholders and recognizes the declarative formatting token list', () => {
        expect(extractPlaceholders('{{HP}} {{ HP }} {{Value}} {{Value|ScalarPercent}}')).toEqual([
            'HP',
            'Value',
            'Value|ScalarPercent',
        ]);
        expect(FORMATTING_TOKENS.Scalar).toBe('\u00d7');
        expect(
            validatePlaceholders(
                Object.keys(FORMATTING_TOKENS)
                    .map((k) => '{{' + k + '}}')
                    .join(' '),
                [],
            ),
        ).toEqual([]);
        expect(validatePlaceholders('{{Good}} {{Bad}}', ['Good'])).toEqual([
            expect.objectContaining({ message: 'Unknown placeholder {{Bad}}', severity: 'error' }),
        ]);
        expect(validatePlaceholders('{{Value|ScalarPercent}}', ['Value'])).toEqual([]);
        expect(
            validatePlaceholders('{{Value|Percent}} {{Missing|ScalarPercent}}', ['Value']),
        ).toEqual([
            expect.objectContaining({
                message: 'Unknown placeholder formatter in {{Value|Percent}}',
                severity: 'error',
            }),
            expect.objectContaining({
                message: 'Unknown placeholder {{Missing}}',
                severity: 'error',
            }),
        ]);
    });
    it('uses the same delimiter and formatter rules for validation and rendering', () => {
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        const stat = statRegistry.find((s) => s.name === 'Melee')!;
        const spec = {
            ...stat,
            fields: [...stat.fields, { key: 'Text', kind: 'string' as const, description: '' }],
        };
        const text = '{{EnergyGainScalar|ScalarPercent}}{{Time}} {{Text|ScalarPercent}} {{Cooldown';
        expect(validatePlaceholders(text, spec.fields).map((issue) => issue.message)).toEqual([
            'ScalarPercent requires a numeric field in {{Text|ScalarPercent}}',
            'Malformed placeholder delimiters or missing name',
        ]);
        expect(validatePlaceholders('{{AbilityName|ScalarPercent}}', spec.fields)).toHaveLength(1);
        expect(validatePlaceholders('Extra }}', spec.fields)).toHaveLength(1);
        expect(renderTooltip(text, source, spec, 0, { Text: 1, Cooldown: 12 })).toBe(
            '100%s {{Text|ScalarPercent}} {{Cooldown',
        );
    });
    it('squares a scalar for energy from damage', () => {
        const source = superData as unknown as StatSource;
        const spec = statRegistry.find((s) => s.name === 'Super')!;
        const text = '{{EnergyGainScalar|SquaredPercent}}|{{PVPEnergyGainScalar|SquaredPercent}}';
        expect(validatePlaceholders(text, spec.fields)).toEqual([]);
        expect(renderTooltip(text, source, spec, 0)).toBe('16%|16%');
        expect(renderTooltip(text, source, spec, 50)).toBe('42.15%|59.86%');
        expect(renderTooltip(text, source, spec, 150)).toBe('81%|132.25%');
    });
    it('renders locale IDs and offset-domain curves', () => {
        expect(resolveLocale({ Melee: { Overview: 'Text' } }, 'Melee.Overview')).toBe('Text');
        expect(resolveLocale({}, 'Missing')).toBeUndefined();
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        source.Fields.PVEMeleeDamageIncrease = {
            Values: Array.from({ length: 100 }, (_, i) => i),
        };
        const spec = {
            name: 'Melee',
            hash: source.Hash,
            fields: [
                {
                    key: 'PVEMeleeDamageIncrease',
                    kind: 'curve' as const,
                    description: '',
                    domain: [101, 200] as const,
                },
            ],
            collections: {},
        };
        expect(
            renderTooltip(
                '{{PVEMeleeDamageIncrease}}{{Percent}} {{AbilityName}} {{AbilityName}} {{Unknown}}',
                source,
                spec,
                150,
                { AbilityName: 'Manifest ability', ChargeCount: 2 },
            ),
        ).toBe('49% Manifest ability Manifest ability {{Unknown}}');
        expect(
            renderTooltip('{{AbilityName}} {{ChargeCount}} {{Unknown}}', source, spec, 150, {
                ChargeCount: 2,
            }),
        ).toBe('{{AbilityName}} 2 {{Unknown}}');
        expect(renderTooltip('{{PVEMeleeDamageIncrease}}', source, spec, 201)).toBe('99');
    });
    it.each([
        [1, '100%'],
        [0.01, '1%'],
        [0.856, '85.6%'],
        [0.29, '29%'],
    ])('formats explicit scalar percentages: %s -> %s', (scalar, expected) => {
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        source.Fields.EnergyGainScalar = { Values: Array(101).fill(scalar) };
        const spec = {
            name: 'Melee',
            hash: source.Hash,
            fields: [
                {
                    key: 'EnergyGainScalar',
                    kind: 'curve' as const,
                    description: '',
                    domain: [0, 100] as const,
                },
            ],
            collections: {},
        };
        expect(renderTooltip('{{EnergyGainScalar|ScalarPercent}}', source, spec, 0)).toBe(expected);
        expect(renderTooltip('{{EnergyGainScalar}}', source, spec, 0)).toBe(String(scalar));
        expect(renderTooltip('{{EnergyGainScalar}}{{Percent}}', source, spec, 0)).toBe(
            String(scalar) + '%',
        );
    });
});

describe('ChargeList formatter', () => {
    it('lists the increase per stored charge and the matching charge counts', () => {
        expect(formatChargeList([1, 1.415, 2.25])).toEqual({
            ChargeBasedScaling: '0%|41.5%|125%',
            ChargeCount: '0|1|2',
        });
    });

    it('is valid only on the charge tokens', () => {
        expect(
            validatePlaceholders(
                '{{ChargeBasedScaling|ChargeList}} {{ChargeCount|ChargeList}}',
                [],
            ),
        ).toEqual([]);
        expect(validatePlaceholders('{{Value|ChargeList}}', ['Value'])).toEqual([
            expect.objectContaining({
                message: 'Unknown placeholder formatter in {{Value|ChargeList}}',
            }),
        ]);
    });

    it('renders from the supplied context and leaves the token without one', () => {
        const source = fixture().stats.find((s) => s.Name === 'Melee')!;
        const spec = statRegistry.find((s) => s.name === 'Melee')!;
        const text = 'by {{ChargeBasedScaling|ChargeList}} with {{ChargeCount|ChargeList}}';
        expect(renderTooltip(text, source, spec, 0, formatChargeList([1, 1.35, 1.7]))).toBe(
            'by 0%|35%|70% with 0|1|2',
        );
        expect(renderTooltip(text, source, spec, 0)).toBe(text);
    });
});
