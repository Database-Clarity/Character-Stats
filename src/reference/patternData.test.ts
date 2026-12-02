import { calculateChunkEnergy } from '../core/calc';
import { describe, expect, it } from 'vitest';
import { effectiveCooldown, effectiveSuperDuration } from '../core/calc';
import { formatChargeList } from '../core/locale';
import { abilityStats, movement, statNames, stats } from './data';
import { activeOverrides, presets, selectedAbility } from './loadout';
import {
    abilityResult,
    fieldValue,
    metricsFor,
    movementResult,
    tooltipEntries,
} from './patternData';

describe('reference calculations', () => {
    it('renders every stat tier without unresolved tokens and samples every preset metric', () => {
        for (const { loadout } of presets) {
            for (const activity of ['PVE', 'PVP'] as const) {
                const build = { ...loadout, activity };
                for (const stat of statNames) {
                    for (const enhanced of [false, true]) {
                        const entries = tooltipEntries(build, stat, enhanced);
                        expect(entries.length).toBeGreaterThan(0);
                        expect(entries.every(({ rendered }) => !rendered.includes('{{'))).toBe(
                            true,
                        );
                    }
                    for (const { at } of metricsFor(build, stat)) {
                        expect(
                            [0, 70, 100, 150, 200].every((points) => Number.isFinite(at(points))),
                        ).toBe(true);
                    }
                }
                for (const stat of abilityStats) {
                    expect(abilityResult(build, stat).cooldown).toBe(
                        effectiveCooldown(
                            stats[stat].source,
                            selectedAbility(build, stat),
                            build.points[stat],
                            activeOverrides(build, stat),
                            activity,
                        ).cooldown,
                    );
                }
            }
        }
    });

    it('fills timed Super duration and uses real charge scalars in the tooltip and schedule', () => {
        const solar = presets[0]!.loadout;
        const superAbility = selectedAbility(solar, 'Super');
        if (!('ActiveRegenScalar' in superAbility)) throw new Error('Expected Super');
        const duration = effectiveSuperDuration(
            stats.Super.source,
            superAbility,
            solar.points.Super,
        );
        expect(tooltipEntries(solar, 'Super', true).at(-1)?.rendered).toContain(duration + 's');

        const titan = presets[2]!.loadout;
        const melee = abilityResult(titan, 'Melee');
        if (melee.kind !== 'ability' || !melee.ability.ChargeBasedScaling)
            throw new Error('Expected charge-based melee');
        const { ChargeBasedScaling } = formatChargeList(melee.ability.ChargeBasedScaling);
        expect(tooltipEntries(titan, 'Melee', true).at(-1)?.rendered).toContain(ChargeBasedScaling);
        expect(melee.charges?.map(({ seconds }) => seconds)).toEqual(
            melee.ability.ChargeBasedScaling.map((rate) => melee.cooldown / rate),
        );
    });

    it('applies activity-specific chunk replacements in row and source order, preserving zero', () => {
        const ability = {
            Name: 'Example',
            Hash: 12,
            BaseCooldown: { pve: 10 },
            ChunkEnergyScalar: { pve: 1, pvp: 0.9 },
        };
        const first = {
            Name: 'First',
            Hash: 1,
            Rules: [
                { Match: {}, ChunkEnergyOverride: { pve: 0.8, pvp: 0.4 } },
                { Match: { Ability: 12 }, ChunkEnergyOverride: { pve: 0.6, pvp: 0 } },
            ],
        };
        const second = {
            Name: 'Second',
            Hash: 2,
            Rules: [{ Match: { Ability: 13 }, ChunkEnergyOverride: { pve: 0.2 } }],
        };
        expect(calculateChunkEnergy(ability, [first, second], 'PVE')).toBe(0.6);
        expect(calculateChunkEnergy(ability, [first, second], 'PVP')).toBe(0);
        expect(calculateChunkEnergy(ability, [second], 'PVP')).toBe(ability.ChunkEnergyScalar.pvp);
    });

    it('tracks stacked and boosted Mobility deltas before capping and reports exact jump bounds', () => {
        const max = presets[3]!.loadout;
        const result = movementResult(max);
        expect(result.uncapped).toBeGreaterThan(result.max);
        expect(result.jump.mobility).toBe(result.max);
        expect(result.speeds.find(({ label }) => label === 'Sprint')?.cappedBy).toBe(
            'ForwardSpeedCap',
        );
        expect(result.jump.tap).toBeLessThan(result.jump.holdMin);
        expect(result.jump.holdMin).toBeLessThan(result.jump.holdMax);

        const enhanced = movement.Sources.find(({ Name }) => Name === 'Enhanced Athletics')!;
        const mida = movement.Sources.find(({ Name }) => Name === 'MIDA Synergy (Macro-Tool)')!;
        const boosted = movementResult({
            ...presets[0]!.loadout,
            movement: [
                { hash: enhanced.Hash, stacks: 2 },
                { hash: mida.Hash, boosted: true },
            ],
        });
        expect(boosted.deltas.map(({ delta }) => delta)).toEqual([
            enhanced.Effects.find(({ Type }) => Type === 'Mobility')!.Values[1],
            mida.Effects.find(({ Type }) => Type === 'Mobility')!.BoostedValues![0],
        ]);
        expect(boosted.jump.mobility).toBe(boosted.uncapped);
    });

    it('uses the registry domain for both base and enhanced curves', () => {
        expect(fieldValue('Weapons', 'ReloadSpeed', 200)).toBe(
            fieldValue('Weapons', 'ReloadSpeed', 100),
        );
        expect(fieldValue('Weapons', 'LargeAmmoBrickChance', 70)).toBe(
            fieldValue('Weapons', 'LargeAmmoBrickChance', 100),
        );
        expect(fieldValue('Weapons', 'LargeAmmoBrickChance', 200)).toBeGreaterThan(
            fieldValue('Weapons', 'LargeAmmoBrickChance', 100),
        );
    });
});
