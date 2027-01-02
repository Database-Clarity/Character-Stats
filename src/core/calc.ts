import type {
    Ability,
    SuperAbility,
    Override,
    SuperOverride,
    MovementEffectType,
    MovementDirection,
    MovementPosture,
    BaseActivityValue,
    ActivityValue,
    RuleMatch,
    HeldWeaponAmmoType,
    OverrideRule,
    SuperOverrideRule,
    MovementEffect,
    MovementSourceEntry,
    MovementWeapon,
    MovementWeaponEffectType,
} from './entities';
import { MOBILITY_DOMAIN } from './entities';
import type { StatSource, MovementSource } from './sources';
import { evaluateCurve, roundValue, type Curve } from './curves';

export type ActivityMode = 'PVE' | 'PVP';

export interface RuleContext {
    subclassHash?: number;
    superHash?: number;
}

export interface LoadoutOptions extends RuleContext {
    /** Hashes of the overrides equipped in this loadout. Defaults to an empty list. */
    activeOverrides?: readonly number[];
    activity?: ActivityMode;
}

/** Stat fields that change passive cooldowns besides the `CooldownScalars` curve. */
export interface CooldownModifiers {
    /** `EnergyGainScalar`, needed when a matching rule has a `ScaledRegenBonus`. */
    energyGainScalar?: Curve;
    /** `PVPCooldownScalar`, applied in PvP. */
    pvpCooldownScalar?: number;
}

/** Primary hashes of the active overrides, for the `Equipped` and `NotEquipped` selectors. */
export const overrideHashes = (
    active: readonly (Override | SuperOverride)[],
): ReadonlySet<number> => new Set(active.map(({ Hash }) => Hash));

function loadoutOverrides(source: StatSource, activeOverrides: readonly number[] = []) {
    const active = new Set(activeOverrides);
    return (source.Overrides ?? []).filter(
        ({ Hash, AlsoMatches }) =>
            active.has(Hash) || AlsoMatches?.some((hash) => active.has(hash)),
    );
}

export function activityValue(value: BaseActivityValue, activity: ActivityMode): number;
export function activityValue(
    value: ActivityValue | undefined,
    activity: ActivityMode,
): number | undefined;
export function activityValue(value: ActivityValue | undefined, activity: ActivityMode) {
    return activity === 'PVP' ? (value?.pvp ?? value?.pve) : value?.pve;
}

/** `active` comes from `overrideHashes` and holds every active override of the stat. */
export function matchesRule(
    match: RuleMatch,
    ability: Ability | SuperAbility,
    context: RuleContext = {},
    active: ReadonlySet<number> = new Set(),
): boolean {
    const superHash =
        context.superHash ?? ('ActiveRegenScalar' in ability ? ability.Hash : undefined);
    return (
        (match.Ability === undefined || match.Ability === ability.Hash) &&
        (match.Subclass === undefined || match.Subclass === context.subclassHash) &&
        (match.Super === undefined || match.Super === superHash) &&
        (match.Equipped === undefined || active.has(match.Equipped)) &&
        (match.NotEquipped === undefined || !active.has(match.NotEquipped))
    );
}

/** Whether a matching rule changes anything in this activity. */
function ruleHasEffect(rule: OverrideRule | SuperOverrideRule, activity: ActivityMode): boolean {
    const { Match: _match, ...effects } = rule;
    return Object.values(effects).some(
        (value: ActivityValue | number) =>
            typeof value === 'number' || activityValue(value, activity) !== undefined,
    );
}

export interface CooldownResult {
    cooldown: number;
    /** Base cooldown after overrides, before the stat, regen bonuses and `PVPCooldownScalar`. */
    effectiveBase: number;
    appliedOverrides: number[];
}

export function calculateCooldown(
    ability: Ability | SuperAbility,
    overrides: readonly (Override | SuperOverride)[],
    cooldownScalars: Curve | undefined,
    statValue: number,
    activity: ActivityMode = 'PVE',
    context: RuleContext = {},
    { energyGainScalar, pvpCooldownScalar = 1 }: CooldownModifiers = {},
): CooldownResult {
    if (!Number.isFinite(statValue)) {
        throw new Error('Stat value must be finite');
    }
    let base = activityValue(ability.BaseCooldown, activity);
    let flatBonus = 0;
    let scaledBonus = 0;
    const appliedOverrides: number[] = [];
    const scalars: number[] = [];
    const active = overrideHashes(overrides);
    for (const override of overrides) {
        let applied = false;
        for (const rule of override.Rules) {
            if (!matchesRule(rule.Match, ability, context, active)) continue;
            const replacement = activityValue(rule.CooldownOverride, activity);
            const scalar = activityValue(rule.Scalar, activity);
            if (replacement !== undefined) base = replacement;
            if (scalar !== undefined) scalars.push(scalar);
            if ('FlatRegenBonus' in rule)
                flatBonus += activityValue(rule.FlatRegenBonus, activity) ?? 0;
            if ('ScaledRegenBonus' in rule)
                scaledBonus += activityValue(rule.ScaledRegenBonus, activity) ?? 0;
            applied ||= ruleHasEffect(rule, activity);
        }
        if (applied) appliedOverrides.push(override.Hash);
    }
    for (const scalar of scalars) base *= scalar;
    let scalar = 1;
    if (!('ActiveRegenScalar' in ability) && cooldownScalars !== undefined) {
        scalar = evaluateCurve(cooldownScalars, baseStat(statValue), [0, 100]);
    }
    if (scaledBonus && energyGainScalar === undefined) {
        throw new Error('Energy gain curve is required for scaled regeneration bonuses');
    }
    const bonus =
        flatBonus +
        (scaledBonus && energyGainScalar !== undefined
            ? scaledBonus * evaluateCurve(energyGainScalar, baseStat(statValue), [0, 100])
            : 0);
    // Bonuses add to the recharge rate (1 / scalar), which multiplies everything else.
    if (bonus) scalar /= 1 + bonus * scalar;
    if (activity === 'PVP') scalar *= pvpCooldownScalar;
    return {
        cooldown: roundValue(base * scalar, 3),
        effectiveBase: base,
        appliedOverrides,
    };
}

const baseStat = (statValue: number) => Math.max(0, Math.min(100, Math.trunc(statValue)));

export function effectiveCooldown(
    source: StatSource,
    ability: Ability | SuperAbility,
    statValue: number,
    overrides = source.Overrides ?? [],
    activity: ActivityMode = 'PVE',
    context: RuleContext = {},
): CooldownResult {
    return calculateCooldown(
        ability,
        overrides,
        source.Fields.CooldownScalars as Curve | undefined,
        statValue,
        activity,
        context,
        {
            ...(source.Fields.EnergyGainScalar === undefined
                ? {}
                : { energyGainScalar: source.Fields.EnergyGainScalar as Curve }),
            ...(source.Fields.PVPCooldownScalar === undefined
                ? {}
                : { pvpCooldownScalar: source.Fields.PVPCooldownScalar as number }),
        },
    );
}

/** Calculates cooldown using only the loadout's active hashes, in source order. */
export function loadoutCooldown(
    source: StatSource,
    ability: Ability | SuperAbility,
    statValue: number,
    { activeOverrides, activity, ...context }: LoadoutOptions = {},
): CooldownResult {
    return effectiveCooldown(
        source,
        ability,
        statValue,
        loadoutOverrides(source, activeOverrides),
        activity,
        context,
    );
}

export function calculateChunkEnergy(
    ability: Ability,
    overrides: readonly (Override | SuperOverride)[] = [],
    activity: ActivityMode = 'PVE',
    context: RuleContext = {},
): number {
    let scalar = activityValue(ability.ChunkEnergyScalar, activity);
    const active = overrideHashes(overrides);
    for (const override of overrides) {
        for (const rule of override.Rules) {
            if (
                'ChunkEnergyOverride' in rule &&
                matchesRule(rule.Match, ability, context, active)
            ) {
                scalar = activityValue(rule.ChunkEnergyOverride, activity) ?? scalar;
            }
        }
    }
    return scalar;
}

/**
 * The recharge-rate multiplier for each number of stored charges, including charges added by
 * overrides. Its length is the maximum number of charges. Extra charges repeat the last rate.
 */
export function chargeScaling(
    ability: Ability,
    overrides: readonly (Override | SuperOverride)[] = [],
    context: RuleContext = {},
): number[] {
    const rates = ability.ChargeBasedScaling?.length ? [...ability.ChargeBasedScaling] : [1];
    const last = rates[rates.length - 1]!;
    const active = overrideHashes(overrides);
    for (const override of overrides) {
        for (const rule of override.Rules) {
            if (
                'ExtraCharges' in rule &&
                rule.ExtraCharges !== undefined &&
                matchesRule(rule.Match, ability, context, active)
            ) {
                rates.push(...Array.from({ length: rule.ExtraCharges }, () => last));
            }
        }
    }
    return rates;
}

/**
 * Super energy from damage dealt, relative to a Super without the roaming bonus at a gain of 1.
 * Hits use the stat twice, so the curve is squared.
 */
export function calculateActiveRegen(
    ability: SuperAbility,
    curve: Curve,
    statValue: number,
    overrides: readonly (Override | SuperOverride)[] = [],
    activity: ActivityMode = 'PVE',
    context: RuleContext = {},
): number {
    if (!Number.isFinite(statValue)) {
        throw new Error('Stat value must be finite');
    }
    let scalar = activityValue(ability.ActiveRegenScalar, activity);
    const active = overrideHashes(overrides);
    for (const override of overrides) {
        for (const rule of override.Rules) {
            if (
                'ActiveRegenOverride' in rule &&
                matchesRule(rule.Match, ability, context, active)
            ) {
                scalar = activityValue(rule.ActiveRegenOverride, activity) ?? scalar;
            }
        }
    }
    return scalar * evaluateCurve(curve, baseStat(statValue), [0, 100]) ** 2;
}

export function effectiveActiveRegen(
    source: StatSource,
    ability: SuperAbility,
    statValue: number,
    overrides = source.Overrides ?? [],
    activity: ActivityMode = 'PVE',
    context: RuleContext = {},
): number {
    const curve = superEnergyGainCurve(source, activity);
    return calculateActiveRegen(ability, curve, statValue, overrides, activity, context);
}

function superEnergyGainCurve(source: StatSource, activity: ActivityMode): Curve {
    const curve = (
        activity === 'PVP'
            ? (source.Fields.PVPEnergyGainScalar ?? source.Fields.EnergyGainScalar)
            : source.Fields.EnergyGainScalar
    ) as Curve | undefined;
    if (curve === undefined) throw new Error('Super energy gain curve is required');
    return curve;
}

/**
 * How effective Orbs of Power, perks and mods are at filling the Super, using only the loadout's
 * active hashes: the stat's energy gain times every matching `EnergyGainMultiplier`.
 */
export function loadoutSuperEnergyGain(
    source: StatSource,
    ability: SuperAbility,
    statValue: number,
    { activeOverrides, activity = 'PVE', ...context }: LoadoutOptions = {},
): number {
    if (!Number.isFinite(statValue)) throw new Error('Stat value must be finite');
    const overrides = loadoutOverrides(source, activeOverrides);
    const active = overrideHashes(overrides);
    let gain = evaluateCurve(superEnergyGainCurve(source, activity), baseStat(statValue), [0, 100]);
    for (const { Rules } of overrides)
        for (const rule of Rules)
            if ('EnergyGainMultiplier' in rule && matchesRule(rule.Match, ability, context, active))
                gain *= activityValue(rule.EnergyGainMultiplier, activity) ?? 1;
    return gain;
}

/** Calculates Super energy from damage dealt using only the loadout's active hashes, in source order. */
export function loadoutActiveRegen(
    source: StatSource,
    ability: SuperAbility,
    statValue: number,
    { activeOverrides, activity, ...context }: LoadoutOptions = {},
): number {
    return effectiveActiveRegen(
        source,
        ability,
        statValue,
        loadoutOverrides(source, activeOverrides),
        activity,
        context,
    );
}

export function calculateSuperDuration(
    ability: SuperAbility,
    durationIncrease: Curve | undefined,
    statValue: number,
): number | undefined {
    if (!Number.isFinite(statValue)) {
        throw new Error('Stat value must be finite');
    }
    if (ability.BaseDuration === undefined) return undefined;
    if (durationIncrease === undefined) {
        throw new Error('Super duration increase curve is required for timed Supers');
    }
    const enhancedStat = Math.max(100, Math.min(200, Math.trunc(statValue)));
    const increase = evaluateCurve(durationIncrease, enhancedStat, [100, 200]);
    return roundValue(ability.BaseDuration * (1 + increase / 100), 2);
}

export function effectiveSuperDuration(
    source: StatSource,
    ability: SuperAbility,
    statValue: number,
): number | undefined {
    return calculateSuperDuration(
        ability,
        source.Fields.SuperDurationIncrease as Curve | undefined,
        statValue,
    );
}

export interface MovementSpeedInput extends MovementJumpHeightInput {
    direction: MovementDirection;
    posture: MovementPosture;
    sprint?: boolean;
}

export interface MovementSpeedResult {
    mobility: number;
    speed: number;
    /**
     * Set only when the speed depends on the weapon's Handling and `weapon.handling` is missing:
     * `speed` is then the slowest and `speedMax` the fastest it can be.
     */
    speedMax?: number;
    cappedBy?: 'ForwardSpeedCap' | 'StrafeSpeedCap' | 'CrouchSpeedCap';
}

export interface MovementJumpHeightInput {
    classHash: number;
    activity: ActivityMode;
    /** Callers resolve equipped and held sources. Set sources also require an equipped piece count. */
    sources: readonly {
        hash: number;
        stacks?: number;
        boosted?: boolean;
        equippedPieces?: number;
    }[];
    /** The readied weapon, for what `Weapons` records about it. Omit to calculate without one. */
    weapon?: HeldWeapon;
}

export interface MovementJumpHeightResult {
    mobility: number;
    tap: number;
    holdMin: number;
    holdMax: number;
}

/** The readied weapon, as a caller reads it from the Bungie Manifest. */
export interface HeldWeapon {
    /** `itemCategoryHashes` of the weapon's `DestinyInventoryItemDefinition`. */
    itemCategoryHashes?: readonly number[];
    /** The weapon's `equippingBlock.ammoType` (`DestinyAmmunitionType` 1, 2, 3). */
    ammoType?: HeldWeaponAmmoType;
    /** The weapon's item hash and the hashes of its plugs. Only `movementWeapon` reads them. */
    hashes?: readonly number[];
    /** The weapon's Handling with every bonus the caller knows about. Clamped to 0–100. */
    handling?: number;
}

export interface MovementSourceOptions {
    stacks?: number;
    /** The caller's assertion that every `BoostRequiresAll` hash is equipped. */
    boosted?: boolean;
}

const additiveMovementEffects: ReadonlySet<MovementEffectType> = new Set([
    'Mobility',
    'SprintBoost',
    'StrafeAdditive',
    'CrouchAdditive',
]);

function sourceStacks(stacks = 1): number {
    if (!Number.isSafeInteger(stacks) || stacks < 1)
        throw new Error('Source stacks must be a positive integer');
    return stacks;
}

/** The effect's value at `stacks` (saturating at the last entry), boosted when asserted. */
function movementEffectValue(
    entry: MovementSourceEntry,
    effect: MovementEffect,
    stacks: number,
    boosted: boolean | undefined,
): number {
    const values =
        boosted && entry.BoostRequiresAll?.length
            ? (effect.BoostedValues ?? effect.Values)
            : effect.Values;
    const value = values[Math.min(stacks, values.length) - 1];
    if (value === undefined || !Number.isFinite(value))
        throw new Error('Invalid movement effect values');
    return value;
}

/**
 * Whether the source changes anything at this stack count and boost state: a nonzero Mobility,
 * sprint boost or additive value, or a multiplier other than 1. Unpaired MIDA Synergy
 * (Macro-Tool) has no effect until `boosted` is set.
 */
export function movementSourceHasEffect(
    entry: MovementSourceEntry,
    options: MovementSourceOptions = {},
): boolean {
    const stacks = sourceStacks(options.stacks);
    return entry.Effects.some((effect) => {
        const value = movementEffectValue(entry, effect, stacks, options.boosted);
        return additiveMovementEffects.has(effect.Type) ? value !== 0 : value !== 1;
    });
}

/**
 * Whether a `WhileHeld` source is active with this weapon readied. `Always` sources and
 * `WhileHeld` sources without weapon requirements (the weapon's own perks) always apply;
 * otherwise the weapon must belong to a listed category and use the listed ammo type.
 */
export function movementSourceAppliesToHeldWeapon(
    entry: MovementSourceEntry,
    heldWeapon?: HeldWeapon,
): boolean {
    if (entry.Activation === 'Always') return true;
    const categories = entry.HeldWeaponCategories;
    if (!categories?.length && entry.HeldAmmoType === undefined) return true;
    if (!heldWeapon) return false;
    if (
        categories?.length &&
        !categories.some((hash) => heldWeapon.itemCategoryHashes?.includes(hash))
    )
        return false;
    return entry.HeldAmmoType === undefined || heldWeapon.ammoType === entry.HeldAmmoType;
}

/**
 * The `Weapons` entry for the readied weapon. An `item` entry (the weapon or one of its plugs)
 * replaces the entry for the weapon's category.
 */
export function movementWeapon(
    source: MovementSource,
    { hashes, itemCategoryHashes }: HeldWeapon,
): MovementWeapon | undefined {
    const inCategory = (hash: number) => !!itemCategoryHashes?.includes(hash);
    return (
        source.Weapons.find(
            ({ RefType, Hash, AlsoMatches, HeldWeaponCategories }) =>
                RefType === 'item' &&
                hashes?.some((hash) => hash === Hash || AlsoMatches?.includes(hash)) &&
                (!HeldWeaponCategories?.length || HeldWeaponCategories.some(inCategory)),
        ) ??
        source.Weapons.find(({ RefType, Hash }) => RefType === 'itemCategory' && inCategory(Hash))
    );
}

/** The lowest and highest a value can be. They differ only while the stat behind it is unknown. */
export interface MovementValueRange {
    min: number;
    max: number;
}

function weaponEffectValue(
    source: MovementSource,
    weapon: HeldWeapon | undefined,
    type: MovementWeaponEffectType,
    mobility?: number,
): MovementValueRange | undefined {
    const effect =
        weapon && movementWeapon(source, weapon)?.Effects.find(({ Type }) => Type === type);
    if (!effect) return undefined;
    const [first, last = first] = effect.Values;
    if (first === undefined || last === undefined)
        throw new Error('Invalid weapon movement values');
    const stat = effect.DependsOn === 'Handling' ? weapon.handling : mobility;
    if (stat === undefined) return { min: Math.min(first, last), max: Math.max(first, last) };
    if (!Number.isFinite(stat)) throw new Error('Handling must be finite');
    const value = first + ((last - first) * Math.max(0, Math.min(100, stat))) / 100;
    return { min: value, max: value };
}

/**
 * The share of walking speed lost while aiming down sights with this weapon, before perks: 0.25 is
 * 25% slower. Without `weapon.handling` it can be a range. `undefined` when the data has no value.
 */
export function aimingWalkSpeedPenalty(
    source: MovementSource,
    weapon: HeldWeapon,
): MovementValueRange | undefined {
    return weaponEffectValue(source, weapon, 'AimingWalkSpeedPenalty');
}

function resolveMovementContext(
    input: MovementJumpHeightInput,
    source: MovementSource,
    posture?: MovementPosture,
) {
    const character = source.Classes.find((entry) => entry.ClassHash === input.classHash);
    if (!character) throw new Error('Unknown movement class ' + input.classHash);
    if (input.activity !== 'PVE' && input.activity !== 'PVP') throw new Error('Unknown activity');
    const rules = source.Rules;
    let mobility = activityValue(character.BaseMobility, input.activity);
    let sprintBoost = 0;
    let strafeAdditive = 0;
    let crouchAdditive = 0;
    const multipliers: Record<
        Exclude<
            MovementEffectType,
            'Mobility' | 'SprintBoost' | 'StrafeAdditive' | 'CrouchAdditive'
        >,
        number
    > = {
        ForwardMultiplier: 1,
        LongitudinalMultiplier: 1,
        SidewaysMultiplier: 1,
        SprintMultiplier: 1,
        StrafeMultiplier: 1,
        CrouchMultiplier: 1,
        GroundedMultiplier: 1,
        JumpHeightMultiplier: 1,
    };
    const seen = new Set<number>();
    const activeSourceHashes = new Set<number>();
    for (const active of input.sources) {
        if (seen.has(active.hash))
            throw new Error('Duplicate active movement source ' + active.hash);
        seen.add(active.hash);
        const entry = source.Sources.find(
            (candidate) =>
                candidate.Hash === active.hash || candidate.AlsoMatches?.includes(active.hash),
        );
        if (!entry) throw new Error('Unknown movement source ' + active.hash);
        if (activeSourceHashes.has(entry.Hash))
            throw new Error('Duplicate active movement source ' + entry.Hash);
        activeSourceHashes.add(entry.Hash);
        if (entry.RefType === 'equipableItemSet') {
            const pieces = active.equippedPieces ?? 0;
            if (!Number.isSafeInteger(pieces) || pieces < 0)
                throw new Error('Equipped set pieces must be a nonnegative integer');
            if (entry.RequiredPieces === undefined || pieces < entry.RequiredPieces) continue;
        }
        const stacks = sourceStacks(active.stacks);
        for (const effect of entry.Effects) {
            if (effect.Posture !== undefined && effect.Posture !== posture) continue;
            const value = movementEffectValue(entry, effect, stacks, active.boosted);
            if (effect.Type === 'Mobility') mobility += value;
            else if (effect.Type === 'SprintBoost') sprintBoost = Math.max(sprintBoost, value);
            else if (effect.Type === 'StrafeAdditive') strafeAdditive += value;
            else if (effect.Type === 'CrouchAdditive') crouchAdditive += value;
            else multipliers[effect.Type] *= value;
        }
    }
    mobility = Math.max(MOBILITY_DOMAIN[0], Math.min(MOBILITY_DOMAIN[1], mobility));
    return {
        character,
        rules,
        mobility,
        sprintBoost,
        strafeAdditive,
        crouchAdditive,
        multipliers,
    };
}

/** Speed for the given movement rules (the repository's or an edited copy for previews). */
export function movementSpeed(
    input: MovementSpeedInput,
    source: MovementSource,
): MovementSpeedResult {
    if (!['Forward', 'Backward', 'Sideways'].includes(input.direction))
        throw new Error('Unknown movement direction');
    if (!['Standing', 'Crouched'].includes(input.posture))
        throw new Error('Unknown movement posture');
    if (input.sprint && (input.direction !== 'Forward' || input.posture !== 'Standing'))
        throw new Error('Sprint requires forward standing movement');
    const { character, rules, mobility, sprintBoost, strafeAdditive, crouchAdditive, multipliers } =
        resolveMovementContext(input, source, input.posture);
    const strafe = input.direction !== 'Forward';
    let speed: number;
    let penalty: MovementValueRange = { min: 0, max: 0 };
    if (input.sprint) {
        const baseSprint = Math.max(character.BaseSprintSpeed, sprintBoost);
        speed =
            baseSprint *
            multipliers.SprintMultiplier *
            multipliers.ForwardMultiplier *
            multipliers.LongitudinalMultiplier *
            multipliers.GroundedMultiplier;
    } else {
        let baseWalk = evaluateCurve(rules.WalkSpeed, mobility, MOBILITY_DOMAIN);
        if (strafe) baseWalk *= rules.StrafeMultiplier;
        if (input.posture === 'Crouched') baseWalk *= rules.CrouchMultiplier;
        // Additive bonuses apply to the base lane before multiplicative modifiers.
        if (strafe) baseWalk += strafeAdditive;
        if (input.posture === 'Crouched') baseWalk += crouchAdditive;
        speed = Math.max(0, baseWalk);
        if (input.direction === 'Forward') speed *= multipliers.ForwardMultiplier;
        if (input.direction === 'Sideways') speed *= multipliers.SidewaysMultiplier;
        else speed *= multipliers.LongitudinalMultiplier;
        if (strafe) speed *= multipliers.StrafeMultiplier;
        if (input.posture === 'Crouched') speed *= multipliers.CrouchMultiplier;
        speed *= multipliers.GroundedMultiplier;
        penalty = weaponEffectValue(source, input.weapon, 'WalkSpeedPenalty') ?? penalty;
    }
    let cappedBy: NonNullable<MovementSpeedResult['cappedBy']> = 'ForwardSpeedCap';
    if (strafe && rules.StrafeSpeedCap < rules[cappedBy]) cappedBy = 'StrafeSpeedCap';
    if (input.posture === 'Crouched' && rules.CrouchSpeedCap < rules[cappedBy])
        cappedBy = 'CrouchSpeedCap';
    const cap = rules[cappedBy];
    const [slowest, fastest] = [speed * (1 - penalty.max), speed * (1 - penalty.min)];
    return {
        mobility,
        speed: Math.min(slowest, cap),
        ...(fastest > slowest && slowest < cap ? { speedMax: Math.min(fastest, cap) } : {}),
        ...(slowest > cap ? { cappedBy } : {}),
    };
}

/** Initial ground jump apex heights (tap and full-hold FPS range) in meters. */
export function movementJumpHeight(
    input: MovementJumpHeightInput,
    source: MovementSource,
): MovementJumpHeightResult {
    const { rules, mobility, multipliers } = resolveMovementContext(input, source);
    // Jump multipliers depend on Mobility at most, so they are never a range.
    const multiplier = (type: MovementWeaponEffectType) =>
        multipliers.JumpHeightMultiplier *
        (weaponEffectValue(source, input.weapon, type, mobility)?.min ?? 1);
    return {
        mobility,
        tap:
            evaluateCurve(rules.TapJumpHeight, mobility, MOBILITY_DOMAIN) *
            multiplier('TapJumpHeightMultiplier'),
        holdMin:
            evaluateCurve(rules.HoldJumpHeightMin, mobility, MOBILITY_DOMAIN) *
            multiplier('HoldJumpHeightMinMultiplier'),
        holdMax:
            evaluateCurve(rules.HoldJumpHeightMax, mobility, MOBILITY_DOMAIN) *
            multiplier('HoldJumpHeightMaxMultiplier'),
    };
}
