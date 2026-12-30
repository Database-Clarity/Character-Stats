import { ENHANCED_STAT_DOMAIN, type StatSpec } from './types';
import { curve } from '../fields/builders';
import { superAbilitySpec, superOverrideSpec } from '../entities';
import { pvpCooldownScalarField } from './cooldown';

export const superSpec: StatSpec = {
    name: 'Super',
    hash: 144602215,
    abilityKind: 'super',
    collections: { Abilities: superAbilitySpec, Overrides: superOverrideSpec },
    fields: [
        pvpCooldownScalarField(0.8, 8),

        curve('EnergyGainScalar', {
            help: "How effective outside sources of Super energy (Orbs of Power, dealing/taking damage, perks) are in PvE at each stat value (0–100), as a multiplier: 1 is normal. Also scales active Super regeneration alongside each Super's Active regeneration scalar. Stat values above 100 use the value at 100.",
            domain: [0, 100],
            items: { min: 0 },
            label: 'PvE energy gain scalar',
            description:
                'Values represent how effective external sources of Super Energy (Orbs of ' +
                'Power, exchanging damage, perks, etc.) are in PvE, and multiply each ' +
                "Super Ability's <ActiveRegenScalar> for active Super regeneration in PvE.",
        }),

        curve('PVPEnergyGainScalar', {
            help: 'How effective outside sources of Super energy (Orbs of Power, dealing/taking damage, perks) are in PvP at each stat value (0–100), as a multiplier: 1 is normal. Also scales active Super regeneration in PvP. Stat values above 100 use the value at 100.',
            domain: [0, 100],
            items: { min: 0 },
            label: 'PvP energy gain scalar',
            description:
                'Effectiveness of external Super energy sources in PvP, including Orbs of Power, ' +
                'damage exchanges, and perks. For active Super regeneration in PvP, multiply this ' +
                'value by the resolved ActiveRegenScalar for the activity.',
        }),

        curve('SuperDamageIncrease', {
            help: 'Extra Super damage in PvE, in %, for an enhanced Super stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvE Super damage increase (%)',
            description:
                'Percentage increase to Super Ability damage in PvE at each enhanced Super stat value.',
        }),

        curve('PVPSuperDamageIncrease', {
            help: 'Extra Super damage in PvP, in %, for an enhanced Super stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvP Super damage increase (%)',
            description:
                'Percentage increase to Super Ability damage in PvP at each enhanced Super stat value.',
        }),

        curve('SuperDurationIncrease', {
            help: 'Longer Super duration, in %, for an enhanced Super stat (100–200). Stat 100 means no enhancement. Only Supers with a Base duration get this increase.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'Super duration increase (%)',
            description:
                'Percentage duration increase for Abilities that define BaseDuration. ' +
                'Supers without BaseDuration do not receive a duration change through this field.',
        }),
    ],
};
