import {
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    movementJumpHeight,
    movementSpeed,
    type ActivityMode,
    type MovementSpeedInput,
} from '../core/calc';
import { evaluateCurve, type Curve } from '../core/curves';
import type { Ability, Override } from '../core/entities';
import { formatChargeList, renderTooltip, resolveLocale } from '../core/locale';
import { locale, movement, stats, type AbilityStat, type Stat } from './data';
import { activeOverrides, selectedAbility, type Loadout } from './loadout';

export function fieldValue(stat: Stat, key: string, value: number): number {
    const { source, spec } = stats[stat];
    const field = spec.fields.find((field) => field.key === key);
    const data = source.Fields[key];
    if (typeof data === 'number') return data;
    if (!field?.domain || !data) throw new Error('Missing numeric field ' + stat + '.' + key);
    const [min, max] = field.domain;
    return evaluateCurve(
        data as Curve,
        Math.min(max, Math.max(min, Math.trunc(value))),
        field.domain,
    );
}

export function chunkEnergy(
    ability: Ability,
    overrides: readonly Override[],
    activity: ActivityMode,
): number {
    let scalar =
        activity === 'PVP'
            ? (ability.PVPChunkEnergyScalar ?? ability.ChunkEnergyScalar)
            : ability.ChunkEnergyScalar;
    for (const override of overrides) {
        const values =
            activity === 'PVP'
                ? (override.PVPChunkEnergyOverride ?? override.ChunkEnergyOverride)
                : override.ChunkEnergyOverride;
        override.Requirements.forEach((requirement, index) => {
            if (requirement === 0 || requirement === ability.Hash)
                scalar = values?.[index] ?? scalar;
        });
    }
    return scalar;
}

export function abilityResult(loadout: Loadout, stat: AbilityStat, value = loadout.points[stat]) {
    const ability = selectedAbility(loadout, stat);
    const { source } = stats[stat];
    const { activity } = loadout;
    const overrides = activeOverrides(loadout, stat);
    const options = { activity, activeOverrides: overrides.map(({ Hash }) => Hash) };
    const result = loadoutCooldown(source, ability, value, options);
    const base =
        activity === 'PVP'
            ? (ability.PVPBaseCooldown ?? ability.BaseCooldown)
            : ability.BaseCooldown;
    const applied = overrides.filter(({ Hash }) => result.appliedOverrides.includes(Hash));
    if ('ActiveRegenScalar' in ability) {
        return {
            kind: 'super' as const,
            ability,
            base,
            ...result,
            applied,
            regen: loadoutActiveRegen(source, ability, value, options),
            duration: effectiveSuperDuration(source, ability, value),
        };
    }
    return {
        kind: 'ability' as const,
        ability,
        base,
        ...result,
        applied,
        chunk: chunkEnergy(ability, overrides, activity),
        charges: ability.ChargeBasedScaling?.map((rate, stored) => ({
            stored,
            rate,
            seconds: result.cooldown / rate,
        })),
    };
}

export function tooltipEntries(loadout: Loadout, stat: Stat, enhanced: boolean) {
    const { source, spec } = stats[stat];
    const value = loadout.points[stat];
    const context: Record<string, string | number> = {};
    const keys = [stat + (enhanced ? '.EnhancedStatTooltip' : '.BaseStatTooltip')];
    if (stat === 'Melee' || stat === 'Super' || stat === 'Class' || stat === 'Grenade') {
        const result = abilityResult(loadout, stat);
        context.AbilityName = result.ability.Name;
        context.Cooldown = result.cooldown;
        if (result.kind === 'ability' && result.ability.ChargeBasedScaling?.length) {
            Object.assign(context, formatChargeList(result.ability.ChargeBasedScaling));
            keys.push('ChargeBasedScaling');
        }
        if (
            result.kind === 'super' &&
            result.duration !== undefined &&
            result.ability.BaseDuration !== undefined
        ) {
            context.BaseDuration = result.ability.BaseDuration;
            context.SuperDuration = result.duration;
            if (result.ability.EnhancedDurationTooltip) {
                keys.push(result.ability.EnhancedDurationTooltip);
            }
        }
    }
    return keys.flatMap((id) => {
        const template = resolveLocale(locale, id);
        return template
            ? [{ id, template, rendered: renderTooltip(template, source, spec, value, context) }]
            : [];
    });
}

const speedLanes = [
    { label: 'Sprint', direction: 'Forward', posture: 'Standing', sprint: true },
    { label: 'Walk', direction: 'Forward', posture: 'Standing' },
    { label: 'Strafe', direction: 'Strafe', posture: 'Standing' },
    { label: 'Crouch', direction: 'Forward', posture: 'Crouched' },
] as const satisfies readonly ({ label: string } & Omit<
    MovementSpeedInput,
    'classHash' | 'activity' | 'sources'
>)[];

export function movementResult(loadout: Loadout) {
    const character = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
    const input = {
        classHash: character.ClassHash,
        activity: loadout.activity,
        sources: loadout.movement,
    };
    const base = movementJumpHeight({ ...input, sources: [] }, movement).mobility;
    const jump = movementJumpHeight(input, movement);
    const max = movement.Rules.MaxMobility;
    const referenceHoldMax = evaluateCurve(movement.Rules.HoldJumpHeightMax, max, [0, 100]);
    const deltas = loadout.movement.flatMap((active) => {
        const source = movement.Sources.find(({ Hash }) => Hash === active.hash)!;
        const effect = source.Effects.find(({ Type }) => Type === 'Mobility');
        if (!effect) return [];
        const values = active.boosted ? (effect.BoostedValues ?? effect.Values) : effect.Values;
        const delta = values[Math.min(active.stacks ?? 1, values.length) - 1]!;
        return [{ name: source.Name, delta }];
    });
    return {
        base,
        jump,
        deltas,
        uncapped: base + deltas.reduce((total, { delta }) => total + delta, 0),
        max,
        jumpScale: Math.max(jump.holdMax, referenceHoldMax),
        speeds: speedLanes.map(({ label, ...lane }) => ({
            label,
            ...movementSpeed({ ...input, ...lane }, movement),
        })),
    };
}

export interface Metric {
    label: string;
    unit: 's' | '%' | '%/s' | 'HP';
    at: (value: number) => number;
}

export function metricsFor(loadout: Loadout, stat: Stat): Metric[] {
    const { activity } = loadout;
    const pvp = activity === 'PVP';
    const metric = (label: string, unit: Metric['unit'], field: string): Metric => ({
        label,
        unit,
        at: (value) => fieldValue(stat, field, value),
    });

    switch (stat) {
        case 'Health':
            return [
                metric('ADS flinch resistance', '%', 'FlinchResistance'),
                metric('Orb heal', 'HP', 'OrbOfPowerHealthRestore'),
                metric('Shield recharge delay', 's', 'ShieldRechargeDelay'),
                metric('Shield recharge rate', '%/s', 'ShieldRechargeSpeed'),
                ...(pvp ? [] : [metric('Bonus shield', 'HP', 'PVEBonusShieldHP')]),
            ];
        case 'Weapons':
            return [
                metric('Reload animation reduction', '%', 'ReloadSpeed'),
                metric('Handling animation reduction', '%', 'Handling'),
                ...(pvp
                    ? [metric('Damage vs. players', '%', 'PVPDamageIncrease')]
                    : [
                          metric('Minor and Elite damage', '%', 'NonBossDamageIncrease'),
                          metric('Primary and Special vs. bosses', '%', 'SpecialDamageIncrease'),
                          metric('Power vs. bosses', '%', 'PowerDamageIncrease'),
                          metric('Large Ammo Brick chance', '%', 'LargeAmmoBrickChance'),
                      ]),
            ];
        case 'Super': {
            const timed = abilityResult(loadout, stat);
            return [
                {
                    label: 'Passive cooldown',
                    unit: 's',
                    at: (value) => abilityResult(loadout, stat, value).cooldown,
                },
                {
                    label: 'Active Super regen',
                    unit: '%',
                    at: (value) => {
                        const result = abilityResult(loadout, stat, value);
                        return result.kind === 'super' ? result.regen * 100 : 0;
                    },
                },
                metric('Super damage', '%', pvp ? 'PVPSuperDamageIncrease' : 'SuperDamageIncrease'),
                ...(timed.kind === 'super' && timed.duration !== undefined
                    ? [
                          {
                              label: 'Super duration',
                              unit: 's' as const,
                              at: (value: number) =>
                                  effectiveSuperDuration(stats.Super.source, timed.ability, value)!,
                          },
                      ]
                    : []),
            ];
        }
        default:
            return [
                {
                    label: 'Passive cooldown',
                    unit: 's',
                    at: (value) => abilityResult(loadout, stat, value).cooldown,
                },
                {
                    label: 'External energy gain',
                    unit: '%',
                    at: (value) => fieldValue(stat, 'EnergyGainScalar', value) * 100,
                },
                metric(
                    'Ability damage',
                    '%',
                    activity + stat + (stat === 'Class' ? 'Ability' : '') + 'DamageIncrease',
                ),
                ...(stat === 'Class'
                    ? [metric('Overshield', 'HP', activity + 'OvershieldHP')]
                    : []),
            ];
    }
}
