import { ENHANCED_STAT_DOMAIN, type StatSpec } from './types';
import { curve } from '../fields/builders';
import { abilitySpec, overrideSpec } from '../entities';
import { cooldownScalarsField, pvpCooldownScalarField } from './cooldown';

export const meleeSpec: StatSpec = {
    name: 'Melee',
    hash: 4244567218,
    abilityKind: 'melee',
    collections: { Abilities: abilitySpec, Overrides: overrideSpec },
    fields: [
        cooldownScalarsField(),

        pvpCooldownScalarField(0.7, 10),

        curve('EnergyGainScalar', {
            help: 'How effective outside sources of Melee energy (such as perks) are at each stat value (0–100), as a multiplier: 1 is normal. Stat values above 100 use the value at 100.',
            domain: [0, 100],
            items: { min: 0 },
            label: 'Energy gain scalar',
            description: 'Values represent how effective external sources of Melee Energy are.',
        }),

        curve('PVEMeleeDamageIncrease', {
            help: 'Extra Melee ability damage in PvE, in %, for an enhanced Melee stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvE Melee damage increase (%)',
            description:
                'Percentage increase to Melee Ability damage in PvE at each enhanced ' +
                'Melee stat value. No ability-specific exceptions are currently known.',
        }),

        curve('PVPMeleeDamageIncrease', {
            help: 'Extra Melee ability damage in PvP, in %, for an enhanced Melee stat (100–200). Stat 100 means no enhancement.',
            domain: ENHANCED_STAT_DOMAIN,
            items: { min: 0 },
            label: 'PvP Melee damage increase (%)',
            description:
                'Percentage increase to Melee Ability damage in PvP at each enhanced ' +
                'Melee stat value. No ability-specific exceptions are currently known.',
        }),
    ],
};
