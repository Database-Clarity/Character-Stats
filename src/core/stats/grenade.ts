import { ENHANCED_STAT_DOMAIN, type StatSpec } from './types';
import { curve } from '../fields/builders';
import { abilitySpec, overrideSpec } from '../entities';
import { cooldownScalarsField, pvpCooldownScalarField } from './cooldown';

export const grenadeSpec: StatSpec = {
    name: 'Grenade',
    hash: 1735777505,
    abilityKind: 'grenade',
    collections: { Abilities: abilitySpec, Overrides: overrideSpec },
    fields: [
        cooldownScalarsField(),

        pvpCooldownScalarField(0.7, 8),

        curve('EnergyGainScalar', {
            help: 'How effective outside sources of Grenade energy (such as perks) are at each stat value (0–100), as a multiplier: 1 is normal. Stat values above 100 use the value at 100.',
            domain: [0, 100],
            items: { min: 0 },
            label: 'Energy gain scalar',
            description: 'Values represent how effective external sources of Grenade Energy are.',
        }),

        curve('PVEGrenadeDamageIncrease', {
            help: 'Extra Grenade ability damage in PvE, in %, for an enhanced Grenade stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvE Grenade damage increase (%)',
            description:
                'Percentage increase to Grenade Ability damage in PvE at each enhanced ' +
                'Grenade stat value. It also applies to Grapple melee attacks, on top of the ' +
                'Melee stat bonus, except against bosses: use PVEGrappleMeleeBossDamageIncrease.',
        }),

        curve('PVPGrenadeDamageIncrease', {
            help: 'Extra Grenade ability damage in PvP, in %, for an enhanced Grenade stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvP Grenade damage increase (%)',
            description:
                'Percentage increase to Grenade Ability damage in PvP at each enhanced ' +
                'Grenade stat value. It also applies to Grapple melee attacks, on top of the ' +
                'Melee stat bonus.',
        }),

        curve('PVEGrappleMeleeBossDamageIncrease', {
            help: 'Extra Grapple melee damage against bosses, in %, for an enhanced Grenade stat (100–200). It replaces the PvE Grenade damage increase for those hits.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'Grapple melee boss damage increase (%)',
            description:
                'Percentage increase to Grapple melee damage against bosses in PvE at each ' +
                'enhanced Grenade stat value. It replaces PVEGrenadeDamageIncrease for those ' +
                'hits and adds to the Melee stat bonus.',
        }),
    ],
};
