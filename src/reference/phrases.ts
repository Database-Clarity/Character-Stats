import type { MovementEffectType } from '../core/entities';

export interface PhraseMeta {
    key: string;
    group: 'Badges' | 'Values' | 'Hints' | 'Modifiers' | 'Movement scopes';
    label: string;
    defaultText: string;
    tokens?: readonly string[];
}

export const PHRASE_CATALOG: readonly PhraseMeta[] = [
    // Badges
    { key: 'tag.pve', group: 'Badges', label: 'PvE badge', defaultText: 'PvE' },
    { key: 'tag.pvp', group: 'Badges', label: 'PvP badge', defaultText: 'PvP' },
    { key: 'tag.cap', group: 'Badges', label: 'Speed cap badge', defaultText: 'cap' },
    { key: 'tag.hidden', group: 'Badges', label: 'Hidden stat badge', defaultText: 'Hidden' },
    { key: 'cell.same', group: 'Badges', label: 'Unchanged neighbor symbol', defaultText: '–' },

    // Combined values
    {
        key: 'value.healthBasePve',
        group: 'Values',
        label: 'Base Health (PvE)',
        defaultText: '{hp} HP · {dr}% DR',
        tokens: ['{hp}', '{dr}'],
    },
    {
        key: 'value.healthBasePvp',
        group: 'Values',
        label: 'Base Health (PvP)',
        defaultText: '{hp} HP',
        tokens: ['{hp}'],
    },
    {
        key: 'value.baseShields',
        group: 'Values',
        label: 'Base Shields',
        defaultText: '{hp} HP',
        tokens: ['{hp}'],
    },
    {
        key: 'value.healthRegen',
        group: 'Values',
        label: 'Health Regen',
        defaultText: 'starts after {delay}s · {rate}%/s',
        tokens: ['{delay}', '{rate}'],
    },
    {
        key: 'value.effectiveMobility',
        group: 'Values',
        label: 'Effective Mobility',
        defaultText: '{value} / {max}',
        tokens: ['{value}', '{max}'],
    },
    {
        key: 'value.sprintCrouchedNa',
        group: 'Values',
        label: 'Sprint (crouched) N/A',
        defaultText: 'n/a',
    },
    {
        key: 'value.jumpHoldRange',
        group: 'Values',
        label: 'Hold jump apex range',
        defaultText: '{min}–{max}',
        tokens: ['{min}', '{max}'],
    },
    {
        key: 'value.speedRange',
        group: 'Values',
        label: 'Speed range without Handling',
        defaultText: '{min}–{max}',
        tokens: ['{min}', '{max}'],
    },

    // Hints
    {
        key: 'hint.enhancedActive',
        group: 'Hints',
        label: 'Enhanced header hint (active)',
        defaultText: '(101–200)',
    },
    {
        key: 'hint.enhancedInactive',
        group: 'Hints',
        label: 'Enhanced header hint (preview)',
        defaultText: '(101–200) · not active yet',
    },
    {
        key: 'hint.chargesEqual',
        group: 'Hints',
        label: 'Multi-charge equal rate hint',
        defaultText: 'each of {count} charges',
        tokens: ['{count}'],
    },
    {
        key: 'hint.chargeRegenRate',
        group: 'Hints',
        label: 'Stored charge regen hint',
        defaultText: '+{pct}% regen rate',
        tokens: ['{pct}'],
    },
    {
        key: 'hint.crucibleRecharge',
        group: 'Hints',
        label: 'Crucible recharge detail',
        defaultText: '×{rate} recharge in Crucible',
        tokens: ['{rate}'],
    },
    {
        key: 'hint.chunkDetail',
        group: 'Hints',
        label: 'Chunk Energy Return detail',
        defaultText: '×{chunk} ability × stat',
        tokens: ['{chunk}'],
    },
    {
        key: 'hint.overshieldDr',
        group: 'Hints',
        label: 'Class Cast Overshield DR detail',
        defaultText: '{dr}% DR',
        tokens: ['{dr}'],
    },
    {
        key: 'hint.activeRegenDetail',
        group: 'Hints',
        label: 'Active Super Regen detail',
        defaultText: '×{regen} ability × stat²',
        tokens: ['{regen}'],
    },
    {
        key: 'hint.superDurationBase',
        group: 'Hints',
        label: 'Super Duration base hint',
        defaultText: 'base {base}s',
        tokens: ['{base}'],
    },
    {
        key: 'hint.mobilityUncapped',
        group: 'Hints',
        label: 'Effective Mobility over-cap detail',
        defaultText: '{uncapped} before the cap',
        tokens: ['{uncapped}'],
    },

    // Modifier phrasing
    {
        key: 'mod.cooldownReplace',
        group: 'Modifiers',
        label: 'Cooldown override',
        defaultText: 'base cooldown {from} → {to}',
        tokens: ['{from}', '{to}'],
    },
    {
        key: 'mod.cooldownScale',
        group: 'Modifiers',
        label: 'Cooldown multiplier',
        defaultText: 'cooldown ×{scale} ({pct}%)',
        tokens: ['{scale}', '{pct}'],
    },
    {
        key: 'mod.flatRegenBonus',
        group: 'Modifiers',
        label: 'Flat regeneration bonus',
        defaultText: '+{pct}% base recharge rate',
        tokens: ['{pct}'],
    },
    {
        key: 'mod.scaledRegenBonus',
        group: 'Modifiers',
        label: 'Scaled regeneration bonus',
        defaultText: '+{pct}% base recharge rate × energy gain',
        tokens: ['{pct}'],
    },
    {
        key: 'mod.extraCharges',
        group: 'Modifiers',
        label: 'Extra charges',
        defaultText: 'max charges +{count}',
        tokens: ['{count}'],
    },
    {
        key: 'mod.chunkOverride',
        group: 'Modifiers',
        label: 'Chunk energy override',
        defaultText: 'chunk energy ×{chunk}',
        tokens: ['{chunk}'],
    },
    {
        key: 'mod.activeRegenOverride',
        group: 'Modifiers',
        label: 'Active Super regen override',
        defaultText: 'ability scalar ×{from} → ×{to}',
        tokens: ['{from}', '{to}'],
    },
    {
        key: 'mod.energyGain',
        group: 'Modifiers',
        label: 'Orb and perk energy multiplier',
        defaultText: '×{scale} energy gain ({pct}%)',
        tokens: ['{scale}', '{pct}'],
    },
    {
        key: 'mod.noChange',
        group: 'Modifiers',
        label: 'Modifier with no net change',
        defaultText: 'no change',
    },
    {
        key: 'mod.mobilityDelta',
        group: 'Modifiers',
        label: 'Mobility bonus',
        defaultText: '{value} Mobility{posture}',
        tokens: ['{value}', '{posture}'],
    },
    {
        key: 'mod.sprintFloor',
        group: 'Modifiers',
        label: 'Sprint speed floor',
        defaultText: 'Sprint floor {value} m/s{gain}',
        tokens: ['{value}', '{gain}'],
    },
    {
        key: 'mod.sprintFloorNoGain',
        group: 'Modifiers',
        label: 'Sprint floor no-gain note',
        defaultText: ' (no gain over {base})',
        tokens: ['{base}'],
    },
    {
        key: 'mod.additiveSpeed',
        group: 'Modifiers',
        label: 'Additive movement speed',
        defaultText: '{value} m/s {scope}{posture}',
        tokens: ['{value}', '{scope}', '{posture}'],
    },
    {
        key: 'mod.multiplierSpeed',
        group: 'Modifiers',
        label: 'Multiplicative movement speed',
        defaultText: '{amount} {scope}{posture}',
        tokens: ['{amount}', '{scope}', '{posture}'],
    },
    {
        key: 'mod.weaponWalkPenalty',
        group: 'Modifiers',
        label: 'Held weapon walk penalty',
        defaultText: '−{min}–{max}% walk speed, by Handling',
        tokens: ['{min}', '{max}'],
    },
    {
        key: 'mod.weaponJumpPenalty',
        group: 'Modifiers',
        label: 'Held weapon jump penalty',
        defaultText: '−{min}–{max}% jump height',
        tokens: ['{min}', '{max}'],
    },
    {
        key: 'mod.whilePosture',
        group: 'Modifiers',
        label: 'Posture suffix',
        defaultText: ' while {posture}',
        tokens: ['{posture}'],
    },

    // Movement effect scopes
    {
        key: 'scope.ForwardMultiplier',
        group: 'Movement scopes',
        label: 'Forward multiplier',
        defaultText: 'forward & sprint',
    },
    {
        key: 'scope.LongitudinalMultiplier',
        group: 'Movement scopes',
        label: 'Longitudinal multiplier',
        defaultText: 'fwd/back & sprint',
    },
    {
        key: 'scope.SidewaysMultiplier',
        group: 'Movement scopes',
        label: 'Sideways multiplier',
        defaultText: 'sideways',
    },
    {
        key: 'scope.SprintMultiplier',
        group: 'Movement scopes',
        label: 'Sprint multiplier',
        defaultText: 'sprint',
    },
    {
        key: 'scope.StrafeMultiplier',
        group: 'Movement scopes',
        label: 'Strafe multiplier',
        defaultText: 'back & sideways',
    },
    {
        key: 'scope.CrouchMultiplier',
        group: 'Movement scopes',
        label: 'Crouch multiplier',
        defaultText: 'crouched',
    },
    {
        key: 'scope.GroundedMultiplier',
        group: 'Movement scopes',
        label: 'Grounded multiplier',
        defaultText: 'on the ground',
    },
    {
        key: 'scope.JumpHeightMultiplier',
        group: 'Movement scopes',
        label: 'Jump height multiplier',
        defaultText: 'jump height',
    },
    {
        key: 'scope.StrafeAdditive',
        group: 'Movement scopes',
        label: 'Strafe additive',
        defaultText: 'back & sideways',
    },
    {
        key: 'scope.CrouchAdditive',
        group: 'Movement scopes',
        label: 'Crouch additive',
        defaultText: 'crouched',
    },
] as const;

export const DEFAULT_PHRASES: Readonly<Record<string, string>> = Object.fromEntries(
    PHRASE_CATALOG.map((entry) => [entry.key, entry.defaultText]),
);

export const PHRASE_GROUPS = ['Badges', 'Values', 'Hints', 'Modifiers', 'Movement scopes'] as const;

export function getPhrase(key: string, overrides?: Readonly<Record<string, string>>): string {
    if (overrides && Object.hasOwn(overrides, key)) return overrides[key]!;
    return DEFAULT_PHRASES[key] ?? '';
}

export function formatPhrase(
    key: string,
    vars: Readonly<Record<string, string | number>> = {},
    overrides?: Readonly<Record<string, string>>,
): string {
    const template = getPhrase(key, overrides);
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) =>
        Object.hasOwn(vars, name) ? String(vars[name]) : match,
    );
}

export function scopePhraseKey(
    type: Exclude<MovementEffectType, 'Mobility' | 'SprintBoost'>,
): string {
    return 'scope.' + type;
}

export interface LegendDefaultEntry {
    id: string;
    defaultText: string;
}

export const LEGEND_DEFAULT_TITLE = 'Legend';
export const LEGEND_DEFAULT_SUBTITLE = 'How to read these tooltips';

export const LEGEND_DEFAULT_ENTRIES: readonly LegendDefaultEntry[] = [
    {
        id: 'activity',
        defaultText: 'The value for that activity. Both show whenever they differ',
    },
    { id: 'shared', defaultText: 'No badge: the same in PvE and PvP' },
    { id: 'enhanced', defaultText: 'Enhanced bonus, active above 100' },
    { id: 'preview', defaultText: 'Enhanced bonus not reached yet: a preview of +10' },
    { id: 'same', defaultText: 'Same as the current value' },
    { id: 'cap', defaultText: 'Held at a movement speed cap' },
    { id: 'combo', defaultText: 'A combo: active only with both items' },
    { id: 'hidden', defaultText: 'Not shown in game' },
    { id: 'clarity', defaultText: 'Data from Clarity, not shown in game' },
];
