import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { abilitySpec, superAbilitySpec } from '../../core';
import { AbilityGroupEditor } from './AbilityGroupEditor';
import { formatMemberDetailValue, memberClickAction, memberDetailValues } from './MemberDetailIcon';

describe('cooldown group member details', () => {
    it('keeps ordinary and Ctrl clicks on tooltips, defers double-click, and lets a tap navigate on hover-less devices', () => {
        const click = { detail: 1, ctrlKey: false, shiftKey: false };
        expect(memberClickAction(click)).toBe('tooltip');
        expect(memberClickAction({ ...click, detail: 2 })).toBe('defer');
        expect(memberClickAction({ ...click, ctrlKey: true })).toBe('tooltip');
        expect(memberClickAction({ ...click, shiftKey: true })).toBe('navigate');
        expect(memberClickAction(click, true)).toBe('navigate');
        expect(memberClickAction({ ...click, detail: 2 }, true)).toBe('navigate');
        expect(memberClickAction(click, false)).toBe('tooltip');
    });

    it('lists each ability and resolves manifest names with source-name fallback', () => {
        const members = [
            { Hash: 1, Name: 'Firebolt', BaseCooldown: { pve: 64 }, ChunkEnergyScalar: { pve: 1 } },
            {
                Hash: 2,
                Name: 'Source name',
                BaseCooldown: { pve: 64 },
                ChunkEnergyScalar: { pve: 0.8 },
            },
        ];
        const html = renderToStaticMarkup(
            createElement(AbilityGroupEditor, {
                spec: abilitySpec,
                items: members,
                members,
                memberIds: ['1', '2'],
                idKey: 'Hash',
                collection: 'Abilities',
                file: 'sources/stats/grenade.json',
                savedById: new Map(),
                getManifestName: (hash) => (hash === 2 ? 'Manifest name' : undefined),
                contextOpen: false,
                onToggleContext: () => {},
                onBack: () => {},
                onOpenMember: () => {},
                onChange: () => {},
            }),
        );
        // One member row each: the full source name (never hover-only) and Open.
        expect(html.match(/class="group-member-row"/g)).toHaveLength(2);
        expect(html).toContain('<span class="group-member-name">Firebolt</span>');
        expect(html).toContain('<span class="group-member-name">Source name</span>');
        expect(html).toContain('aria-label="Open Source name"');
        expect(html).not.toContain('identity-hash');
        expect(html.indexOf('Base cooldown')).toBeLessThan(html.indexOf('class="group-members"'));
    });

    it('includes each schema-defined relevant value and marks optional values as absent', () => {
        const ability = memberDetailValues(abilitySpec, {
            Hash: 1,
            Name: 'Firebolt',
            BaseCooldown: { pve: 64 },
            ChunkEnergyScalar: { pve: 1 },
        });
        expect(ability.filter(({ field }) => field).map(({ field }) => field?.key)).toEqual(
            abilitySpec.fields
                .map(({ key }) => key)
                .filter((key) => key !== 'Hash' && key !== 'Name'),
        );
        const optional = ability.find(({ field }) => field?.key === 'ChargeBasedScaling');
        expect(formatMemberDetailValue(optional?.value, optional?.field)).toBe(
            'Not set (optional)',
        );

        const superAbility = memberDetailValues(superAbilitySpec, {
            Hash: 3,
            Name: 'Nova Bomb',
            BaseCooldown: { pve: 600 },
            ActiveRegenScalar: { pve: 1.25 },
        });
        expect(superAbility.filter(({ field }) => field).map(({ field }) => field?.key)).toEqual(
            superAbilitySpec.fields
                .map(({ key }) => key)
                .filter((key) => key !== 'Hash' && key !== 'Name'),
        );
        expect(superAbility.find(({ field }) => field?.key === 'ActiveRegenScalar')?.value).toEqual(
            { pve: 1.25 },
        );
    });

    it('formats structured fields without truncating their current values', () => {
        const chargeValues = [{ Charges: 2, Multiplier: 0.855 }];
        const details = memberDetailValues(abilitySpec, {
            Hash: 1,
            Name: 'Firebolt',
            BaseCooldown: { pve: 82.123 },
            ChunkEnergyScalar: { pve: 0.855 },
            ChargeBasedScaling: chargeValues,
        });
        expect(
            formatMemberDetailValue(
                details.find(({ field }) => field?.key === 'ChargeBasedScaling')?.value,
                abilitySpec.fields.find(({ key }) => key === 'ChargeBasedScaling'),
            ),
        ).toContain('"Multiplier": 0.855');
        expect(
            formatMemberDetailValue(
                details.find(({ field }) => field?.key === 'BaseCooldown')?.value,
                abilitySpec.fields.find(({ key }) => key === 'BaseCooldown'),
            ),
        ).toContain('82.123');
    });
});
