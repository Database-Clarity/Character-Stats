import type { EntitySpec, FieldSpec } from '../fields/types';
import type { Curve } from '../curves';
import {
    hashField,
    nameField,
    notesField,
    numberField,
    numberArrayField,
    integerArrayField,
    integerField,
    enumField,
    objectArrayField,
    objectField,
    activityNumberField,
    curve,
    localeField,
} from '../fields/builders';

export type ActivityValue = { pve: number; pvp?: number } | { pve?: never; pvp: number };
export interface BaseActivityValue {
    pve: number;
    pvp?: number;
}

export interface Ability {
    Hash: number;
    Name: string;
    BaseCooldown: BaseActivityValue;
    ChunkEnergyScalar: BaseActivityValue;
    ChargeBasedScaling?: number[];
    Notes?: string;
}

export interface SuperAbility {
    Hash: number;
    Name: string;
    BaseCooldown: BaseActivityValue;
    ActiveRegenScalar: BaseActivityValue;
    BaseDuration?: number;
    EnhancedDurationTooltip?: string;
    Notes?: string;
}

/** An empty selector matches all abilities. Every supplied selector must match. */
export interface RuleMatch {
    Ability?: number;
    Subclass?: number;
    Super?: number;
    /** `Hash` of another override in this stat that must be active. */
    Equipped?: number;
    /** `Hash` of another override in this stat that must not be active. */
    NotEquipped?: number;
}

interface CooldownRule {
    Match: RuleMatch;
    CooldownOverride?: ActivityValue;
    Scalar?: ActivityValue;
}

export interface OverrideRule extends CooldownRule {
    ChunkEnergyOverride?: ActivityValue;
    /** Added to the recharge rate `1 / CooldownScalars`. */
    FlatRegenBonus?: ActivityValue;
    /** Added to the recharge rate after multiplying by `EnergyGainScalar`. */
    ScaledRegenBonus?: ActivityValue;
    /** Charges added to the ability's maximum. */
    ExtraCharges?: number;
}

export interface SuperOverrideRule extends CooldownRule {
    ActiveRegenOverride?: ActivityValue;
    /** Multiplies energy from Orbs of Power, perks and mods, not from damage. */
    EnergyGainMultiplier?: ActivityValue;
}

interface OverrideIdentity {
    Hash: number;
    Name: string;
    AlsoMatches?: number[];
    Notes?: string;
}

export interface Override extends OverrideIdentity {
    Rules: OverrideRule[];
}

export interface SuperOverride extends OverrideIdentity {
    Rules: SuperOverrideRule[];
}

export interface MovementClass {
    ClassHash: number;
    Name: string;
    BaseMobility: BaseActivityValue;
    BaseSprintSpeed: number;
    Notes?: string;
}

export interface MovementRules {
    WalkSpeed: Curve;
    TapJumpHeight: Curve;
    HoldJumpHeightMin: Curve;
    HoldJumpHeightMax: Curve;
    StrafeMultiplier: number;
    CrouchMultiplier: number;
    ForwardSpeedCap: number;
    StrafeSpeedCap: number;
    CrouchSpeedCap: number;
    MaxMobility: number;
}

export type MovementEffectType =
    | 'Mobility'
    | 'SprintBoost'
    | 'ForwardMultiplier'
    | 'LongitudinalMultiplier'
    | 'SidewaysMultiplier'
    | 'SprintMultiplier'
    | 'StrafeMultiplier'
    | 'CrouchMultiplier'
    | 'StrafeAdditive'
    | 'CrouchAdditive'
    | 'GroundedMultiplier'
    | 'JumpHeightMultiplier';
export interface MovementEffect {
    Type: MovementEffectType;
    Values: number[];
    BoostedValues?: number[];
    Posture?: MovementPosture;
}

export type MovementDirection = 'Forward' | 'Backward' | 'Sideways';
export type MovementPosture = 'Standing' | 'Crouched';
export type MovementReference = 'item' | 'itemCategory' | 'equipableItemSet';
/** `DestinyAmmunitionType` of a readied weapon: 1 Primary, 2 Special, 3 Heavy. */
export type HeldWeaponAmmoType = 'Primary' | 'Special' | 'Heavy';

export interface MovementSourceEntry {
    Hash: number;
    Name: string;
    RefType: MovementReference;
    RequiredPieces?: number;
    PerkHash?: number;
    Activation: 'Always' | 'WhileHeld';
    HeldWeaponCategories?: number[];
    HeldAmmoType?: HeldWeaponAmmoType;
    Effects: MovementEffect[];
    AlsoMatches?: number[];
    BoostRequiresAll?: number[];
    Notes?: string;
}

export type MovementWeaponEffectType =
    | 'WalkSpeedPenalty'
    | 'AimingWalkSpeedPenalty'
    | 'TapJumpHeightMultiplier'
    | 'HoldJumpHeightMinMultiplier'
    | 'HoldJumpHeightMaxMultiplier';

export interface MovementWeaponEffect {
    Type: MovementWeaponEffectType;
    /** The stat `Values` runs over. Omitted when the value is fixed. */
    DependsOn?: 'Handling' | 'Mobility';
    /** The fixed value, or the values at 0 and 100 of `DependsOn`. */
    Values: number[];
}

/** What the readied weapon does to walking and jumping. */
export interface MovementWeapon {
    Hash: number;
    Name: string;
    RefType: 'item' | 'itemCategory';
    AlsoMatches?: number[];
    HeldWeaponCategories?: number[];
    Effects: MovementWeaponEffect[];
    Notes?: string;
}

const baseCooldownField = (description: string): FieldSpec =>
    activityNumberField('BaseCooldown', {
        label: 'Base cooldown (s)',
        help: description + ' Lists group by the PvE cooldown.',
        description,
        groupBy: true,
        exclusiveMin: 0,
        round: 3,
    });

export const abilitySpec: EntitySpec = {
    name: 'Ability',
    role: 'ability',
    fields: [
        hashField('Hash', {
            help: "The ability's Destiny manifest item hash. Use Pick item to search the manifest instead of typing it.",
        }),

        nameField(),

        baseCooldownField('Base cooldown in seconds at stat 0, before overrides and stat scaling.'),

        activityNumberField('ChunkEnergyScalar', {
            label: 'Chunk energy scalar',
            help: 'Multiplier for chunk energy gains. Enter 1 for normal gain.',
            description: 'Nonnegative multiplier for chunk energy gains.',
            min: 0,
            round: 3,
        }),

        numberArrayField('ChargeBasedScaling', {
            help: 'For abilities with several charges: the recharge-rate multiplier for each number of charges currently stored, starting at 0 stored. Add one value per count; the number of values is the maximum charges. In text, 1.415 shows as 41.5% through {{ChargeBasedScaling|ChargeList}}.',
            indexLabel: 'Charges stored',
            minItems: 1,
            items: { exclusiveMin: 0 },
            required: false,
            label: 'Charge rate scalar',
            description:
                'Entry i is the charge-rate scalar while i charges are stored ' +
                '(starting at i = 0). Array length is the maximum number of charges. ' +
                'AbilityName, ChargeCount and ChargeBasedScaling tooltip tokens are ' +
                'supplied by the consumer per ability, not properties of the stat.',
        }),

        notesField(),
    ],
};

export const superAbilitySpec: EntitySpec = {
    name: 'SuperAbility',
    role: 'superAbility',
    fields: [
        hashField('Hash', {
            help: "The Super's Destiny manifest item hash. Use Pick item to search the manifest instead of typing it.",
        }),

        nameField(),

        baseCooldownField('Fixed base Super cooldown in seconds, independent of the Super stat.'),

        activityNumberField('ActiveRegenScalar', {
            label: 'Active regeneration scalar',
            help: 'How much Super energy you get from dealing damage, compared with a Super without the roaming bonus (1). The Super stat’s energy gain scalar multiplies it twice. Damage you take is not included, and most Bosses give only 0.4 times as much.',
            description:
                'Super energy from damage dealt, relative to a Super without the roaming bonus ' +
                '(1). Multiply it by the square of EnergyGainScalar in PvE or PVPEnergyGainScalar ' +
                'in PvP. It does not cover damage taken, for which roaming Supers get 1.12 in ' +
                'both activities, or energy from Orbs of Power, perks, and mods. It also depends ' +
                'on the target: most Bosses give 0.4 times as much in PvE, for every Super.',
            min: 0,
        }),

        numberField('BaseDuration', {
            help: 'How long the Super lasts, in seconds. Fill in only for Supers measured to last longer with an enhanced Super stat; it enables Super duration increase for this Super.',
            exclusiveMin: 0,
            round: 2,
            required: false,
            label: 'Base duration (s)',
            description:
                'Base active duration in seconds. Set only for Supers with a measured ' +
                'duration benefit from enhanced Super stat.',
        }),

        localeField('EnhancedDurationTooltip', {
            help: "Locale ID of the text that explains this Super's longer duration when the Super stat is enhanced. Set it together with Base duration.",
            label: 'Enhanced duration tooltip',
            required: false,
            requires: 'BaseDuration',
            description:
                'Locale ID for the enhanced-duration tooltip. Set only for Supers with ' +
                'a measured duration benefit.',
        }),

        notesField(),
    ],
};

const ruleMatchSpec: EntitySpec = {
    name: 'RuleMatch',
    fields: [
        hashField('Ability', {
            label: 'Ability',
            help: 'Choose an ability in this stat. Leave blank to allow any ability.',
            description: 'Ability hash in this stat.',
            itemRef: 'ability',
            min: 1,
            required: false,
        }),
        hashField('Subclass', {
            label: 'Subclass',
            help: 'Choose a subclass. Leave blank to allow any subclass.',
            description: 'Equipped subclass item hash.',
            itemRef: 'subclass',
            min: 1,
            required: false,
        }),
        hashField('Super', {
            label: 'Equipped Super',
            help: 'Choose the required equipped Super. Leave blank to allow any Super.',
            description: 'Equipped Super ability hash.',
            itemRef: 'super',
            min: 1,
            required: false,
        }),
        hashField('Equipped', {
            label: 'Together with',
            unsetLabel: 'Anything',
            rare: true,
            help: 'Limit this rule to loadouts that also have this other override active. Use it when the game sets its own value for the combination. Leave blank if it does not matter.',
            description:
                'Hash of another override in this stat that must also be active. An override is active when its Hash or one of its AlsoMatches is equipped.',
            itemRef: 'override',
            min: 1,
            required: false,
        }),
        hashField('NotEquipped', {
            label: 'Without',
            unsetLabel: 'No exclusion',
            rare: true,
            help: 'Skip this rule in loadouts that have this other override active. Leave blank if it does not matter.',
            description: 'Hash of another override in this stat that must not be active.',
            itemRef: 'override',
            min: 1,
            required: false,
        }),
    ],
};

function ruleSpec(name: string, effects: readonly FieldSpec[]): EntitySpec {
    return {
        name,
        uniqueKey: 'Match',
        orderSensitive: true,
        anyOf: [['CooldownOverride'], ['Scalar'], ...effects.map(({ key }) => [key])],
        fields: [
            objectField('Match', ruleMatchSpec, {
                label: 'Match',
                help: 'All selected hashes must match. Leave the selector empty to match every ability.',
                description: 'Conjunction of the supplied selectors. An empty object matches all.',
            }),
            activityNumberField('CooldownOverride', {
                label: 'Cooldown override (s)',
                help: 'Replaces the base cooldown in seconds before applying scalars. The last matching replacement wins.',
                description:
                    'Replacement base cooldown in seconds. The last matching replacement wins.',
                required: false,
                allowPvpOnly: true,
                exclusiveMin: 0,
                round: 3,
            }),
            activityNumberField('Scalar', {
                label: 'Cooldown scalar',
                help: 'Multiplies the cooldown after base replacement. Matching scalars stack multiplicatively.',
                description:
                    'Cooldown multiplier. Multiply all matching scalars after selecting the base cooldown.',
                required: false,
                allowPvpOnly: true,
                exclusiveMin: 0,
            }),
            ...effects,
        ],
    };
}

export const overrideRuleSpec = ruleSpec('OverrideRule', [
    activityNumberField('ChunkEnergyOverride', {
        label: 'Chunk energy override',
        help: 'Replaces the ability’s chunk energy scalar. The last matching replacement wins.',
        description: 'Replacement chunk energy scalar. The last matching replacement wins.',
        required: false,
        allowPvpOnly: true,
        min: 0,
    }),
    activityNumberField('FlatRegenBonus', {
        label: 'Flat regeneration bonus',
        rare: true,
        help: 'Extra passive recharge speed that stays the same at every stat value: 0.2 adds 20% of the base recharge rate. It adds to the stat’s own recharge rate instead of multiplying it, so it matters less at high stats.',
        description:
            'Added to the recharge rate 1 / CooldownScalars. Sum every matching bonus. The ' +
            'cooldown is the resolved base cooldown divided by that total rate.',
        required: false,
        allowPvpOnly: true,
        exclusiveMin: 0,
    }),
    activityNumberField('ScaledRegenBonus', {
        label: 'Scaled regeneration bonus',
        rare: true,
        help: 'Extra passive recharge speed that the stat’s Energy gain scalar multiplies first: 0.5 adds 20% of the base recharge rate at stat 0 (0.5 × 0.4) and 45% at stat 100 (0.5 × 0.9).',
        description:
            'Multiplied by EnergyGainScalar at the stat value, then added to the recharge rate ' +
            '1 / CooldownScalars. Sum every matching bonus.',
        required: false,
        allowPvpOnly: true,
        exclusiveMin: 0,
    }),
    integerField('ExtraCharges', {
        label: 'Extra charges',
        rare: true,
        help: 'How many charges this adds to the ability. Bonuses from several items add up.',
        description:
            'Charges added to the maximum, which is the length of ChargeBasedScaling, or 1 ' +
            'without it. Sum every matching rule. While more charges are stored than ' +
            'ChargeBasedScaling has entries, its last entry applies.',
        required: false,
        min: 1,
    }),
]);

export const superOverrideRuleSpec = ruleSpec('SuperOverrideRule', [
    activityNumberField('ActiveRegenOverride', {
        label: 'Active regeneration override',
        help: 'Replaces the Super’s active regeneration scalar. The last matching replacement wins.',
        description: 'Replacement active regeneration scalar. The last matching replacement wins.',
        required: false,
        allowPvpOnly: true,
        min: 0,
    }),
    activityNumberField('EnergyGainMultiplier', {
        label: 'Energy gain multiplier',
        rare: true,
        help: 'Multiplies Super energy from Orbs of Power, perks and mods: 0.9 is 10% less. Energy from damage is not affected, so put any change to that in the active regeneration scalar.',
        description:
            'Multiplier on EnergyGainScalar (PVPEnergyGainScalar in PvP) for Super energy from ' +
            'Orbs of Power, perks, and mods. Multiply all matching values. Do not use it for ' +
            'energy from damage dealt: ActiveRegenScalar already includes the same change.',
        required: false,
        allowPvpOnly: true,
        exclusiveMin: 0,
    }),
]);

function overrideEntity(name: string, rule: EntitySpec): EntitySpec {
    return {
        name,
        role: 'override',
        orderSensitive: true,
        aliasesKey: 'AlsoMatches',
        fields: [
            hashField('Hash', {
                help: 'Manifest hash of the item that triggers the override. For Exotic armor and weapons, use the current Exotic item hash and list older item versions and the intrinsic plug in Also matches.',
            }),
            nameField(),
            integerArrayField('AlsoMatches', {
                label: 'Also matches',
                help: 'Other item hashes that activate this same override, such as older versions of an Exotic item and its intrinsic plug.',
                description:
                    'Alternate inventory item or plug hashes (older Exotic item versions and the Exotic intrinsic plug) that activate this override once.',
                required: false,
                minItems: 1,
                uniqueItems: true,
                items: { min: 1, max: 4294967295 },
                itemRef: 'item',
            }),
            objectArrayField('Rules', rule, {
                label: 'Rules',
                help: 'Rules are evaluated in this order for the selected ability and loadout.',
                description:
                    'Ordered rules with distinct Match selectors within each override. The last ' +
                    'matching replacement wins and all matching cooldown scalars multiply.',
                minItems: 1,
                uniqueItems: true,
            }),
            notesField(),
        ],
    };
}

export const overrideSpec = overrideEntity('Override', overrideRuleSpec);
export const superOverrideSpec = overrideEntity('SuperOverride', superOverrideRuleSpec);

export const movementClassSpec: EntitySpec = {
    name: 'MovementClass',
    role: 'movementClass',
    uniqueKey: 'ClassHash',
    fields: [
        hashField('ClassHash', {
            label: 'Class hash',
            help: 'Manifest hash of the class (Titan, Hunter or Warlock). Use Pick item to search.',
            description: 'D2 Manifest class hash.',
        }),
        nameField(),
        activityNumberField('BaseMobility', {
            label: 'Base Mobility',
            help: 'Hidden Mobility before source bonuses. Enter a separate PvP value if it differs.',
            description: 'Baseline hidden Mobility before equipped bonuses.',
            integer: true,
            min: 0,
        }),

        numberField('BaseSprintSpeed', {
            help: 'Sprint speed in m/s before multipliers. Mobility does not affect sprint.',
            label: 'Base sprint speed (m/s)',
            exclusiveMin: 0,
            description: 'Base sprint speed in m/s, independent of Mobility.',
        }),
        notesField(),
    ],
};

export const movementRulesSpec: EntitySpec = {
    name: 'MovementRules',
    fields: [
        curve('WalkSpeed', {
            help: 'Forward walking speed in m/s for each hidden Mobility stat value (0–100). Strafe and crouch speeds are multiples of it.',
            label: 'Walk speed (m/s)',
            domain: [0, 100],
            description: 'Forward walk speed in m/s by hidden Mobility stat (0–100).',
        }),
        curve('TapJumpHeight', {
            help: 'Initial ground jump apex height in meters from a quick tap at each hidden Mobility stat value (0–100). It does not depend on frame rate.',
            label: 'Tap jump height (m)',
            domain: [0, 100],
            description:
                'Initial ground jump apex height in meters from a quick tap by hidden Mobility stat (0–100).',
        }),
        curve('HoldJumpHeightMin', {
            help: 'Lower bound of the full-hold ground jump apex height range in meters (30 FPS) for each hidden Mobility stat value (0–100). Where you land in the hold-jump range depends on your frame rate.',
            label: 'Hold jump height min (m)',
            domain: [0, 100],
            description:
                'Lower bound (30 FPS) of full-hold initial ground jump apex height in meters by hidden Mobility stat (0–100). Where you land within the hold-jump range depends on your frame rate.',
        }),
        curve('HoldJumpHeightMax', {
            minimumCurve: 'HoldJumpHeightMin',
            help: 'Upper bound of the full-hold ground jump apex height range in meters (uncapped/high FPS) for each hidden Mobility stat value (0–100). Where you land in the hold-jump range depends on your frame rate.',
            label: 'Hold jump height max (m)',
            domain: [0, 100],
            description:
                'Upper bound (uncapped/high FPS) of full-hold initial ground jump apex height in meters by hidden Mobility stat (0–100). Where you land within the hold-jump range depends on your frame rate.',
        }),
        numberField('StrafeMultiplier', {
            help: 'Multiplier on walk speed when moving left, right or backward: 0.85 is 85% of walk speed.',
            label: 'Strafe multiplier',
            exclusiveMin: 0,
            description: 'Multiplier for left, right, and backward walking.',
        }),
        numberField('CrouchMultiplier', {
            help: 'Multiplier on walk speed while crouched.',
            label: 'Crouch multiplier',
            exclusiveMin: 0,
            description: 'Multiplier for crouched walking.',
        }),
        numberField('ForwardSpeedCap', {
            help: 'Highest forward speed in m/s, including sprint. Faster speeds are capped.',
            label: 'Forward speed cap (m/s)',
            exclusiveMin: 0,
            description: 'Maximum forward movement speed, including sprint, in m/s.',
        }),
        numberField('StrafeSpeedCap', {
            help: 'Highest sideways or backward speed in m/s.',
            label: 'Strafe speed cap (m/s)',
            exclusiveMin: 0,
            description: 'Maximum strafe speed in m/s.',
        }),
        numberField('CrouchSpeedCap', {
            help: 'Highest crouched speed in m/s.',
            label: 'Crouch speed cap (m/s)',
            exclusiveMin: 0,
            description: 'Maximum crouched movement speed in m/s.',
        }),
        integerField('MaxMobility', {
            help: "Highest hidden Mobility stat value that has an effect; higher totals count as this value. It can't exceed the Walk speed curve's range.",
            label: 'Max Mobility',
            min: 0,
            max: 100,
            description:
                'Highest effective hidden Mobility stat; capped at the WalkSpeed curve domain.',
        }),
    ],
};

export const movementEffectSpec: EntitySpec = {
    name: 'MovementEffect',
    uniqueKey: 'Type',
    fields: [
        enumField(
            'Type',
            [
                {
                    value: 'Mobility',
                    description:
                        'Add hidden Mobility stat points before clamping to [0, MaxMobility].',
                },
                {
                    value: 'SprintBoost',
                    description:
                        'Non-stacking sprint speed floor in m/s (for example 8.5 m/s from movement exotics): raises base sprint speed to max(BaseSprintSpeed, value) before forward/sprint multipliers.',
                },
                {
                    value: 'ForwardMultiplier',
                    description:
                        'Multiply forward walking, standing or crouched, and sprint before the speed cap; never affects strafing.',
                },
                {
                    value: 'LongitudinalMultiplier',
                    description: 'Multiplies forward and backward speed, including forward sprint.',
                },
                { value: 'SidewaysMultiplier', description: 'Multiplies sideways speed.' },
                { value: 'SprintMultiplier', description: 'Multiply sprint speed only.' },
                {
                    value: 'StrafeMultiplier',
                    description: 'Multiply strafing speed before the speed cap.',
                },
                {
                    value: 'CrouchMultiplier',
                    description: 'Multiply crouched movement speed before the speed cap.',
                },
                {
                    value: 'StrafeAdditive',
                    description:
                        'Add flat m/s to strafe speed before multipliers and the speed cap.',
                },
                {
                    value: 'CrouchAdditive',
                    description:
                        'Add flat m/s to crouched movement speed before multipliers and the speed cap.',
                },
                {
                    value: 'GroundedMultiplier',
                    description:
                        'Multiply all grounded movement, including sprint; does not affect jump height.',
                },
                {
                    value: 'JumpHeightMultiplier',
                    description:
                        'Approximate multiplier on initial ground jump apex height (derived from jump velocity modifiers; does not affect class jumps).',
                },
            ],
            {
                label: 'Effect type',
                help: 'What this effect changes, such as Mobility points, a non-stacking sprint boost, or a movement multiplier. Each option in the list explains its effect.',
                description: 'Movement effect to apply.',
            },
        ),
        enumField(
            'Posture',
            [
                { value: 'Standing', description: 'Applies while standing.' },
                { value: 'Crouched', description: 'Applies while crouched.' },
            ],
            {
                label: 'Posture',
                help: 'Limit a speed multiplier or additive bonus to one posture. Leave blank for both.',
                description: 'Optional posture restriction for speed effects.',
                required: false,
            },
        ),
        numberArrayField('Values', {
            stackCounts: true,
            integerWhen: { key: 'Type', value: 'Mobility' },
            help: 'Effect value per stack: the first box is 1 stack, the next 2 stacks, and so on. Use one value if it does not stack. If unknown, enter 0 for Mobility/additive or 1 for multipliers and add a note.',
            label: 'Values',
            minItems: 1,
            description:
                'Entry i is the effect value with i + 1 stacks; length 1 for nonstacking effects. Unknown Mobility/additive values use 0; unknown multipliers use 1.',
        }),
        numberArrayField('BoostedValues', {
            stackCounts: true,
            integerWhen: { key: 'Type', value: 'Mobility' },
            help: 'Values used instead of Values when every item in Boost requires all is equipped. Needs the same number of entries as Values.',
            label: 'Boosted values',
            minItems: 1,
            lengthOf: 'Values',
            required: false,
            description:
                'Replacement values when every BoostRequiresAll hash is equipped; length must match Values.',
        }),
    ],
};

export const movementSourceSpec: EntitySpec = {
    name: 'MovementSource',
    aliasesKey: 'AlsoMatches',
    fields: [
        hashField('Hash', {
            help: 'Pick the item, item category, or armor set that grants this effect. For Exotics, use the current Exotic item hash. Enter 0 for an unverified reference.',
            warnIfZero: true,
            refTypeField: 'RefType',
            description: 'Manifest hash in the definition table selected by RefType.',
        }),
        nameField(),
        enumField(
            'RefType',
            [
                {
                    value: 'item',
                    description:
                        'DestinyInventoryItemDefinition hash (inventory item, plug, mod or perk).',
                },
                { value: 'itemCategory', description: 'DestinyItemCategoryDefinition hash.' },
                {
                    value: 'equipableItemSet',
                    description: 'DestinyEquipableItemSetDefinition hash.',
                },
            ],
            {
                label: 'Reference type',
                help: 'Which Manifest table contains the source hash.',
                description: 'Manifest definition table used by Hash.',
            },
        ),
        integerArrayField('AlsoMatches', {
            help: 'Other item or perk hashes that trigger this same source, such as older versions of an Exotic item, its intrinsic plug, or variants of the same perk. The source still applies only once.',
            label: 'Also matches',
            itemRef: 'item',
            minItems: 1,
            uniqueItems: true,
            items: { min: 1, max: 4294967295 },
            required: false,
            description:
                'Other inventory-item or plug hashes that activate this same source. Hash remains the primary identity; apply the source only once.',
        }),
        integerField('RequiredPieces', {
            label: 'Required pieces',
            help: 'Minimum number of equipped armor pieces from this set.',
            description: 'Minimum number of equipped set pieces needed to activate the set perk.',
            required: false,
            min: 1,
            onlyWhen: { key: 'RefType', value: 'equipableItemSet' },
        }),
        hashField('PerkHash', {
            label: 'Set perk hash',
            help: 'Sandbox perk granted by the chosen armor set at the required piece count.',
            description: 'DestinySandboxPerkDefinition hash granted at the required piece count.',
            min: 1,
            required: false,
            onlyWhen: { key: 'RefType', value: 'equipableItemSet' },
            itemRef: 'sandboxPerk',
        }),
        enumField(
            'Activation',
            [
                { value: 'Always', description: 'Active while equipped.' },
                { value: 'WhileHeld', description: 'Active while the matching weapon is readied.' },
            ],
            {
                label: 'Activation',
                help: 'When this source applies: Always (while equipped) or WhileHeld (only while that weapon is out). Tick sources in the Speed preview to test them.',
                description: 'When this source applies; callers select active sources.',
            },
        ),
        integerArrayField('HeldWeaponCategories', {
            label: 'Held weapon categories',
            help: 'For gear that works only while a certain kind of weapon is readied (such as Peacekeepers with Submachine Guns): the weapon item categories that activate it. Any listed category matches. Leave empty when this source is the weapon or its own perk.',
            description:
                'DestinyItemCategoryDefinition hashes of the readied weapon that activate this WhileHeld source; any listed category matches. Omitted when the source is the held weapon itself.',
            itemRef: 'itemCategory',
            minItems: 1,
            uniqueItems: true,
            items: { min: 1, max: 4294967295 },
            required: false,
            onlyWhen: { key: 'Activation', value: 'WhileHeld', optional: true },
        }),
        enumField(
            'HeldAmmoType',
            [
                { value: 'Primary', description: 'Primary ammo weapon (DestinyAmmunitionType 1).' },
                { value: 'Special', description: 'Special ammo weapon (DestinyAmmunitionType 2).' },
                { value: 'Heavy', description: 'Heavy ammo weapon (DestinyAmmunitionType 3).' },
            ],
            {
                label: 'Held weapon ammo type',
                help: 'For gear that works only while a weapon of one ammo type is readied (such as Radiant Dance Machines with Primary weapons). The Manifest has no item category for Primary weapons, so use this instead of categories.',
                description:
                    'Ammunition type the readied weapon must use to activate this WhileHeld source. When HeldWeaponCategories is also set, both must match.',
                required: false,
                onlyWhen: { key: 'Activation', value: 'WhileHeld', optional: true },
            },
        ),
        objectArrayField('Effects', movementEffectSpec, {
            help: 'The movement changes this source makes. Add at most one effect of each type.',
            label: 'Effects',
            minItems: 1,
            description: 'Effects from this source, with at most one entry for each effect type.',
        }),
        integerArrayField('BoostRequiresAll', {
            help: 'Items that must all be equipped for Boosted values to apply.',
            label: 'Boost requires all',
            itemRef: 'item',
            minItems: 1,
            items: { min: 1, max: 4294967295 },
            required: false,
            description:
                'All listed inventory-item hashes must be equipped before BoostedValues apply.',
        }),
        notesField(),
    ],
};

export const movementWeaponEffectSpec: EntitySpec = {
    name: 'MovementWeaponEffect',
    uniqueKey: 'Type',
    fields: [
        enumField(
            'Type',
            [
                {
                    value: 'WalkSpeedPenalty',
                    description:
                        'Share of walking speed lost in every direction, standing or crouched, while the weapon is readied and not aiming: speed times (1 - penalty). Sprinting is not included.',
                },
                {
                    value: 'AimingWalkSpeedPenalty',
                    description:
                        'Share of walking speed lost in every direction while aiming down sights. Replaces WalkSpeedPenalty; the two never add up. Perks such as Moving Target scale this penalty, not the speed.',
                },
                {
                    value: 'TapJumpHeightMultiplier',
                    description: 'Multiplies TapJumpHeight while the weapon is readied.',
                },
                {
                    value: 'HoldJumpHeightMinMultiplier',
                    description: 'Multiplies HoldJumpHeightMin while the weapon is readied.',
                },
                {
                    value: 'HoldJumpHeightMaxMultiplier',
                    description: 'Multiplies HoldJumpHeightMax while the weapon is readied.',
                },
            ],
            {
                label: 'Effect type',
                help: 'What the value is. Penalties are the share of speed lost: 0.25 is 25% slower. The aiming penalty is only shown, never calculated into a speed.',
                description: 'What Values holds: a walking penalty or a jump height multiplier.',
            },
        ),
        enumField(
            'DependsOn',
            [
                {
                    value: 'Handling',
                    description:
                        'The weapon’s Handling stat (DestinyStatDefinition 943549884), from 0 to 100. Without it, show the two values as a range.',
                },
                {
                    value: 'Mobility',
                    description: 'The character’s hidden Mobility after adding every bonus.',
                },
            ],
            {
                label: 'Depends on',
                help: 'The stat that sets the size of the change. Leave empty if it is always the same.',
                description:
                    'The stat Values runs over, in a straight line. Omitted when the value is fixed.',
                required: false,
                unsetLabel: 'Nothing (fixed)',
            },
        ),
        numberArrayField('Values', {
            label: 'Values',
            help: 'One value if the change is fixed. Otherwise two: at 0 and at 100 of the stat it depends on.',
            minItems: 1,
            maxItems: 2,
            items: { exclusiveMin: 0, precision: 4 },
            positionLabels: ['at 0', 'at 100'],
            description:
                'With DependsOn: the values at 0 and at 100 of that stat, with a straight line between them. Without it: one fixed value.',
        }),
    ],
};

export const movementWeaponSpec: EntitySpec = {
    name: 'MovementWeapon',
    aliasesKey: 'AlsoMatches',
    fields: [
        hashField('Hash', {
            help: 'Pick the weapon category, or the weapon or frame that differs from the rest of its category.',
            refTypeField: 'RefType',
            min: 1,
            description:
                'Manifest hash in the definition table selected by RefType. Use one entry per readied weapon: an item entry (weapon or plug) replaces the entry for its item category.',
        }),
        nameField(),
        enumField(
            'RefType',
            [
                {
                    value: 'item',
                    description:
                        'DestinyInventoryItemDefinition hash (weapon or plug). Comes before itemCategory.',
                },
                { value: 'itemCategory', description: 'DestinyItemCategoryDefinition hash.' },
            ],
            {
                label: 'Reference type',
                help: 'Which Manifest table contains the hash. An item entry is used instead of its category’s entry, so it needs every effect of the weapon.',
                description: 'Manifest definition table used by Hash.',
            },
        ),
        integerArrayField('AlsoMatches', {
            help: 'Other item or perk hashes this entry is about, such as the weapon’s intrinsic plug.',
            label: 'Also matches',
            itemRef: 'item',
            minItems: 1,
            uniqueItems: true,
            items: { min: 1, max: 4294967295 },
            required: false,
            description: 'Other inventory-item or plug hashes that select this same entry.',
        }),
        integerArrayField('HeldWeaponCategories', {
            label: 'Held weapon categories',
            help: 'For a frame plug that several weapon types share: the weapon categories this entry is about.',
            description:
                'DestinyItemCategoryDefinition hashes. When set, the readied weapon must also belong to one of them.',
            itemRef: 'itemCategory',
            minItems: 1,
            uniqueItems: true,
            items: { min: 1, max: 4294967295 },
            required: false,
            onlyWhen: { key: 'RefType', value: 'item', optional: true },
        }),
        objectArrayField('Effects', movementWeaponEffectSpec, {
            help: 'What the weapon changes. Add at most one effect of each type.',
            label: 'Effects',
            minItems: 1,
            description:
                'Penalties and multipliers from this weapon, with at most one entry for each type.',
        }),
        notesField(),
    ],
};

export const entityRegistry = {
    Ability: abilitySpec,
    SuperAbility: superAbilitySpec,
    Override: overrideSpec,
    SuperOverride: superOverrideSpec,
    RuleMatch: ruleMatchSpec,
    OverrideRule: overrideRuleSpec,
    SuperOverrideRule: superOverrideRuleSpec,
    MovementClass: movementClassSpec,
    MovementRules: movementRulesSpec,
    MovementEffect: movementEffectSpec,
    MovementSource: movementSourceSpec,
    MovementWeapon: movementWeaponSpec,
    MovementWeaponEffect: movementWeaponEffectSpec,
} as const;
