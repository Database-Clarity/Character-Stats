import {
    effectiveCooldown,
    effectiveSuperDuration,
    formatChargeList,
    renderTooltip,
    type StatSource,
    type StatSpec,
    collectionItems,
    isAbilityRole,
    isRecord,
    statRegistry,
    validateEntity,
    type EntitySpec,
    abilitySpec,
    superAbilitySpec,
    overrideSpec,
    superOverrideSpec,
    type Ability,
    type SuperAbility,
    type Override,
    type SuperOverride,
} from '../../core';

export function isPreviewAbility(
    value: unknown,
): value is Record<string, unknown> & (Ability | SuperAbility) {
    return (
        isRecord(value) &&
        [abilitySpec, superAbilitySpec].some((spec) =>
            validateEntity(spec, value).every((issue) => issue.severity !== 'error'),
        )
    );
}

export function isPreviewOverride(
    value: unknown,
): value is Record<string, unknown> & (Override | SuperOverride) {
    return (
        isRecord(value) &&
        [overrideSpec, superOverrideSpec].some((spec) =>
            validateEntity(spec, value).every((issue) => issue.severity !== 'error'),
        )
    );
}

export function previewEntityIssue(spec: EntitySpec, value: unknown): string | undefined {
    const issue = validateEntity(spec, value).find((candidate) => candidate.severity === 'error');
    if (!issue) return undefined;
    const field = issue.path === spec.name ? '' : issue.path.slice(spec.name.length + 1);
    return field ? field + ': ' + issue.message : issue.message;
}

export function previewCollections(source: unknown) {
    const stat = isRecord(source)
        ? statRegistry.find((spec) => spec.name === source.Name)
        : undefined;
    const collections = stat?.collections ?? {};
    const overrides: (Record<string, unknown> & (Override | SuperOverride))[] = [];
    const invalidOverrides: { name: string; reason: string }[] = [];
    for (const [collection, spec] of Object.entries(collections)) {
        const entries = isRecord(source) ? source[collection] : undefined;
        if (spec.role !== 'override' || !Array.isArray(entries)) continue;
        entries.forEach((value, index) => {
            const issue = previewEntityIssue(spec, value);
            if (issue) {
                const name = isRecord(value)
                    ? String(value.Name ?? value.Hash ?? 'Override ' + (index + 1))
                    : 'Override ' + (index + 1);
                invalidOverrides.push({ name, reason: issue });
            } else overrides.push(value as Record<string, unknown> & (Override | SuperOverride));
        });
    }
    return {
        collections,
        invalidOverrides,
        abilities: collectionItems(source, collections, (entity) => isAbilityRole(entity.role)),
        overrides,
    };
}

export function tooltipAbilityContext(
    source: StatSource,
    ability: Ability | SuperAbility | undefined,
    statValue: number,
    manifestName?: string,
) {
    const context: Record<string, string | number> = {};
    if (!ability) return context;
    if (manifestName) context.AbilityName = manifestName;
    try {
        const cooldown = effectiveCooldown(source, ability, statValue, []).cooldown;
        if (Number.isFinite(cooldown)) context.Cooldown = cooldown;
    } catch {
        // Invalid source curves have no calculated preview.
    }
    if ('ActiveRegenScalar' in ability && ability.BaseDuration !== undefined) {
        try {
            const duration = effectiveSuperDuration(source, ability, statValue);
            if (duration !== undefined) {
                context.BaseDuration = ability.BaseDuration;
                context.SuperDuration = duration;
            }
        } catch {
            // Invalid source curves have no calculated duration preview.
        }
    }
    if ('ChargeBasedScaling' in ability && ability.ChargeBasedScaling?.length) {
        Object.assign(context, formatChargeList(ability.ChargeBasedScaling));
    }
    return context;
}

/** A `{{…}}` token left in rendered tooltip text: the preview had no data for it. */
const UNRESOLVED_PLACEHOLDER = /({{[^}]*}})/g;

/** The placeholder tokens that rendering left in `rendered`, in order (duplicates kept). */
export function findUnresolvedPlaceholders(rendered: string): string[] {
    return rendered.match(UNRESOLVED_PLACEHOLDER) ?? [];
}

/** Rendered tooltip text split into plain runs and unresolved placeholder tokens. */
export function splitUnresolvedPlaceholders(
    rendered: string,
): { text: string; unresolved: boolean }[] {
    return rendered
        .split(UNRESOLVED_PLACEHOLDER)
        .map((text, index) => ({ text, unresolved: index % 2 === 1 }))
        .filter((part) => part.text !== '');
}

/**
 * Index of the first preview ability whose tooltip context resolves every placeholder of `text`,
 * or -1 when none does. Driven only by what each context and the source can render, never by
 * the locale ID or field names.
 */
export function findMatchingPreviewAbility(
    text: string,
    source: StatSource,
    spec: StatSpec,
    statValue: number,
    abilities: readonly (Ability | SuperAbility)[],
    abilityName: (ability: Ability | SuperAbility) => string | undefined = (ability) =>
        ability.Name,
): number {
    if (findUnresolvedPlaceholders(text).length === 0) return -1;
    return abilities.findIndex((ability) => {
        const context = tooltipAbilityContext(source, ability, statValue, abilityName(ability));
        const rendered = renderTooltip(text, source, spec, statValue, context);
        return findUnresolvedPlaceholders(rendered).length === 0;
    });
}

/** Display-only speed formatting; never round values returned by the core calculator. */
export { formatMovementSpeed } from '../../core';

export interface FormattedDelta {
    /** `increase`/`decrease` only describe the sign; every delta renders in the neutral colour. */
    direction: 'increase' | 'decrease' | 'mixed' | 'zero' | 'approx';
    arrow: string;
    text: string;
    accessibleLabel: string;
}

/**
 * Display text for a computed difference, at the same precision as the values it compares
 * (`digits` fraction digits): exact zero is `—`, a non-zero difference that rounds to zero is
 * `≈ 0`, and the sign and arrow carry the direction (never a colour). A range (`max`) shows both
 * ends. `unit` is appended when given.
 */
export function formatDelta(
    delta: number,
    digits: number,
    {
        max,
        unit,
        baseline = 'no sources',
        trim = false,
    }: {
        max?: number;
        unit?: string;
        baseline?: string;
        /** Drop trailing zeros, for values that are shown without them (cooldown seconds). */
        trim?: boolean;
    } = {},
): FormattedDelta {
    const suffix = unit ? ` ${unit}` : '';
    const scale = 10 ** digits;
    const round = (value: number) =>
        Math.round((Math.abs(value) + Number.EPSILON * Math.max(1, Math.abs(value))) * scale) /
        scale;
    const amount = (value: number) =>
        trim ? String(Number(round(value).toFixed(digits))) : round(value).toFixed(digits);
    const high = max ?? delta;
    if (delta === 0 && high === 0)
        return {
            direction: 'zero',
            arrow: '',
            text: '—',
            accessibleLabel: `Same as with ${baseline}`,
        };
    if (round(delta) === 0 && round(high) === 0)
        return {
            direction: 'approx',
            arrow: '',
            text: '≈ 0',
            accessibleLabel: `Less than ${(1 / scale).toFixed(digits)}${suffix} different from ${baseline}`,
        };
    const signed = (value: number) => `${value < 0 ? '−' : '+'}${amount(value)}`;
    if (Math.sign(delta) * Math.sign(high) < 0) {
        const text = `${signed(delta)} to ${signed(high)}${suffix}`;
        return {
            direction: 'mixed',
            arrow: '↕',
            text,
            accessibleLabel: `Mixed change compared with ${baseline}: ${text}`,
        };
    }
    const direction = delta > 0 || high > 0 ? 'increase' : 'decrease';
    const sign = direction === 'increase' ? '+' : '−';
    const low = amount(delta);
    const top = amount(high);
    const text = low === top ? `${sign}${low}${suffix}` : `${sign}${low}–${top}${suffix}`;
    return {
        direction,
        arrow: direction === 'increase' ? '↑' : '↓',
        text,
        accessibleLabel: `${direction === 'increase' ? 'Increase' : 'Decrease'} of ${
            low === top ? low : `${low} to ${top}`
        }${suffix} compared with ${baseline}`,
    };
}
