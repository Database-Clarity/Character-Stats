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
            help: 'How effective outside sources of Super energy (Orbs of Power, perks, mods) are in PvE at each stat value (0–100), as a multiplier: 1 is normal. Energy from damage you deal or take uses its square: at 0.9 you get 81%. Stat values above 100 use the value at 100.',
            domain: [0, 100],
            items: { min: 0 },
            label: 'PvE energy gain scalar',
            squaredLabel: 'PvE energy gain from damage',
            description:
                'Effectiveness of external Super energy sources in PvE, including Orbs of Power, ' +
                'perks, and mods. Energy from damage dealt and taken is multiplied by this value ' +
                'twice, so use its square there. See ActiveRegenScalar.',
        }),

        curve('PVPEnergyGainScalar', {
            help: 'How effective outside sources of Super energy (Orbs of Power, perks, mods) are in PvP at each stat value (0–100), as a multiplier: 1 is normal. Energy from damage you deal or take uses its square: at 0.9 you get 81%. Prismatic Supers get another 0.9x, which is an Energy gain multiplier on the Prismatic subclass overrides. Stat values above 100 use the value at 100.',
            domain: [0, 100],
            items: { min: 0 },
            label: 'PvP energy gain scalar',
            squaredLabel: 'PvP energy gain from damage',
            description:
                'Effectiveness of external Super energy sources in PvP, including Orbs of Power, ' +
                'perks, and mods. Energy from damage dealt and taken is multiplied by this value ' +
                'twice, so use its square there. See ActiveRegenScalar. Prismatic Supers get 0.9x ' +
                'of every gain in PvP: multiply this value by the EnergyGainMultiplier of the ' +
                'Prismatic subclass override. ActiveRegenScalar.pvp already includes it.',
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
