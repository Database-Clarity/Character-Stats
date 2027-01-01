import type { MovementEffectType } from '../core/entities';

export const PHRASE_GROUPS = [
    'Badges',
    'Values',
    'Headings',
    'Breakdown',
    'Movement scopes',
] as const;
type PhraseGroup = (typeof PHRASE_GROUPS)[number];

export interface PhraseMeta {
    key: string;
    group: PhraseGroup;
    label: string;
    defaultText: string;
    tokens?: readonly string[];
}

export const PHRASE_CATALOG: readonly PhraseMeta[] = [
    // Badges
    { key: 'tag.pve', group: 'Badges', label: 'PvE column', defaultText: 'PvE' },
    { key: 'tag.pvp', group: 'Badges', label: 'PvP column', defaultText: 'PvP' },
    { key: 'tag.cap', group: 'Badges', label: 'Cap badge', defaultText: 'max' },
    { key: 'tag.hidden', group: 'Badges', label: 'Hidden stat badge', defaultText: 'Hidden' },
    { key: 'cell.none', group: 'Badges', label: 'Does not apply', defaultText: '–' },

    // Values
    {
        key: 'value.range',
        group: 'Values',
        label: 'Range of values',
        defaultText: '{min}–{max}',
        tokens: ['{min}', '{max}'],
    },
    {
        key: 'compare.at',
        group: 'Values',
        label: 'Compared stat value',
        defaultText: 'At {value} {stat}',
        tokens: ['{value}', '{stat}'],
    },

    // Section headings
    { key: 'hint.base', group: 'Headings', label: 'Base section', defaultText: '0–100' },
    {
        key: 'hint.enhancedActive',
        group: 'Headings',
        label: 'Enhanced section',
        defaultText: '101–200',
    },
    {
        key: 'hint.enhancedInactive',
        group: 'Headings',
        label: 'Enhanced section before 101',
        defaultText: '101–200, not active yet',
    },

    // Breakdown lines
    {
        key: 'step.stat',
        group: 'Breakdown',
        label: 'The stat itself',
        defaultText: '{value} {stat}',
        tokens: ['{value}', '{stat}'],
    },
    { key: 'step.crucible', group: 'Breakdown', label: 'Crucible', defaultText: 'Crucible' },
    {
        key: 'step.twice',
        group: 'Breakdown',
        label: 'Super stat applied twice',
        defaultText: '{field}, applied twice',
        tokens: ['{field}'],
    },
    {
        key: 'step.chargesStored',
        group: 'Breakdown',
        label: 'Cooldown with stored charges',
        defaultText: 'Passive Cooldown with {count} stored',
        tokens: ['{count}'],
    },
    { key: 'step.speedCap', group: 'Breakdown', label: 'Speed cap', defaultText: 'Speed cap' },

    // Movement effect scopes
    {
        key: 'scope.SprintBoost',
        group: 'Movement scopes',
        label: 'Sprint boost',
        defaultText: 'minimum base sprint speed',
    },
    {
        key: 'scope.noGain',
        group: 'Movement scopes',
        label: 'Sprint boost below the class speed',
        defaultText: '{scope}, no gain over {base} m/s',
        tokens: ['{scope}', '{base}'],
    },
    {
        key: 'scope.posture',
        group: 'Movement scopes',
        label: 'Only in one posture',
        defaultText: '{scope}, only {posture}',
        tokens: ['{scope}', '{posture}'],
    },
    {
        key: 'scope.byHandling',
        group: 'Movement scopes',
        label: 'Depends on Handling',
        defaultText: 'walking, by Handling',
    },
    {
        key: 'scope.byMobility',
        group: 'Movement scopes',
        label: 'Depends on Mobility',
        defaultText: 'ground jumps, by Mobility',
    },
    {
        key: 'scope.ForwardMultiplier',
        group: 'Movement scopes',
        label: 'Forward multiplier',
        defaultText: 'forward and sprint',
    },
    {
        key: 'scope.LongitudinalMultiplier',
        group: 'Movement scopes',
        label: 'Longitudinal multiplier',
        defaultText: 'forward, backward and sprint',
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
        defaultText: 'backward and sideways',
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
        defaultText: 'all ground speeds',
    },
    {
        key: 'scope.JumpHeightMultiplier',
        group: 'Movement scopes',
        label: 'Jump height multiplier',
        defaultText: 'ground jumps',
    },
    {
        key: 'scope.StrafeAdditive',
        group: 'Movement scopes',
        label: 'Strafe additive',
        defaultText: 'backward and sideways',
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

export function scopePhraseKey(type: Exclude<MovementEffectType, 'Mobility'>): string {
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
        id: 'term',
        defaultText: 'Hover or tap a name for what it means and where it is in the data',
    },
    { id: 'override', defaultText: 'Changed by your class, subclass or an equipped item' },
    { id: 'replaced', defaultText: 'Replaced by a highlighted line below it' },
    { id: 'enhanced', defaultText: 'Enhanced bonus, active above 100' },
    { id: 'none', defaultText: 'Does not apply in that activity' },
    { id: 'cap', defaultText: 'At the cap: more bonuses do nothing' },
    { id: 'combo', defaultText: 'Active only with both items' },
];
