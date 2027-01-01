import type { FieldSpec } from '../fields/types';
import { curve, numberField } from '../fields/builders';

/** How a stat shortens its abilities' passive cooldowns (Grenade, Melee and Class). */
export function cooldownScalarsField(): FieldSpec {
    return curve('CooldownScalars', {
        help: "Multiplier on every ability's cooldown at each stat value (0–100): 1 keeps the base cooldown, 0.5 halves it. Stat values above 100 use the value at 100. Cooldown = Base cooldown (or a matching Cooldown override) × matching override Cooldown scalars × this value. Regeneration bonuses from overrides are added to the recharge rate (1 / this value) before it is applied. Pick an ability to see the result in the Cooldown context panel.",
        domain: [0, 100],
        items: { exclusiveMin: 0 },
        firstValue: 1,
        label: 'Cooldown scalar',
        reciprocalLabel: 'Recharge rate (1/y)',
        description:
            'Dimensionless cooldown multiplier indexed by min(stat value, 100). Apply it ' +
            'after resolving BaseCooldown, the last matching CooldownOverride, and every ' +
            'matching Scalar for the selected activity. When a matching rule has a ' +
            'FlatRegenBonus or ScaledRegenBonus, divide by (1 / CooldownScalars + ' +
            'FlatRegenBonus + ScaledRegenBonus * EnergyGainScalar) instead, summing every ' +
            'matching bonus. In PvP, also multiply by PVPCooldownScalar. Evaluate active ' +
            'Overrides and their Rules in order. All supplied Match selectors must match the ' +
            'loadout.',
    });
}

/**
 * The recharge penalty that standard Crucible modes put on every ability of a stat. `checkmate`
 * and `mayhem` are the recharge speeds of the modes that replace it.
 */
export function pvpCooldownScalarField(checkmate: number, mayhem: number): FieldSpec {
    return numberField('PVPCooldownScalar', {
        help: 'Multiplier on every passive cooldown of this stat in standard Crucible modes: 1.25 is a recharge at 0.8x speed. Enter ability cooldowns (PvP values too) without it. The extra Prismatic penalty is an override on each Prismatic subclass.',
        exclusiveMin: 0,
        label: 'PvP cooldown scalar',
        description:
            'Multiplier on every passive cooldown of this stat in standard Crucible modes, ' +
            'applied after BaseCooldown and all Overrides. BaseCooldown.pvp does not include ' +
            'it. It does not apply in PvE or Gambit. Some Crucible modes replace it: ' +
            `divide by ${checkmate} in Checkmate and by ${mayhem} in Mayhem. Momentum ` +
            'Control has no passive recharge. The Prismatic overrides still apply in Checkmate ' +
            'and Mayhem.',
    });
}
