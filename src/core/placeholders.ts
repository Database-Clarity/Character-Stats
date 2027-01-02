import type { FieldSpec } from './fields';
import { CHARGE_LIST_TOKENS, FORMATTING_TOKENS } from './locale';
import type { StatSpec } from './stats';

/** One thing a locale string can insert: what it is called, what it means and its exact text. */
export interface PlaceholderOption {
    /** The text to insert, with the unit: `{{FlinchResistance}}{{Percent}}`. */
    token: string;
    /** The placeholder's own name, `FlinchResistance`. */
    key: string;
    /** A readable name, such as "Flinch resistance". */
    label: string;
    /** What it stands for, when the label alone does not say. */
    hint?: string;
}

const unitTokens: Readonly<Record<string, keyof typeof FORMATTING_TOKENS>> = {
    '%': 'Percent',
    HP: 'HP',
    s: 'Time',
    '%/s': 'PercentPerSecond',
};

const wrap = (name: string) => '{{' + name + '}}';

/** Splits a registry label such as "PvE health (HP)" into its name and its unit. */
export function labelParts(label: string): { name: string; unit?: string } {
    const match = /^(.*) \(([^)]*)\)$/.exec(label);
    return match ? { name: match[1]!, unit: match[2]! } : { name: label };
}

const contextual: Readonly<Record<string, Omit<PlaceholderOption, 'key'>>> = {
    AbilityName: { token: '{{AbilityName}}', label: 'Ability name' },
    Cooldown: {
        token: '{{Cooldown}}{{Time}}',
        label: 'Passive cooldown',
        hint: 'After the stat and everything equipped',
    },
    BaseDuration: {
        token: '{{BaseDuration}}{{Time}}',
        label: 'Super duration at 100 or below',
    },
    SuperDuration: { token: '{{SuperDuration}}{{Time}}', label: 'Super duration now' },
    ChargeCount: {
        token: '{{ChargeCount|ChargeList}}',
        label: 'Stored charges',
        hint: 'A list: 0|1|2',
    },
    ChargeBasedScaling: {
        token: '{{ChargeBasedScaling|ChargeList}}',
        label: 'Recharge bonus per stored charge',
        hint: 'A list: 0%|41.5%|125%',
    },
    Enhancement: {
        token: '{{Enhancement}}',
        label: '“Enhanced:” label',
        hint: 'Starts the part that needs more than 100 in the stat',
    },
};

const contextOption = (key: string): PlaceholderOption => ({ key, ...contextual[key]! });

const isNumeric = (field: FieldSpec) =>
    field.exported !== false &&
    field.published !== false &&
    ['int', 'number', 'curve'].includes(field.kind);

function fieldOption(field: FieldSpec): PlaceholderOption {
    const { name, unit } = labelParts(field.label ?? field.key);
    // A scalar reads as a percentage in a sentence: 0.9 becomes 90%.
    if (field.key.includes('Scalar'))
        return { key: field.key, label: name, token: wrap(field.key + '|ScalarPercent') };
    const unitToken = unit === undefined ? undefined : unitTokens[unit];
    return {
        key: field.key,
        label: name,
        token: wrap(field.key) + (unitToken ? wrap(unitToken) : ''),
    };
}

/** A field, and its square where texts need that too. */
const fieldOptions = (field: FieldSpec): PlaceholderOption[] => [
    fieldOption(field),
    ...(field.squaredLabel
        ? [
              {
                  key: field.key,
                  label: field.squaredLabel,
                  token: wrap(field.key + '|SquaredPercent'),
              },
          ]
        : []),
];

/** Everything the string with this locale ID can insert. Strings of no stat can insert nothing. */
export function placeholderOptions(
    localeId: string,
    spec: StatSpec | undefined,
): PlaceholderOption[] {
    if (localeId.endsWith('ChargeBasedScaling') || localeId.endsWith('ChargeBasedScalingTooltip'))
        return ['AbilityName', ...[...CHARGE_LIST_TOKENS].reverse()].map(contextOption);
    if (!spec || localeId.startsWith('Movement.')) return [];
    const hasAbility = spec.fields.some(({ key }) => key === 'EnergyGainScalar');
    const isDuration = localeId.endsWith('DurationTooltip');
    return [
        ...(hasAbility ? ['AbilityName', 'Cooldown'] : []).map(contextOption),
        ...(isDuration ? ['BaseDuration', 'SuperDuration'] : []).map(contextOption),
        ...spec.fields.filter(isNumeric).flatMap(fieldOptions),
        contextOption('Enhancement'),
    ];
}

/** A run of plain text, or one inserted value together with the unit written right after it. */
export type TemplateSegment =
    { kind: 'text'; text: string } | { kind: 'token'; text: string; key: string };

const units = Object.values(unitTokens).join('|');
const tokenPattern = new RegExp(
    `\\{\\{([^{}|]+)(?:\\|[^{}]*)?\\}\\}(?:\\{\\{(?:${units})\\}\\})?`,
    'g',
);

/** Splits a locale string into plain text and inserted values. Joining the texts restores it. */
export function parseTemplate(template: string): TemplateSegment[] {
    const segments: TemplateSegment[] = [];
    let end = 0;
    for (const match of template.matchAll(tokenPattern)) {
        if (match.index > end)
            segments.push({ kind: 'text', text: template.slice(end, match.index) });
        segments.push({ kind: 'token', text: match[0], key: match[1]!.trim() });
        end = match.index + match[0].length;
    }
    if (end < template.length) segments.push({ kind: 'text', text: template.slice(end) });
    return segments;
}

/** The option behind an inserted value: the one written exactly so, or else any with its key. */
export const optionFor = (options: readonly PlaceholderOption[], key: string, token?: string) =>
    options.find((option) => option.token === token) ??
    options.find((option) => option.key === key);

/** Options whose name, placeholder or hint contains every typed word. */
export function searchOptions(
    options: readonly PlaceholderOption[],
    query: string,
): PlaceholderOption[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const starts = (option: PlaceholderOption) =>
        Number(option.label.toLowerCase().startsWith(words[0] ?? ''));
    return options
        .filter(({ label, key, hint }) => {
            const text = (label + ' ' + key + ' ' + (hint ?? '')).toLowerCase();
            return words.every((word) => text.includes(word));
        })
        .sort((a, b) => starts(b) - starts(a));
}
