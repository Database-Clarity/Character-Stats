# Currently SEVERELY Outdated

Please do not use for ANYTHING until this notice is removed.

# Destiny 2 Character Stats

[![Crowdin](https://badges.crowdin.net/clarity-d2-character-stats/localized.svg)](https://crowdin.com/project/clarity-d2-character-stats)

This repository contains an up-to-date (usually) collection of ability cooldowns as well as other benefits that character stats provide which can be easily parsed by 3rd party applications. This also includes support for Aspects and Exotics changing the base cooldowns of certain abilities among other things.

All the data stored here is intended for use by 3rd party apps willing to implement them in place of Bungie's own outdated and incomplete information on Character Stats. This includes cooldown times as well as every other kind of useful information that is available from community research.

Currently used and trusted by [Destiny Item Manager](https://dim.gg/) and [D2ArmorPicker](https://d2armorpicker.com/).

## Disclaimer

- Cooldown times might be ~1 second off in some instances due to how these numbers are calculated. There's really nothing that can be done about it due to the ungodly workload that would be required to maintain this database by manually checking cooldown times at each tier for each ability. (This does not apply to Base (T3) Cooldowns, inaccuracies with those are not acceptable)
- While cooldowns are displayed with rounding to 2 decimal places for improved `Override` math accuracy, I strongly recommend rounding to a whole number when displayed.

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
- Versioning using the `update.json` file found here: `https://character-stats.d2clarity.com/update.json`

Old `database-clarity.github.io/Character-Stats` URLs keep working via redirect, but the new URLs avoid the extra hop.

For v2 and later, use the major number from `schemaVersion` as the directory
(for example, `2.0.0` uses `versions/2/`). Legacy v1 releases use `X.Y`
`schemaVersion` values and historically inconsistent directory names, so
consumers must retain their exact v1 paths rather than deriving a directory.

## Example: showing a cooldown

Stat keys are decimal-string Manifest hashes. In v2, each stat's abilities are under
`Abilities`, including Supers. Read the ability's activity value, apply matching overrides,
then multiply by the stat's expanded `CooldownScalars` curve for non-Super abilities.

```ts
import type { Class, Grenade, Melee } from './character-stats';

function cooldown(
    stat: Class | Grenade | Melee,
    abilityHash: number,
    activeOverrides: ReadonlySet<number>,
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
    const rules = stat.Overrides
        .filter((entry) => activeOverrides.has(entry.Hash) ||
            entry.AlsoMatches?.some((hash) => activeOverrides.has(hash)))
        .flatMap((entry) => entry.Rules.filter(({ Match }) =>
            (Match.Ability === undefined || Match.Ability === abilityHash) &&
            (Match.Subclass === undefined || Match.Subclass === subclassHash) &&
            (Match.Super === undefined || Match.Super === superHash),
        ));

    let seconds = activityValue(ability.BaseCooldown)!;
    for (const rule of rules) seconds = activityValue(rule.CooldownOverride) ?? seconds;
    for (const rule of rules) seconds *= activityValue(rule.Scalar) ?? 1;
    const index = Math.max(0, Math.min(100, Math.trunc(statValue)));
    return Number((seconds * stat.CooldownScalars[index]!).toFixed(3));
}
```

- An empty `Match` applies to every loadout. All supplied selectors must match. Overrides
  and rules resolve in array order. The last matching replacement wins and matching scalars multiply.
- PvP uses `pvp` when present and falls back to `pve`. A rule with only `pvp` applies only in PvP.
- Super passive cooldown has a stat multiplier of 1. Active regeneration and chunk energy use
  the last matching replacement for the activity. Super duration is
  `BaseDuration * (1 + SuperDurationIncrease[clamp(stat, 100, 200) - 100] / 100)`, rounded to two decimals.
- Movement supports forward, backward, and sideways speed while standing or crouched. For
  armor set sources, count equipped pieces for the set hash before applying the perk.
  See the [movement formulas and source format](docs/DEVELOPMENT.md#movement-data-and-calculations).

## Database Information

Vital information about the database structure and what each property stored in it represents can be found in the `schema.json` file [here](https://github.com/Database-Clarity/Character-Stats/blob/master/schema.json).

In addition to the main database files, the `update.json` contains the following two values:

- `lastUpdate` - integer: Unix epoch time in nanoseconds of the last update made to the database
- `schemaVersion` - string: the current schema version used for this database; full `X.Y.Z` for v2 and later, or legacy `X.Y` for v1

A higher published major/minor signals newly supported schema/API features and
publishes as `X.Y.0` even if the consumer JSON is unchanged. A build is a no-op
only at the same major/minor when both pretty and minified exports are unchanged.

Example usage of the `update.json` file for handling breaking changes:

1. The app developer stores the `schemaVersion` property during implementation to use it for checks
2. When accessing the `update.json` file to check if there is new information available, the app detects that the current `schemaVersion` does not match the version stored in the app's code
    - Here, the app developer can choose to display an alert informing the user that the app might be displaying outdated information.
3. Until the developer updates their implementation to support the new schema, the app can still access the old version's files by using the coded-in `schemaVersion` as in the database URLs

## Credits

I want to thank Hugo for [their amazing spreadsheet](https://docs.google.com/spreadsheets/d/1LgOPdcdEmRvDxFq1ZgJkR9-U6KMsTvYTUSJgkqsLIqs/) which provided the fundamentals of this database and u/Crystic_Knight for their [breakdown of Mobility](https://www.reddit.com/r/DestinyTheGame/comments/ejw37c/breakdown_of_mobility_ultimate_edition/). Last, but most certainly not least, I want to thank RyTako for [his spreadsheet](https://docs.google.com/spreadsheets/d/1lEOY_Z0v5ZZVZJ1SVLJyleMBEG2a7KLq4aLIQA9zk0A/) and ongoing high quality testing to help out the entire science community.

## Contributing / Development

See the [development guide](docs/DEVELOPMENT.md) for setup, data/schema workflows, and publishing, and the [editor guide](docs/EDITOR.md) for using the web editor. The editor is available at <https://character-stats.d2clarity.com/editor/>.
