import { resolveLocale, type LocaleData } from '../core/locale';
import {
    abilitySpec,
    movementClassSpec,
    movementRulesSpec,
    overrideRuleSpec,
    superAbilitySpec,
    superOverrideRuleSpec,
} from '../core/entities';
import type { FieldSpec } from '../core/fields';
import type { Line } from './lines';
import { locale as bundledLocale, stats, type Stat } from './data';

/** What a name on a tooltip means, and where its number is in the data. */
export interface Explanation {
    /** Identifies the explanation, for the owner's own wording of it. */
    key: string;
    title: string;
    text: string;
    /** Paths in the published data file, such as `Grenade.CooldownScalars`. */
    data?: string[];
    /** The `locale/en.json` entries the text comes from. Without them, it is written here. */
    localeIds?: readonly string[];
}

const entityFields: Record<string, readonly FieldSpec[]> = {
    Ability: abilitySpec.fields,
    SuperAbility: superAbilitySpec.fields,
    Rule: [...overrideRuleSpec.fields, ...superOverrideRuleSpec.fields],
    Class: movementClassSpec.fields,
    Rules: movementRulesSpec.fields,
};

const small = new Set(['a', 'and', 'of', 'the', 'per', 'vs.', 'max', 'min', 'while']);
const capitalize = (word: string) =>
    small.has(word) ? word : word[0]!.toUpperCase() + word.slice(1);

/**
 * A field's name on the page: its registry label in title case, without the unit. PvE and PvP
 * have their own columns, so the two words are left out unless the field exists for one only.
 */
export function fieldName(label: string, keepActivity = false): string {
    const name = label
        .replace(/ \([^)]*\)$/, '')
        .replace(keepActivity ? /$^/ : /\b(PvE|PvP) /g, '')
        .split(' ')
        .map(capitalize)
        .join(' ');
    return name[0]!.toUpperCase() + name.slice(1);
}

const labelOf = (fields: readonly FieldSpec[], key: string) => {
    const spec = fields.find((entry) => entry.key === key);
    if (!spec) throw new Error('Unknown field ' + key);
    return spec.label ?? key;
};

export const statFieldName = (stat: Stat, key: string, keepActivity = false) =>
    fieldName(labelOf(stats[stat].spec.fields, key), keepActivity);
export const entityFieldName = (entity: keyof typeof entityFields, key: string) =>
    fieldName(labelOf(entityFields[entity]!, key), true);

/** `LongitudinalMultiplier` in words. Movement effect types have no label of their own. */
export const splitName = (key: string) => key.replace(/([a-z])([A-Z])/g, '$1 $2');

/** Plain explanations, one per data field and per calculated value. Keys are data paths. */
const texts: Record<string, string> = {
    // Health
    'Health.Total':
        'Your combined Health and Shields: the damage you can take before Damage Resistance.',
    'Health.HealthHP': 'The Health portion of your HP bar, unaffected by the Health stat.',
    'Health.BaseShieldHP': 'The Shield portion of your HP bar, unaffected by the Health stat.',
    'Health.PVEBonusShieldHP': 'Additional Shield HP granted above 100 Health in PvE activities.',
    'Health.PVEDamageResistance':
        'Damage Resistance for your Health against PvE Combatants. Does not apply to Shields or hits to the head.',
    'Health.OrbOfPowerHealthRestore':
        'HP restored over 1.5 seconds after picking up an Orb of Power.',
    'Health.FlinchResistance':
        'How much aim movement is reduced when shot while Aiming Down Sights.',
    'Health.HealthRegenDelay':
        'How long it takes for your Health to start regenerating after taking damage.',
    'Health.HealthRegenSpeed': 'How much of your total Health regenerates per second.',
    'Health.ShieldRechargeDelay':
        'How long it takes for your Shields to start recharging after taking damage. Decreases above 100 Health.',
    'Health.ShieldRechargeSpeed':
        'How much of your total Shields recharge per second. Increases above 100 Health.',

    // Cooldowns
    PassiveCooldown:
        'Time to recharge one charge without energy from perks, mods, or Orbs of Power.',
    SuperCooldown:
        'Time to charge your Super passively, without energy from damage, Orbs of Power, perks, or mods. Unaffected by the Super stat.',
    'Ability.BaseCooldown':
        'The cooldown of this ability at 0 in its stat with nothing else equipped.',
    'SuperAbility.BaseCooldown': 'The cooldown of this Super with nothing else equipped.',
    CooldownScalars:
        'Scales the ability cooldown based on your stat (0.5 halves the cooldown). Caps at 100.',
    PVPCooldownScalar:
        'Multiplies ability cooldowns in standard Crucible modes. Gambit is unaffected, and Checkmate and Mayhem use their own values.',
    'Rule.CooldownOverride': "Replaces the ability's base cooldown.",
    'Rule.Scalar': 'Multiplies the cooldown (below 1 is faster, above 1 is slower).',
    'Rule.FlatRegenBonus':
        'Adds to the recharge rate rather than multiplying the cooldown, so it has less effect when your stat already recharges the ability quickly. The displayed value reflects your current stat.',
    'Rule.ScaledRegenBonus':
        "Adds to the recharge rate after being multiplied by the stat's Energy Gain Scalar. The displayed value reflects your current stat.",
    Charges: 'How many charges of this ability you can store.',
    'Ability.Charges': 'The base charges this ability has on its own.',
    'Rule.ExtraCharges': 'Adds to the number of charges you can store.',
    'Ability.ChargeBasedScaling':
        'Some abilities recharge faster while charges are stored. Multiplies the recharge rate, dividing the cooldown by this value.',

    // Energy
    ChunkEnergy:
        'How much Ability Energy you receive from perks and mods that grant a chunk of energy at once. For example, at ×0.5, a perk granting 10% energy grants this ability 5%.',
    'Ability.ChunkEnergyScalar':
        'How much of a chunk energy gain this ability receives before your stat applies. Each ability has its own value (for example, at ×0.5, a perk granting 10% energy grants this ability 5%).',
    'Rule.ChunkEnergyOverride': "Replaces the ability's Chunk Energy Scalar.",
    EnergyGainScalar:
        'Scales Ability Energy gained from perks and mods, ranging from 0.4 at 0 to 0.9 at 100.',
    SuperEnergyGainScalar:
        'Scales Super Energy gained from Orbs of Power, perks, mods, and damage, with separate values in PvE and PvP.',
    SuperEnergyGainSquared:
        'Super Energy from damage uses the square of the Energy Gain Scalar, so it depends on your Super stat more than other sources do.',
    SuperDamageEnergy:
        'How much Super Energy you gain from dealing damage. Most Bosses grant 0.4 times as much in PvE.',
    SuperOrbEnergy:
        'How much Super Energy you gain from Orbs of Power, perks, and mods. At ×1, you receive the full amount.',
    'SuperAbility.ActiveRegenScalar':
        'Each Super has its own scalar. Roaming Supers gain more Super Energy from damage in PvE, while non-roaming Supers have a value of 1.',
    'Rule.ActiveRegenOverride': "Replaces the Super's Active Regeneration Scalar.",
    'Rule.EnergyGainMultiplier':
        'Multiplies Super Energy gained from Orbs of Power, perks, and mods. Does not affect Super Energy from damage.',

    // Enhanced bonuses
    'Melee.MeleeDamageIncrease': 'Increased Melee Ability damage above 100 Melee.',
    'Grenade.GrenadeDamageIncrease': 'Increased Grenade Ability damage above 100 Grenade.',
    'Grenade.PVEGrappleMeleeBossDamageIncrease':
        'Increased Grapple Melee damage against Bosses. Other targets use the Grenade Damage Increase instead.',
    'Class.ClassAbilityDamageIncrease':
        'Increased damage from Class Abilities that deal damage, granted above 100 Class.',
    'Class.OvershieldHP':
        'Overshield HP granted on Class Ability cast, lasting 5 seconds after Dodge or Thruster and 10 seconds after Rift or Barricade. The hit that breaks the Overshield is reduced by up to twice its remaining HP.',
    'Class.OvershieldDamageResistance':
        'Overshield Damage Resistance against PvE Combatants. Does not apply against Players.',
    'Super.SuperDamageIncrease': 'Increased Super Damage above 100 Super.',
    SuperDuration:
        'How long this Super lasts. Well of Radiance and Ward of Dawn last longer above 100 Super.',
    'SuperAbility.BaseDuration': 'How long this Super lasts at 100 Super or below.',
    'Super.SuperDurationIncrease': 'How much longer the Super lasts above 100 Super.',

    // Weapons
    'Weapons.ReloadSpeed': 'How much Reload Animation Duration is decreased.',
    'Weapons.Handling':
        'How much Ready, Stow, and Aim Down Sights Animation Durations are decreased.',
    'Weapons.NonBossDamageIncrease':
        'Increased weapon damage against Minor and Elite PvE Combatants (excludes Minibosses, Champions, and Bosses). Caps at 100.',
    'Weapons.SpecialDamageIncrease':
        'Increased Primary and Special weapon damage against Minibosses, Champions, and Bosses.',
    'Weapons.PowerDamageIncrease':
        'Increased Power weapon damage against Minibosses, Champions, and Bosses.',
    'Weapons.PVPDamageIncrease': 'Increased weapon damage against Players.',
    'Weapons.LargeAmmoBrickChance':
        'Chance for an ammo brick to contain more ammo. Does not apply in PvP or Gambit.',

    // Movement
    Mobility:
        "Hidden stat equal to your class's base value plus all active sources, capped at 100.",
    'Class.BaseMobility': 'The hidden Mobility your class starts with.',
    'Movement.Mobility': 'This source adds to your hidden Mobility.',
};

/** The wording this page ships with. */
export const defaultTerm = (key: string): string | undefined => texts[key];

/** Every explanation written here, for the tests. */
export const explanationKeys = Object.keys(texts);

export function explain(title: string, key: string, ...data: string[]): Explanation {
    const text = texts[key];
    if (text === undefined) throw new Error('No explanation for ' + key);
    return { key, title, text, ...(data.length ? { data } : {}) };
}

/** An explanation made of `locale/en.json` entries, including the owner's unsaved edits. */
export function explainLocale(
    title: string,
    localeIds: readonly string[],
    data: string[],
    localeOverrides?: Readonly<Record<string, string>>,
    source: LocaleData = bundledLocale,
): Explanation {
    const text = localeIds.map((id) =>
        localeOverrides && Object.hasOwn(localeOverrides, id)
            ? localeOverrides[id]
            : resolveLocale(source, id),
    );
    return {
        key: localeIds.join(' '),
        title,
        text: text.filter(Boolean).join('\n\n'),
        localeIds,
        ...(data.length ? { data } : {}),
    };
}

/** The owner's own name or wording for an explanation, from `layout.json`. */
export interface TermOverride {
    title?: string;
    text?: string;
}

export type TermOverrides = Readonly<Record<string, TermOverride>>;

const reworded = (explanation: Explanation, terms: TermOverrides): Explanation => {
    const own = terms[explanation.key];
    return own ? { ...explanation, ...own } : explanation;
};

/** Applies the owner's wording to every name and explanation of a tooltip's lines. */
export function applyTerms(lines: readonly Line[], terms: TermOverrides | undefined): Line[] {
    if (!terms) return [...lines];
    return lines.map((line) => {
        if (line.kind !== 'row') return line;
        const steps = line.steps?.map((step) => {
            const own = step.explain && terms[step.explain.key];
            if (!own || !step.explain) return step;
            const from = step.explain.title;
            const name = (text: string) => (own.title ? text.replace(from, own.title) : text);
            return {
                ...step,
                // A step without a field is named by its source.
                ...(step.field ? { field: name(step.field) } : { source: name(step.source) }),
                explain: reworded(step.explain, terms),
            };
        });
        return {
            ...line,
            ...(line.explain
                ? { explain: { ...reworded(line.explain, terms), title: line.explain.title } }
                : {}),
            ...(steps ? { steps } : {}),
        };
    });
}
