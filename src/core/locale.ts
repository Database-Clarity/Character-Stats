import { evaluateCurve, type Curve } from './curves';
import { isRecord, type FieldSpec, type ValidationIssue } from './fields';
import type { StatSpec } from './stats';
import type { StatSource } from './sources';

export type LocaleData = Record<string, unknown>;

export const FORMATTING_TOKENS = {
    Percent: '%',
    HP: ' HP',
    Time: 's',
    PercentPerSecond: '%/s',
    Scalar: '\u00d7',
    Enhancement: 'Enhanced:',
    Cooldown: '{{Cooldown}}',
    AbilityName: '{{AbilityName}}',
    ChargeCount: '{{ChargeCount}}',
    ChargeBasedScaling: '{{ChargeBasedScaling}}',
    BaseDuration: '{{BaseDuration}}',
    SuperDuration: '{{SuperDuration}}',
} as const;

/** Contextual tokens that accept the `ChargeList` formatter. */
export const CHARGE_LIST_TOKENS = ['ChargeBasedScaling', 'ChargeCount'] as const;

/**
 * Formats an ability's ChargeBasedScaling array the way tooltips list it per stored charge:
 * `[1, 1.415, 2.25]` becomes `0%|41.5%|125%` (increase over the base rate) and the charge
 * counts become `0|1|2`. `{{ChargeBasedScaling|ChargeList}}` and
 * `{{ChargeCount|ChargeList}}` render these values.
 */
export function formatChargeList(scalars: readonly number[]): {
    ChargeBasedScaling: string;
    ChargeCount: string;
} {
    return {
        ChargeBasedScaling: scalars
            .map((scalar) => String(Number(((scalar - 1) * 100).toPrecision(12))) + '%')
            .join('|'),
        ChargeCount: scalars.map((_, index) => index).join('|'),
    };
}

/** Formatters that turn a scalar into a percentage: 0.9 becomes 90%, or 81% when squared. */
const PERCENT_FORMATTERS: Readonly<Record<string, (scalar: number) => number>> = {
    ScalarPercent: (scalar) => scalar * 100,
    // Squaring adds decimals that no curve has, so this one rounds to two.
    SquaredPercent: (scalar) => Number((scalar * scalar * 100).toFixed(2)),
};

const isChargeListToken = (key: string): boolean =>
    (CHARGE_LIST_TOKENS as readonly string[]).includes(key);

export function resolveLocale(locale: LocaleData, id: string): string | undefined {
    let node: unknown = locale;
    for (const key of id.split('.')) {
        node = isRecord(node) && Object.hasOwn(node, key) ? node[key] : undefined;
    }
    return typeof node === 'string' ? node : undefined;
}

type Placeholder = {
    raw: string;
    start: number;
    expression: string;
    key: string;
    formatter: string | undefined;
    extra: string[];
};

function parsePlaceholders(text: string): Placeholder[] {
    return Array.from(text.matchAll(/\{\{+[^{}]*\}*|\}\}+/g), (match) => {
        const [raw] = match;
        const expression = /^\{\{([^{}]*)\}\}$/.exec(raw)?.[1]?.trim() ?? '';
        const [key = '', formatter, ...extra] = expression.split('|').map((part) => part.trim());
        return { raw, start: match.index, expression, key, formatter, extra };
    });
}

export function extractPlaceholders(text: string): string[] {
    return [
        ...new Set(
            parsePlaceholders(text)
                .map(({ expression }) => expression)
                .filter(Boolean),
        ),
    ];
}

function placeholderError(
    { expression, key, formatter, extra }: Placeholder,
    field: FieldSpec | string | undefined,
    hasContext = false,
): string | undefined {
    if (!expression || !key) return 'Malformed placeholder delimiters or missing name';
    const unknown = 'Unknown placeholder {{' + key + '}}';
    if (formatter === undefined) {
        return field || hasContext || Object.hasOwn(FORMATTING_TOKENS, key) ? undefined : unknown;
    }
    if (extra.length === 0) {
        if (formatter === 'ChargeList' && isChargeListToken(key)) return;
        if (Object.hasOwn(PERCENT_FORMATTERS, formatter)) {
            if (!field) return unknown;
            // String-only callers can validate names but have no registry type information.
            if (typeof field === 'string') {
                if (!Object.hasOwn(FORMATTING_TOKENS, key)) return;
            } else if (['int', 'number', 'curve'].includes(field.kind)) {
                return;
            }
            return formatter + ' requires a numeric field in {{' + expression + '}}';
        }
    }
    return 'Unknown placeholder formatter in {{' + expression + '}}';
}

export function validatePlaceholders(
    text: string,
    fields: readonly (FieldSpec | string)[],
    path = '',
): ValidationIssue[] {
    const messages = new Set<string>();
    for (const token of parsePlaceholders(text)) {
        const field = fields.find((f) => (typeof f === 'string' ? f : f.key) === token.key);
        const message = placeholderError(token, field);
        if (message) messages.add(message);
    }
    return Array.from(messages, (message) => ({ path, message, severity: 'error' }));
}

export const localeId = (stat: string, key: string): string =>
    key === 'ChargeBasedScalingTooltip' ? 'ChargeBasedScaling' : stat + '.' + key;

export function renderTooltip(
    text: string,
    source: StatSource,
    spec: StatSpec,
    statValue: number,
    context: Record<string, string | number> = {},
): string {
    function render(token: Placeholder): string {
        const { raw: match, key: fieldKey, formatter } = token;
        const field = spec.fields.find((f) => f.key === fieldKey);
        const hasContext = Object.hasOwn(context, fieldKey);
        if (placeholderError(token, field, hasContext)) return match;
        if ((formatter === undefined || formatter === 'ChargeList') && hasContext) {
            return String(context[fieldKey]);
        }
        if (formatter === 'ChargeList') return match;
        const value = source.Fields[fieldKey];
        const renderNumber = (number: number): string => {
            if (formatter === undefined) return String(number);
            const percent = PERCENT_FORMATTERS[formatter]?.(number) ?? NaN;
            return Number.isFinite(percent) ? String(Number(percent.toPrecision(15))) + '%' : match;
        };
        if (field && value !== undefined) {
            if (field.domain && isRecord(value)) {
                const x = Math.max(
                    field.domain[0],
                    Math.min(field.domain[1], Math.trunc(statValue)),
                );
                try {
                    return renderNumber(evaluateCurve(value as unknown as Curve, x, field.domain));
                } catch {
                    return match;
                }
            }
            if (typeof value === 'number') {
                return renderNumber(value);
            }
        }
        return formatter === undefined && Object.hasOwn(FORMATTING_TOKENS, fieldKey)
            ? FORMATTING_TOKENS[fieldKey as keyof typeof FORMATTING_TOKENS]
            : match;
    }

    let result = '';
    let end = 0;
    for (const token of parsePlaceholders(text)) {
        result += text.slice(end, token.start) + render(token);
        end = token.start + token.raw.length;
    }
    return result + text.slice(end);
}
