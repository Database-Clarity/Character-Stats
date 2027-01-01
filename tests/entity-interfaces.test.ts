import { describe, expect, it } from 'vitest';
import {
    abilitySpec,
    superAbilitySpec,
    overrideSpec,
    overrideRuleSpec,
    superOverrideRuleSpec,
    superOverrideSpec,
    movementClassSpec,
    movementRulesSpec,
    movementEffectSpec,
    movementSourceSpec,
    movementWeaponEffectSpec,
    movementWeaponSpec,
    type MovementWeapon,
    type MovementWeaponEffect,
    type MovementRules,
    type MovementEffect,
    type MovementSourceEntry,
    type Ability,
    type SuperAbility,
    type Override,
    type OverrideRule,
    type SuperOverrideRule,
    type RuleMatch,
    type SuperOverride,
    type MovementClass,
} from '../src/core';

// Record<keyof T, true> makes TypeScript check every interface key, including optional fields.
const abilityKeys = {
    Hash: true,
    Name: true,
    BaseCooldown: true,
    ChunkEnergyScalar: true,
    ChargeBasedScaling: true,
    Notes: true,
} satisfies Record<keyof Ability, true>;

const superAbilityKeys = {
    Hash: true,
    Name: true,
    BaseCooldown: true,
    ActiveRegenScalar: true,
    BaseDuration: true,
    EnhancedDurationTooltip: true,
    Notes: true,
} satisfies Record<keyof SuperAbility, true>;

const overrideKeys = {
    Hash: true,
    Name: true,
    Rules: true,
    AlsoMatches: true,
    Notes: true,
} satisfies Record<keyof Override, true>;

const superOverrideKeys = {
    Hash: true,
    Name: true,
    Rules: true,
    AlsoMatches: true,
    Notes: true,
} satisfies Record<keyof SuperOverride, true>;

const movementClassKeys = {
    ClassHash: true,
    Name: true,
    BaseMobility: true,
    BaseSprintSpeed: true,
    Notes: true,
} satisfies Record<keyof MovementClass, true>;

const movementRulesKeys = {
    WalkSpeed: true,
    TapJumpHeight: true,
    HoldJumpHeightMin: true,
    HoldJumpHeightMax: true,
    StrafeMultiplier: true,
    CrouchMultiplier: true,
    ForwardSpeedCap: true,
    StrafeSpeedCap: true,
    CrouchSpeedCap: true,
    MaxMobility: true,
} satisfies Record<keyof MovementRules, true>;
const movementEffectKeys = {
    Type: true,
    Values: true,
    BoostedValues: true,
    Posture: true,
} satisfies Record<keyof MovementEffect, true>;
const movementSourceKeys = {
    Hash: true,
    Name: true,
    RefType: true,
    RequiredPieces: true,
    PerkHash: true,
    Activation: true,
    HeldWeaponCategories: true,
    HeldAmmoType: true,
    Effects: true,
    AlsoMatches: true,
    BoostRequiresAll: true,
    Notes: true,
} satisfies Record<keyof MovementSourceEntry, true>;

const movementWeaponKeys = {
    Hash: true,
    Name: true,
    RefType: true,
    AlsoMatches: true,
    HeldWeaponCategories: true,
    Effects: true,
    Notes: true,
} satisfies Record<keyof MovementWeapon, true>;
const movementWeaponEffectKeys = {
    Type: true,
    DependsOn: true,
    Values: true,
} satisfies Record<keyof MovementWeaponEffect, true>;

const matchKeys = {
    Ability: true,
    Subclass: true,
    Super: true,
    Equipped: true,
    NotEquipped: true,
} satisfies Record<keyof RuleMatch, true>;
const overrideRuleKeys = {
    Match: true,
    CooldownOverride: true,
    Scalar: true,
    ChunkEnergyOverride: true,
    FlatRegenBonus: true,
    ScaledRegenBonus: true,
    ExtraCharges: true,
} satisfies Record<keyof OverrideRule, true>;
const superOverrideRuleKeys = {
    Match: true,
    CooldownOverride: true,
    Scalar: true,
    ActiveRegenOverride: true,
    EnergyGainMultiplier: true,
} satisfies Record<keyof SuperOverrideRule, true>;
describe('explicit entity interfaces', () => {
    it.each([
        { name: 'Ability', spec: abilitySpec, keys: abilityKeys },
        { name: 'SuperAbility', spec: superAbilitySpec, keys: superAbilityKeys },
        { name: 'Override', spec: overrideSpec, keys: overrideKeys },
        {
            name: 'RuleMatch',
            spec: overrideRuleSpec.fields.find((field) => field.key === 'Match')!.entity!,
            keys: matchKeys,
        },
        { name: 'OverrideRule', spec: overrideRuleSpec, keys: overrideRuleKeys },
        { name: 'SuperOverrideRule', spec: superOverrideRuleSpec, keys: superOverrideRuleKeys },
        { name: 'SuperOverride', spec: superOverrideSpec, keys: superOverrideKeys },
        { name: 'MovementClass', spec: movementClassSpec, keys: movementClassKeys },
        { name: 'MovementRules', spec: movementRulesSpec, keys: movementRulesKeys },
        { name: 'MovementEffect', spec: movementEffectSpec, keys: movementEffectKeys },
        { name: 'MovementSource', spec: movementSourceSpec, keys: movementSourceKeys },
        { name: 'MovementWeapon', spec: movementWeaponSpec, keys: movementWeaponKeys },
        {
            name: 'MovementWeaponEffect',
            spec: movementWeaponEffectSpec,
            keys: movementWeaponEffectKeys,
        },
    ])('keeps the $name interface keys in sync with its spec', ({ spec, keys }) => {
        expect(spec.fields.map((field) => field.key).sort()).toEqual(Object.keys(keys).sort());
    });
});
