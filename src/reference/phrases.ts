export const PHRASE_GROUPS = ['Badges', 'Values', 'Breakdown'] as const;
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
        key: 'step.squared',
        group: 'Breakdown',
        label: 'Super stat on energy from damage',
        defaultText: '{field}, squared',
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

export interface LegendDefaultEntry {
    id: string;
    defaultText: string;
}

export const LEGEND_DEFAULT_TITLE = 'Legend';

export const LEGEND_DEFAULT_ENTRIES: readonly LegendDefaultEntry[] = [
    { id: 'term', defaultText: 'Hover or tap for what it means' },
    { id: 'override', defaultText: 'Changed by your class, subclass or gear' },
    { id: 'replaced', defaultText: 'Replaced by a change below it' },
    { id: 'enhanced', defaultText: 'Enhanced bonus above 100' },
    { id: 'none', defaultText: 'Does not apply there' },
    { id: 'cap', defaultText: 'At the cap' },
];
