import { describe, expect, it } from 'vitest';
import { renderTooltip, statRegistry, type StatSource } from '../../core';
import {
    findMatchingPreviewAbility,
    findUnresolvedPlaceholders,
    splitUnresolvedPlaceholders,
    tooltipAbilityContext,
} from './previewData';
import { previewUsesStat } from './LocaleTextField';

const grenade = statRegistry.find((spec) => spec.name === 'Grenade')!;
const plain = {
    Hash: 1,
    Name: 'Firebolt',
    BaseCooldown: { pve: 64 },
    ChunkEnergyScalar: { pve: 1 },
};
const charged = { ...plain, Hash: 2, Name: 'Storm', ChargeBasedScaling: [1, 1.5] };
const source: StatSource = {
    Hash: 1735777505,
    Name: 'Grenade',
    Fields: { CooldownScalars: { Values: Array(101).fill(1) } },
    Abilities: [plain, charged],
};
const chargeText =
    'With {{ChargeCount|ChargeList}} stored charges, {{AbilityName}} recharges ' +
    '{{ChargeBasedScaling|ChargeList}} faster.';

describe('unresolved tooltip placeholders', () => {
    it('lists the placeholder tokens left in rendered text', () => {
        expect(findUnresolvedPlaceholders('Lasts 10s')).toEqual([]);
        expect(findUnresolvedPlaceholders('{{A}} and {{B|ChargeList}} and {{A}}')).toEqual([
            '{{A}}',
            '{{B|ChargeList}}',
            '{{A}}',
        ]);
    });

    it('splits rendered text into plain runs and unresolved tokens', () => {
        expect(splitUnresolvedPlaceholders('With {{X}} charges{{Y}}')).toEqual([
            { text: 'With ', unresolved: false },
            { text: '{{X}}', unresolved: true },
            { text: ' charges', unresolved: false },
            { text: '{{Y}}', unresolved: true },
        ]);
        expect(splitUnresolvedPlaceholders('plain')).toEqual([
            { text: 'plain', unresolved: false },
        ]);
        expect(splitUnresolvedPlaceholders('')).toEqual([]);
    });

    it('leaves ability placeholders unresolved for an ability without that data', () => {
        const rendered = renderTooltip(
            chargeText,
            source,
            grenade,
            100,
            tooltipAbilityContext(source, plain, 100, plain.Name),
        );
        expect(findUnresolvedPlaceholders(rendered)).toEqual([
            '{{ChargeCount|ChargeList}}',
            '{{ChargeBasedScaling|ChargeList}}',
        ]);
    });
});

describe('matching preview ability', () => {
    it('finds the first ability whose context resolves every placeholder', () => {
        expect(findMatchingPreviewAbility(chargeText, source, grenade, 100, [plain, charged])).toBe(
            1,
        );
        expect(findMatchingPreviewAbility(chargeText, source, grenade, 100, [charged, plain])).toBe(
            0,
        );
    });

    it('returns -1 when no ability resolves the entry', () => {
        expect(findMatchingPreviewAbility(chargeText, source, grenade, 100, [plain])).toBe(-1);
        expect(findMatchingPreviewAbility(chargeText, source, grenade, 100, [])).toBe(-1);
        // A source field the stat has no value for: no ability can fill it.
        expect(
            findMatchingPreviewAbility(
                '{{PVEGrenadeDamageIncrease}}{{Percent}}',
                source,
                grenade,
                100,
                [plain, charged],
            ),
        ).toBe(-1);
    });

    it('returns -1 for text without placeholders', () => {
        expect(findMatchingPreviewAbility('No tokens', source, grenade, 100, [plain])).toBe(-1);
    });

    it('needs an ability name for {{AbilityName}}', () => {
        const text = '{{AbilityName}} has a {{Cooldown}}{{Time}} cooldown';
        expect(findMatchingPreviewAbility(text, source, grenade, 100, [plain])).toBe(0);
        expect(
            findMatchingPreviewAbility(text, source, grenade, 100, [plain], () => undefined),
        ).toBe(-1);
    });

    it('keeps the empty context for no ability', () => {
        expect(tooltipAbilityContext(source, undefined, 100)).toEqual({});
    });
});

describe('stat-dependent text preview', () => {
    const noCurves = { ...grenade, fields: grenade.fields.filter((f) => f.kind !== 'curve') };
    const bare: StatSource = { Hash: 1, Name: 'Grenade', Fields: {} };

    it('uses the stat value when the stat has curve fields', () => {
        expect(grenade.fields.some((f) => f.kind === 'curve')).toBe(true);
        expect(previewUsesStat(grenade, bare)).toBe(true);
    });

    it('uses the stat value when the source has cooldown scalars', () => {
        expect(previewUsesStat(noCurves, source)).toBe(true);
    });

    it('ignores the stat value without curves or cooldown scalars', () => {
        expect(previewUsesStat(noCurves, bare)).toBe(false);
    });
});
