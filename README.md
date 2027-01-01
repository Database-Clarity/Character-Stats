# Destiny 2 Character Stats

[![Crowdin](https://badges.crowdin.net/clarity-d2-character-stats/localized.svg)](https://crowdin.com/project/clarity-d2-character-stats)

This repository contains ability cooldowns and the other benefits that character stats provide, in a format 3rd party apps can parse easily. It also covers Aspects and Exotics that change cooldowns or add charges, plus movement speed and jump height.

All the data stored here is intended for use by 3rd party apps willing to implement it in place of Bungie's own outdated and incomplete information on Character Stats. This includes cooldown times as well as every other kind of useful information that is available from community research.

**v2 covers the Edge of Fate stats:** Weapons, Health, Class, Grenade, Super and Melee. It replaces the v1.9 layout, so apps built for v1.9 need a new integration. The [v2.0.0 changelog](https://github.com/Database-Clarity/Character-Stats/blob/master/CHANGELOGS.md) lists what changed.

- [Reference site](https://character-stats.d2clarity.com/reference/): every stat tooltip for a loadout you can edit, built from this data
- [Known limits](https://github.com/Database-Clarity/Character-Stats#known-limits): what is unconfirmed or missing right now

Earlier versions of this database powered stat tooltips in [Destiny Item Manager](https://dim.gg/) and [D2ArmorPicker](https://d2armorpicker.com/).

## Disclaimer

- Cooldowns are calculated from each ability's base cooldown and a shared stat curve. I don't time every ability at every stat value, so results can be about a second off. Base cooldowns themselves should be exact, so please report any that are wrong.
- I strongly recommend rounding cooldowns to whole seconds when you display them.

## Known limits

When sources disagree, I use the values in the live game files. The [mechanics notes](https://github.com/Database-Clarity/Character-Stats/blob/master/docs/context/MECHANICS_SPEC.md#6-where-other-sources-differ-from-live-game-data) list every value where the Destiny Data Compendium or community sheets say something else.

- **Some values come from the game files, but nobody has measured them in game.** These are the least certain:
  - `ActiveRegenScalar`, the Super energy from damage you deal. It doesn't cover the damage you take, for which roaming Supers get 1.12 times as much as other Supers. Most Bosses give 0.4 times as much when you damage them, and that isn't in the data either.
  - `HoldJumpHeightMin` and `HoldJumpHeightMax`, which are calculated from the game's jump physics.
- **The Class overshield stops more than its HP.** The hit that breaks it is reduced by up to twice the HP that was left, so 10 HP stop up to 20 damage from one hit in PvP. It has no resistance against players, and smaller hits cost it their full damage.
- **PvP cooldowns are for standard Crucible modes.** Checkmate, Mayhem and Momentum Control have their own recharge rates, and Gambit has no penalty. The descriptions of `PVPCooldownScalar` in `schema.json` have the numbers.
- **Movement speeds are for when you aren't aiming.** `Movement.Weapons` lists how much slower each weapon makes you walk while aiming, before perks such as Moving Target. Many of these penalties depend on the weapon's Handling, and so does the slowdown from just holding a Machine Gun or Rocket Launcher. If you don't know the Handling, show the range.
- **Temporary effects are left out on purpose.** Only effects that are always active, or active while you hold a certain weapon, are included. Anything that needs a kill, a hit or a buff isn't.
- **Tooltip text is only available in English for now.** Use the English text when a string is blank or missing in another language.

## Report Issues/Inaccuracies

If you notice any inaccuracies in the dataset, feel free to [file an issue](https://github.com/Database-Clarity/Character-Stats/issues/new/choose) in the Issues tab and fill out the template.
Otherwise, feel free to contact me on Discord `@starglance` (Stardust) as well. You can also find me in the [Clarity Discord server](https://url.d2clarity.com/discord).

## Crediting and Usage Policy

Please check out our website's [Partnerships page](https://www.d2clarity.com/partnerships) for our guidelines.

## Recommended Access Paths

- JSON schema for the database with documentation: <https://github.com/Database-Clarity/Character-Stats/blob/master/schema.json>
- TypeScript declarations (`CharacterStatInfo` and `UpdateInfo`, generated from the schema, with the property documentation as JSDoc): <https://github.com/Database-Clarity/Character-Stats/blob/master/character-stats.d.ts> (also served as `https://character-stats.d2clarity.com/character-stats.d.ts`). Copy it into your project and `import type { CharacterStatInfo } from './character-stats'`.
- Main Database contents (v2 and later):
  - Minified JSON: `https://character-stats.d2clarity.com/versions/[major]/CharacterStatInfo.json`
  - Gzip-compressed copy of the same JSON bytes (smallest download; decompress it yourself): `https://character-stats.d2clarity.com/versions/[major]/CharacterStatInfo.json.gz`
  - v2 no longer publishes an indented copy or a `-NI` file. Legacy v1 directories keep their original `CharacterStatInfo.json` and `CharacterStatInfo-NI.json` files unchanged.
- Tooltip text: `https://character-stats.d2clarity.com/locale/en.json` ([how to fill in the `{{Placeholder}}` tokens](https://github.com/Database-Clarity/Character-Stats/blob/master/docs/DEVELOPMENT.md#dynamic-locale-placeholders))
- Versioning using the `update.json` file found here: `https://character-stats.d2clarity.com/update.json`

Don't use the old `database-clarity.github.io/Character-Stats` URLs. They redirect to the new address, but the redirect has no CORS header, so browsers block it. If your app sets a Content Security Policy, add `https://character-stats.d2clarity.com` to `connect-src`.

For v2 and later, use the major number from `schemaVersion` as the directory
(for example, `2.0.0` uses `versions/2/`). Legacy v1 releases use `X.Y`
`schemaVersion` values and historically inconsistent directory names, so
consumers must retain their exact v1 paths rather than deriving a directory.

## Example: showing a cooldown

Stat keys are decimal-string Manifest hashes. In v2, each stat's abilities are under
`Abilities`, including Supers. This function covers Class, Grenade and Melee:

```ts
import type { Class, Grenade, Melee } from './character-stats';

function cooldown(
    stat: Class | Grenade | Melee,
    abilityHash: number,
    /** Equipped Exotics, Aspects, class item perks, the class and the subclass. */
    equipped: ReadonlySet<number>,
    statValue: number,
    { pvp = false, subclassHash, superHash }: {
        pvp?: boolean;
        subclassHash?: number;
        superHash?: number;
    } = {},
): number {
    const ability = stat.Abilities.find((entry) => entry.Hash === abilityHash);
    if (!ability) throw new Error('Unknown ability');
    const activityValue = (value?: { pve?: number; pvp?: number }) =>
        pvp ? value?.pvp ?? value?.pve : value?.pve;
    const active = stat.Overrides.filter((entry) =>
        [entry.Hash, ...(entry.AlsoMatches ?? [])].some((hash) => equipped.has(hash)),
    );
    const isActive = (hash: number) => active.some((entry) => entry.Hash === hash);
    const rules = active.flatMap((entry) => entry.Rules.filter(({ Match }) =>
        (Match.Ability === undefined || Match.Ability === abilityHash) &&
        (Match.Subclass === undefined || Match.Subclass === subclassHash) &&
        (Match.Super === undefined || Match.Super === superHash) &&
        (Match.Equipped === undefined || isActive(Match.Equipped)) &&
        (Match.NotEquipped === undefined || !isActive(Match.NotEquipped)),
    ));

    const index = Math.max(0, Math.min(100, Math.trunc(statValue)));
    let seconds = activityValue(ability.BaseCooldown)!;
    let rate = 1 / stat.CooldownScalars[index]!;
    for (const rule of rules) {
        seconds = activityValue(rule.CooldownOverride) ?? seconds;
        rate += activityValue(rule.FlatRegenBonus) ?? 0;
        rate += (activityValue(rule.ScaledRegenBonus) ?? 0) * stat.EnergyGainScalar[index]!;
    }
    for (const rule of rules) seconds *= activityValue(rule.Scalar) ?? 1;
    if (pvp) seconds *= stat.PVPCooldownScalar;
    return Number((seconds / rate).toFixed(3));
}
```

- An empty `Match` applies to every loadout. All supplied selectors must match. `Equipped` and
  `NotEquipped` name another override of the same stat. Overrides and rules resolve in array
  order. The last matching replacement wins, matching scalars multiply, and bonuses add up.
- Pass the class and subclass hashes in `equipped` too. The Warlock grenade bonus and part of the
  Crucible penalty on Prismatic are overrides.
- PvP uses `pvp` when present and falls back to `pve`. A rule with only `pvp` applies only in PvP.
- An ability's maximum charges are the length of `ChargeBasedScaling` (1 without it) plus the
  `ExtraCharges` of every matching rule.
- Super passive cooldown is the base after overrides, times `PVPCooldownScalar` in PvP. The Super
  stat doesn't change it. `ActiveRegenScalar` and `ChunkEnergyScalar` use
  the last matching replacement for the activity.
- Super energy from damage you deal is `ActiveRegenScalar * gain * gain`, where `gain` is
  `EnergyGainScalar`, or `PVPEnergyGainScalar` in PvP. Orbs of Power, perks and mods use `gain` once,
  times a matching rule's `EnergyGainMultiplier` (Prismatic Supers in PvP).
- Super duration is
  `BaseDuration * (1 + SuperDurationIncrease[clamp(stat, 100, 200) - 100] / 100)`, rounded to two decimals.
- Movement supports forward, backward, and sideways speed while standing or crouched. For
  armor set sources, count equipped pieces for the set hash before applying the perk.
  See the [movement formulas and source format](https://github.com/Database-Clarity/Character-Stats/blob/master/docs/DEVELOPMENT.md#movement-data-and-calculations).

## Database Information

Vital information about the database structure and what each property stored in it represents can be found in the `schema.json` file [here](https://github.com/Database-Clarity/Character-Stats/blob/master/schema.json).

In addition to the main database files, the `update.json` contains the following two values:

- `lastUpdate` - integer: Unix epoch time in nanoseconds of the last update made to the database
- `schemaVersion` - string: the current schema version used for this database; full `X.Y.Z` for v2 and later, or legacy `X.Y` for v1

A higher published major/minor signals newly supported schema/API features and
publishes as `X.Y.0` even if the consumer JSON is unchanged. The last number goes up
with every data update.

Example usage of the `update.json` file:

1. Store the major version your app supports (`2`) in its code, and the `lastUpdate` of the data you last downloaded.
2. Fetch `update.json`. If its major version matches yours and `lastUpdate` is newer, download the database again.
3. If the major version is higher than yours, the layout has changed. Keep using the files for your version (for example, `versions/2/`), and consider telling users that the data may be outdated until your app supports the new version.

Compare only the major version, not the whole `schemaVersion` string, because that string changes with every data update.

## Credits

I want to thank Hugo for [their amazing spreadsheet](https://docs.google.com/spreadsheets/d/1LgOPdcdEmRvDxFq1ZgJkR9-U6KMsTvYTUSJgkqsLIqs/) which provided the fundamentals of this database and u/Crystic_Knight for their [breakdown of Mobility](https://www.reddit.com/r/DestinyTheGame/comments/ejw37c/breakdown_of_mobility_ultimate_edition/). Last, but most certainly not least, I want to thank RyTako for [his spreadsheet](https://docs.google.com/spreadsheets/d/1lEOY_Z0v5ZZVZJ1SVLJyleMBEG2a7KLq4aLIQA9zk0A/) and ongoing high quality testing to help out the entire science community.

## Contributing / Development

See the [development guide](https://github.com/Database-Clarity/Character-Stats/blob/master/docs/DEVELOPMENT.md) for setup, data/schema workflows, and publishing, and the [editor guide](https://github.com/Database-Clarity/Character-Stats/blob/master/docs/EDITOR.md) for using the web editor. The editor is available at <https://character-stats.d2clarity.com/editor/>.
