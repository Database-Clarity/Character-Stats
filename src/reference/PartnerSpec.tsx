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
// Read timed Super copy through SuperAbilities[i].EnhancedDurationTooltip.`,
    },
    {
        title: 'Cooldowns, overrides & charge recharge',
        description:
            'Ability lists and overrides are nested under the stat. Resolve equipped passives first, then match their Requirements against the ability hash. A zero requirement matches any ability. Resolve subclass exclusions from the player’s loadout before composition.',
        code: `const ability = stat.Abilities.find(a => a.Hash === abilityHash);
const matched = stat.Overrides.filter(o => equippedHashes.has(o.Hash))
    .map(o => ({ o, rows: o.Requirements.flatMap((r, i) =>
        r === 0 || r === abilityHash ? [i] : []) }))
    .filter(({ rows }) => rows.length > 0);

let base = pvp ? ability.PVPBaseCooldown ?? ability.BaseCooldown : ability.BaseCooldown;
let chunk = pvp
    ? ability.PVPChunkEnergyScalar ?? ability.ChunkEnergyScalar
    : ability.ChunkEnergyScalar;
for (const { o, rows } of matched) {
    const replacement = pvp ? o.PVPCooldownOverride ?? o.CooldownOverride : o.CooldownOverride;
    base = replacement ?? base;
    const chunks = pvp ? o.PVPChunkEnergyOverride ?? o.ChunkEnergyOverride : o.ChunkEnergyOverride;
    for (const i of rows) chunk = chunks?.[i] ?? chunk;
}
for (const { o, rows } of matched) {
    const scalars = pvp ? o.PVPScalar ?? o.Scalar : o.Scalar;
    for (const i of rows) base *= scalars?.[i] ?? 1;
}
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
const ability = superStat.SuperAbilities.find(a => a.Hash === superHash);
let abilityRegen = pvp ? ability.PVPActiveRegenScalar ?? ability.ActiveRegenScalar : ability.ActiveRegenScalar;
// In order, apply matched rows of PVPActiveRegenOverride ?? ActiveRegenOverride in PvP,
// or ActiveRegenOverride in PvE, as replacements for abilityRegen.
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
const base = pvp ? guardian.BaseMobilityPVP ?? guardian.BaseMobility : guardian.BaseMobility;
const mobility = clamp(base + mobilityDeltas, 0, Rules.MaxMobility);

// Walk: Rules.WalkSpeed[mobility], with lane multipliers and then additive bonuses.
// Sprint: max(guardian.BaseSprintSpeed, activeSprintBoost).
// Apply active lane and grounded multipliers, then ForwardSpeedCap and any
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
