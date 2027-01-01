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
import { locale as bundledLocale, stats, type Stat } from './data';

/** What a name on a tooltip means, and where its number is in the data. */
export interface Explanation {
    title: string;
    text: string;
    /** Paths in the published data file, such as `Grenade.CooldownScalars`. */
    data?: string[];
    /** The `locale/en.json` entry the text comes from. Without it, the text is written here. */
    localeId?: string;
}

const entityFields: Record<string, readonly FieldSpec[]> = {
    Ability: abilitySpec.fields,
    SuperAbility: superAbilitySpec.fields,
    Rule: [...overrideRuleSpec.fields, ...superOverrideRuleSpec.fields],
    Class: movementClassSpec.fields,
    Rules: movementRulesSpec.fields,
};

const small = new Set(['a', 'and', 'of', 'the', 'vs.', 'max', 'min']);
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

const chunkExample = 'For example, at ×0.5 a perk that gives 10% energy gives this ability 5%.';

/** Plain explanations, one per data field and per calculated value. Keys are data paths. */
const texts: Record<string, string> = {
    // Health
    'Health.Total': 'Health plus Shields: the damage you can take before damage resistance.',
    'Health.HealthHP': 'The Health part of your HP bar. It is the same at every Health stat value.',
    'Health.BaseShieldHP':
        'The Shield part of your HP bar. It is the same at every Health stat value.',
    'Health.PVEBonusShieldHP': 'Extra Shield HP from a Health stat above 100. Only in PvE.',
    'Health.PVEDamageResistance':
        'Combatants deal this much less damage to your Health. It does not protect your Shields.',
    'Health.OrbOfPowerHealthRestore':
        'HP you get back over 1.5 seconds after you pick up an Orb of Power.',
    'Health.FlinchResistance':
        'How much less your aim moves when you are shot while aiming down sights.',
    'Health.HealthRegenDelay': 'Time without taking damage before your Health starts to come back.',
    'Health.HealthRegenSpeed': 'How much of your total Health comes back each second.',
    'Health.ShieldRechargeDelay':
        'Time without taking damage before your Shields start to recharge. It gets shorter above 100 Health.',
    'Health.ShieldRechargeSpeed':
        'How much of your total Shields recharge each second. It gets faster above 100 Health.',

    // Cooldowns
    PassiveCooldown:
        'Time to recharge one charge with no energy from perks, mods or Orbs of Power. The lines below show how it is worked out.',
    SuperCooldown:
        'Time to fill your Super with no energy from damage, Orbs of Power, perks or mods. The Super stat does not change it.',
    'Ability.BaseCooldown':
        'The cooldown of this ability at 0 in the stat, with nothing else equipped.',
    'SuperAbility.BaseCooldown': 'The cooldown of this Super with nothing else equipped.',
    CooldownScalars:
        'What the stat does to the cooldown. 0.5 is half the cooldown. It stops improving at 100.',
    PVPCooldownScalar:
        'Standard Crucible modes recharge abilities more slowly, so they multiply the cooldown. Gambit does not. Checkmate and Mayhem use their own values.',
    'Rule.CooldownOverride':
        'This item gives the ability a new base cooldown. The crossed-out value above no longer counts.',
    'Rule.Scalar': 'This multiplies the cooldown. Below 1 is faster, above 1 is slower.',
    'Rule.FlatRegenBonus':
        'This adds to the recharge rate and does not multiply the cooldown, so it helps less when the stat already recharges you quickly. The value shown is what it comes to at your stat.',
    'Rule.ScaledRegenBonus':
        'This adds to the recharge rate, after the stat’s Energy Gain Scalar multiplies it. The value shown is what it comes to at your stat.',
    Charges: 'How many charges of this ability you can store.',
    'Ability.Charges': 'The charges this ability has by itself: one per entry in the list.',
    'Rule.ExtraCharges': 'This adds to the charges you can store.',
    'Ability.ChargeBasedScaling':
        'Some abilities recharge faster while you have charges stored. The recharge rate is multiplied, so the cooldown is divided by it.',

    // Energy
    ChunkEnergy:
        'How much you get from perks and mods that give this ability a fixed amount of energy. ' +
        chunkExample,
    'Ability.ChunkEnergyScalar':
        'The share of a fixed energy gain this ability keeps, before the stat. Every ability has its own value: at ×0.5, a perk that gives 10% energy gives this ability 5%.',
    'Rule.ChunkEnergyOverride':
        'This item gives the ability a new Chunk Energy Scalar. The crossed-out value above no longer counts.',
    EnergyGainScalar:
        'What the stat does to energy from perks and mods. It goes from 0.4 at 0 to 0.9 at 100.',
    SuperEnergyGainScalar:
        'What the Super stat does to Super energy from Orbs of Power, perks, mods and damage. PvE and PvP each have their own values.',
    SuperEnergyGainTwice:
        'The game applies the Super stat twice to energy from damage, so this is the Energy Gain Scalar times itself.',
    SuperDamageEnergy:
        'How much Super energy you get from dealing damage. Most Bosses give 0.4 times as much in PvE.',
    SuperOrbEnergy:
        'How much Super energy you get from Orbs of Power, perks and mods. At ×1 you get the full amount.',
    'SuperAbility.ActiveRegenScalar':
        'Every Super has its own value here. Roaming Supers get more energy from damage in PvE. 1 is a Super that does not roam.',
    'Rule.ActiveRegenOverride':
        'This gives the Super a new Active Regeneration Scalar. The crossed-out value above no longer counts.',
    'Rule.EnergyGainMultiplier':
        'This multiplies Super energy from Orbs of Power, perks and mods. Energy from damage is not affected.',

    // Enhanced bonuses
    'Melee.MeleeDamageIncrease': 'Extra damage from your Melee Ability above 100 Melee.',
    'Grenade.GrenadeDamageIncrease': 'Extra damage from your Grenade Ability above 100 Grenade.',
    'Grenade.PVEGrappleMeleeBossDamageIncrease':
        'Extra damage from Grapple melee hits on bosses. Other targets get the Grenade Damage Increase instead.',
    'Class.ClassAbilityDamageIncrease':
        'Extra damage from Class Abilities that deal damage, above 100 Class.',
    'Class.OvershieldHP':
        'Casting your Class Ability gives you this much Overshield. The hit that breaks it is reduced by up to twice the HP it had left.',
    'Class.OvershieldDamageResistance': 'How much less damage the Overshield takes.',
    'Super.SuperDamageIncrease': 'Extra damage from your Super above 100 Super.',
    SuperDuration:
        'How long this Super lasts. Well of Radiance and Ward of Dawn last longer above 100 Super.',
    'SuperAbility.BaseDuration': 'How long this Super lasts at 100 Super or below.',
    'Super.SuperDurationIncrease': 'How much longer the Super lasts above 100 Super.',

    // Weapons
    'Weapons.ReloadSpeed': 'Reload animations are this much shorter.',
    'Weapons.Handling': 'Ready, stow and aim animations are this much shorter.',
    'Weapons.NonBossDamageIncrease':
        'Extra weapon damage against Minor and Elite combatants. Minibosses, Champions and Bosses do not count.',
    'Weapons.SpecialDamageIncrease':
        'Extra damage from Primary and Special weapons against Minibosses, Champions and Bosses.',
    'Weapons.PowerDamageIncrease':
        'Extra damage from Power weapons against Minibosses, Champions and Bosses.',
    'Weapons.PVPDamageIncrease': 'Extra weapon damage against other Players.',
    'Weapons.LargeAmmoBrickChance':
        'Chance that an ammo brick holds more ammo. It does nothing in PvP and Gambit.',

    // Movement
    Mobility:
        'Your class’s base value plus every active source, up to 100. The game does not show this stat.',
    'Class.BaseMobility': 'The hidden Mobility your class starts with.',
    'Movement.Mobility': 'This source adds to your hidden Mobility.',
};

/** Every explanation written here, for the tests. */
export const explanationKeys = Object.keys(texts);

export function explain(title: string, key: string, ...data: string[]): Explanation {
    const text = texts[key];
    if (text === undefined) throw new Error('No explanation for ' + key);
    return { title, text, ...(data.length ? { data } : {}) };
}

/** An explanation whose text is a `locale/en.json` entry, including the owner's unsaved edits. */
export function explainLocale(
    title: string,
    localeId: string,
    data: string[],
    localeOverrides?: Readonly<Record<string, string>>,
    source: LocaleData = bundledLocale,
): Explanation {
    const text =
        localeOverrides && Object.hasOwn(localeOverrides, localeId)
            ? localeOverrides[localeId]
            : resolveLocale(source, localeId);
    return { title, text: text ?? '', localeId, ...(data.length ? { data } : {}) };
}
