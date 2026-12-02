import type { Ref } from 'react';
import { statKey, statNames } from './data';

const statHashLines = statNames
    .map((stat) => '    ' + stat + ': ' + JSON.stringify(statKey(stat)) + ',')
    .join('\n');

const wiring = [
    {
        title: 'Stat strip & tooltips',
        description:
            'Read the stat by its decimal-string manifest hash. Tooltip fields are locale IDs. Resolve the matching English string, look up numeric tokens against their curve domain, and pass in the selected ability’s cooldown, charge list and duration as context.',
        code: `import type { CharacterStatInfo } from './character-stats';

const statKeys = {
${statHashLines}
} as const satisfies Record<string, keyof CharacterStatInfo>;

const grenade = data[statKeys.Grenade];
const localeId = points > 100
    ? grenade.EnhancedStatTooltip
    : grenade.BaseStatTooltip;
const energyScalar = grenade.EnergyGainScalar[clamp(points, 0, 100)];
// ScalarPercent displays energyScalar * 100 with "%".
// Time and Percent suffix numeric values as-is.
// ChargeList displays (rate - 1) * 100 per stored charge, joined by "|".
// Read timed Super copy through Abilities[i].EnhancedDurationTooltip.`,
    },
    {
        title: 'Cooldowns, overrides & charge recharge',
        description:
            'Use the equipped ability, subclass, and Super hashes to match selectors. An empty Match selects every loadout. Read overrides and their rules in source order. The last matching replacement wins, and every matching cooldown scalar multiplies the selected base.',
        code: `const ability = stat.Abilities.find(a => a.Hash === abilityHash);
if (!ability) throw new Error('Unknown ability');
const forActivity = (value?: { pve?: number; pvp?: number }) =>
    pvp ? value?.pvp ?? value?.pve : value?.pve;

const matches = (match: { Ability?: number; Subclass?: number; Super?: number }, hash: number) =>
    (match.Ability === undefined || match.Ability === hash) &&
    (match.Subclass === undefined || match.Subclass === subclassHash) &&
    (match.Super === undefined || match.Super === superHash);

const matched = stat.Overrides
    .filter(o => equippedHashes.has(o.Hash) || o.AlsoMatches?.some(h => equippedHashes.has(h)))
    .flatMap(o => o.Rules.filter(r => matches(r.Match, ability.Hash)));

let base = forActivity(ability.BaseCooldown)!;
let chunk = forActivity(ability.ChunkEnergyScalar)!;
for (const rule of matched) {
    base = forActivity(rule.CooldownOverride) ?? base;
    chunk = forActivity(rule.ChunkEnergyOverride) ?? chunk;
}
for (const rule of matched) base *= forActivity(rule.Scalar) ?? 1;
const cooldown = Number((base * stat.CooldownScalars[clamp(points, 0, 100)]).toFixed(3));
const chargeSeconds = ability.ChargeBasedScaling?.map(rate => cooldown / rate);`,
    },
    {
        title: 'Super, Health & Weapons',
        description:
            'Super passive cooldown uses the same base replacement and scalar order, with a stat multiplier of 1. For active regen, use the last matched override value for the activity before applying the Super energy curve. Preserve raw Health, Shields, and PvE health resistance as separate values.',
        code: `const superStat = data['${statKey('Super')}'];
const health = data['${statKey('Health')}'];
const weapons = data['${statKey('Weapons')}'];
const ability = superStat.Abilities.find(a => a.Hash === superHash);
if (!ability) throw new Error('Unknown Super');
let abilityRegen = forActivity(ability.ActiveRegenScalar)!;
for (const override of superStat.Overrides) {
    if (!equippedHashes.has(override.Hash) &&
        !override.AlsoMatches?.some(h => equippedHashes.has(h))) continue;
    for (const rule of override.Rules) {
        if (matches(rule.Match, ability.Hash))
            abilityRegen = forActivity(rule.ActiveRegenOverride) ?? abilityRegen;
    }
}
const regen = abilityRegen * (pvp ? superStat.PVPEnergyGainScalar : superStat.EnergyGainScalar)[baseIndex];
const duration = ability.BaseDuration === undefined ? undefined
    : Number((ability.BaseDuration * (1 + superStat.SuperDurationIncrease[enhancedIndex] / 100)).toFixed(2));

const healthHP = pvp ? health.PVPHealthHP : health.PVEHealthHP;
const shieldHP = health.BaseShieldHP + (pvp ? 0 : health.PVEBonusShieldHP[healthEnhancedIndex]);
// Health: PVEDamageResistance, FlinchResistance, OrbOfPowerHealthRestore.
// Weapons: ReloadSpeed, Handling and NonBossDamageIncrease use the base index.
// SpecialDamageIncrease, PowerDamageIncrease, PVPDamageIncrease and
// LargeAmmoBrickChance use the enhanced index.`,
    },
    {
        title: 'Movement & ground jump',
        description:
            'Resolve active Sources from equipped items and the held weapon. Match Hash or AlsoMatches once per source. Select Effects.Values by the one-based stack count, using BoostedValues when all BoostRequiresAll items are equipped.',
        code: `const { Rules, Classes, Sources } = data.Movement;
const guardian = Classes.find(c => c.ClassHash === classHash);
if (!guardian) throw new Error('Unknown class');
const base = forActivity(guardian.BaseMobility)!;
// For equipableItemSet sources, count equipped items whose Manifest set hash
// matches source.Hash. Activate source.PerkHash at source.RequiredPieces.
// Sublime Transit needs four Per Audacia pieces and grants +15 Mobility and an 8.5 m/s sprint floor.
const activeSets = Sources.filter(source =>
    source.RefType === 'equipableItemSet' &&
    source.RequiredPieces !== undefined &&
    (equippedSetCounts.get(source.Hash) ?? 0) >= source.RequiredPieces);
const mobility = clamp(base + mobilityDeltas, 0, Rules.MaxMobility);

// Start with WalkSpeed[mobility]. Apply StrafeMultiplier for Backward or
// Sideways and CrouchMultiplier when crouched. Then apply lane additive bonuses.
// Sprint: max(guardian.BaseSprintSpeed, activeSprintBoost).
// Use Forward + Standing for sprint. LongitudinalMultiplier covers Forward
// and Backward. SidewaysMultiplier covers Sideways. Standing-only penalties
// apply only while standing. Then apply ForwardSpeedCap and any
// applicable StrafeSpeedCap or CrouchSpeedCap (the lowest applicable cap wins).
const tap = Rules.TapJumpHeight[mobility] * jumpHeightMultiplier;
const holdMin = Rules.HoldJumpHeightMin[mobility] * jumpHeightMultiplier;
const holdMax = Rules.HoldJumpHeightMax[mobility] * jumpHeightMultiplier;`,
    },
    {
        title: 'Breakpoints & marginal gains',
        description:
            'Use each benefit’s own domain. Sample the full stat range through the same calculation used for the live value, then subtract the current result from the target result.',
        code: `const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.trunc(value)));
const baseIndex = clamp(points, 0, 100);
const enhancedIndex = clamp(points, 100, 200) - 100;

const at = (value: number) => grenade.PVEGrenadeDamageIncrease[clamp(value, 100, 200) - 100];
const nextTen = at(Math.min(points + 10, 200)) - at(points);
const to200 = at(200) - at(points);`,
    },
];

export function PartnerSpec({ ref }: { ref: Ref<HTMLDetailsElement> }) {
    return (
        <details className="panel partner-spec" id="partner-spec" ref={ref}>
            <summary>
                <span>
                    <span className="spec-title">How to wire this</span>
                    <span className="spec-subtitle">
                        Field maps and formulas for CharacterStatInfo.json
                    </span>
                </span>
                <span className="spec-chevron" aria-hidden="true">
                    ⌄
                </span>
            </summary>
            <div className="spec-body">
                <p>
                    The examples use the expanded arrays and locale IDs described in{' '}
                    <code>character-stats.d.ts</code>.
                </p>
                {wiring.map(({ title, description, code }) => (
                    <details key={title}>
                        <summary>{title}</summary>
                        <p>{description}</p>
                        <pre tabIndex={0} aria-label={title + ' code example'}>
                            <code>{code}</code>
                        </pre>
                    </details>
                ))}
                <div className="spec-links">
                    <a href="https://github.com/Database-Clarity/Character-Stats/blob/master/character-stats.d.ts">
                        TypeScript declarations
                    </a>
                    <a href="https://github.com/Database-Clarity/Character-Stats/blob/master/schema.json">
                        JSON schema
                    </a>
                    <a href="https://github.com/Database-Clarity/Character-Stats/blob/master/locale/en.json">
                        English locale
                    </a>
                </div>
            </div>
        </details>
    );
}
