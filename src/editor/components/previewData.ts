import {
    effectiveCooldown,
    effectiveSuperDuration,
    formatChargeList,
    type StatSource,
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

/** Display-only speed formatting; never round values returned by the core calculator. */
export function formatMovementSpeed(speed: number): string {
    const rounded = Math.round((speed + Number.EPSILON * Math.max(1, Math.abs(speed))) * 100) / 100;
    return rounded.toFixed(2);
}
