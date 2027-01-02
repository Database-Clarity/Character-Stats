# Development

## Architecture

```text
sources/ + locale/en.json -> src/core -> CLI -> versions/<major>/
                                     -> web editor / partner reference
```

- [`sources/`](../sources/) contains stat and movement input JSON. [`locale/en.json`](../locale/en.json) is the editable English source; translated locale files are Crowdin-managed.
- [`src/core/`](../src/core/) is shared, browser-safe TypeScript. Field/entity/stat registries drive validation, export, schema generation, and editor forms.
- [`src/cli/`](../src/cli/) contains validation, data-build, and schema-generation entry points. The React editor is in [`src/editor/`](../src/editor/), and the standalone partner reference is in [`src/reference/`](../src/reference/).
- [`config/`](../config/) contains the Vite, Vitest, and core-only TypeScript configurations. Prettier settings are in `package.json`; the root `tsconfig.json` remains for workspace/editor discovery.
- [`versions/`](../versions/) contains published exports. [`update.json`](../update.json) identifies the current schema version.

The current stat registry contains Health, Melee, Grenade, Super, Class, and Weapons. Historical 1.x exports remain unchanged.

## Setup and scripts

Use Node.js 24 and npm 11. Install dependencies with `npm install`.

| Command                                                       | Purpose                                                                                                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run dev`                                                 | Start the Vite editor development server. Choose **Use local dev data** to edit an in-memory copy of repository data without signing in. Save and Publish are unavailable in this mode.                |
| `npm run dev:reference`                                       | Start the partner reference at `http://localhost:5174/reference/`.                                                                                                                                     |
| `npm run build`                                               | Build the editor into `dist/` for `/editor/` and the partner reference into `dist/reference/` for `/reference/`.                                                                                       |
| `npm test`                                                    | Run the Vitest suite.                                                                                                                                                                                  |
| `npm run typecheck`                                           | Type-check the app and the DOM/Node-independent core.                                                                                                                                                  |
| `npm run format`                                              | Format core, CLI, editor, partner reference, tests, config files, and `package.json` with Prettier.                                                                                                    |
| `npm run format:check`                                        | Check those files for Prettier formatting without writing changes.                                                                                                                                     |
| `npm run validate`                                            | Validate sources, English placeholders, and exported JSON against `schema.json`.                                                                                                                       |
| `npm run schema`                                              | Generate `schema.json` and `character-stats.d.ts` from the core registry.                                                                                                                              |
| `npm run format:data [-- --check]`                            | Rewrite `sources/**/*.json` and `locale/en.json` exactly as the editor saves them (canonical key order, 4-space JSON, trailing LF), or list drift with `--check` (CI). Run it after hand-editing data. |
| `npm run build:preview`                                       | Build both sites into `dist-preview/` for a pull request's preview.                                                                                                                                    |
| `npm run crowdin:context [-- --dry-run]`                      | Write the translator notes to Crowdin, or print them with `--dry-run`. Runs in CI after each English text upload.                                                                                      |
| `npm run build:data [--release-notes "text"] [--out-dir dir]` | Validate and build data, automatically choosing the next published version.                                                                                                                            |

Pull request previews run on Cloudflare (`wrangler.jsonc`, Worker `character-stats-preview`) at
`https://<branch>.stats-preview.d2clarity.com`. Workers Builds runs `npm run build:preview` and then
`npx wrangler preview` for every branch except `master`, and posts the link on the pull request.
Run the same two commands to deploy one by hand. In a preview, Edit mode and the editor work on
the branch's own data without signing in, and nothing is ever saved to the repository. The live
site stays on GitHub Pages.

Translator notes are generated from the registries and the source data
(`src/cli/translator-notes.ts`): where a string appears in apps, a worked example with real
numbers, what each placeholder means, and which game terms have an official translation.
Crowdin shows them as the string's context. Text a manager writes in Crowdin above the
generated part is kept. The command needs `CROWDIN_PROJECT_ID` and `CROWDIN_PERSONAL_TOKEN`.

With npm, pass optional script arguments after `--`, for example
`npm run build:data -- --release-notes "Adjusted grenade data" --out-dir build-output`.

The partner reference reads the checked-in source data and English locale at build time. It
shows one tooltip per character stat (the six armor stats and hidden Mobility) for a loadout
you can edit in place: what a partner app would attach to each stat.

- `src/reference/tooltip.ts` builds each tooltip as a list of lines and has no React or DOM
  dependency. `lines.ts` has the line types and number formats, and `mobility.ts` the Mobility
  lines. One model covers PvE and PvP: a loadout has no activity setting and the page has no
  activity switch. `buildTooltip(loadout, stat)` also returns `summary`, the stat's
  `locale/en.json` text with every placeholder filled in by the core `renderTooltip` (the base
  text through 100, the enhanced text above it, the charge text for abilities whose stored
  charges recharge at different rates, the duration text for an enhanced timed Super, and for
  Mobility the overview and the class).
- The model's conventions, which partner apps are meant to copy:
    - A card reads from top to bottom: the stat and the equipped ability, the Clarity credit,
      the filled-in text, then the values. The text is always shown. It is one
      column of at most 420px everywhere, as in an app on a phone, so it has to be short: one
      PvE and PvP heading for the whole tooltip and no section titles, except in Mobility.
    - Every row has a PvE and a PvP column. A dash means the row does not apply in that activity
      (Bonus Shield in PvP). PvP targets are called Players.
    - A calculated value is a bold row with its breakdown under it: the base value, then
      everything that changes it, in the order the core applies it. Each step is one
      line with one name: the data field for the equipped ability (`Base Cooldown`), otherwise
      who contributes (`150 Grenade`, `Starfire Protocol`). Its note has both. An override's step is highlighted, and a value it replaces is
      crossed out. A step that changes nothing has no line. The tests work every breakdown out
      and compare it with the core calculators, so a new rule field needs a step here.
    - Movement speeds have the icons of the items that change them, and their breakdown is in the
      note behind the name. `Active Movement Sources` lists each source's effects by their data
      name. A source that needs a second item is a combo of two
      (`Peacekeepers + MIDA Mini-Tool`, `MIDA Macro-Tool + MIDA Multi-Tool`).
    - Names are the registry labels in title case without their units (`terms.ts`), so renaming a
      label in `src/core` renames it here. Every name opens a note on hover, focus, or tap with a
      plain explanation and the field's path in the data. Movement rules and sources use their
      `locale/en.json` text and stats their `Overview`. The other explanations are in `terms.ts`:
      they are written for this page and are not translated.
    - Ability cooldowns are in seconds, so a breakdown can be checked by hand. Supers and their
      base cooldowns are in minutes and seconds.
    - The enhanced rows appear only when the stat is above 100, or when
      **Compare ±10** is on and ten points more reach 101 (`showsEnhanced`). Gold means an enhanced value in effect now.
    - **Compare ±10** is off by default. It puts the values at ten points less, now, and ten
      points more side by side. Each row keeps one precision for its whole field, so values do
      not change width while a stat is scrubbed.
    - Hovering an override, ability, or piece of gear shows what it changes for this loadout,
      before and after (`changes.ts`). On touch screens an info button opens the same note.
- **Edit** (`EditPanel.tsx`) changes the locale text and the page's own wording: names,
  explanations, number formats, added headings, values and notes, and the order of the lines.
  A selected line opens its settings. Changes are saved to `locale/en.json` and
  `src/reference/layout.json`. `SortableList.tsx` reorders by mouse, touch, or arrow keys; a
  heading moves alone, without the lines under it.
- No text on the page is smaller than 12px, and secondary text keeps a contrast of at least 6:1
  (`--dim` in `styles.css`).
- Lines are as tall as their text. Nothing reserves room for a taller tooltip, a label that
  does not fit wraps, and the page deals the cards into columns (`App.tsx` picks the count
  with the same breakpoints as `styles.css`) so a short card leaves no gap under it.
- `src/reference/icons.ts` maps Manifest hashes to icon files on Bungie's CDN for every
  ability, override, movement source, and example weapon the page can show. A class override
  shows the class glyph, and a set bonus shows its `PerkHash` icon. Add an entry when the data
  gains an entity: the tests fail for an equippable ability or override without one.
- `src/reference/loadout.ts` holds the curated class and subclass selector lists. Keep them in
  sync when ability eligibility changes. It also holds six example weapons with the Manifest
  fields a partner app reads (`itemCategoryHashes`, ammo type) and the movement source each
  one carries. A loadout equips one weapon per slot and readies one of them.
  `resolveMovement` decides which sources are active from that alone, with the core helpers
  `movementSourceAppliesToHeldWeapon` and `movementSourceHasEffect`: a stowed weapon's perk
  does nothing, Exotic armor checks the readied weapon's type or ammo, and a `BoostRequiresAll`
  perk is boosted when its partners are equipped. A source that is equipped but not active
  (MIDA Macro-Tool without MIDA Multi-Tool) is never a modifier line; the deck says what it
  needs instead.
- On phones the stat strip docks at the bottom of the screen and opens the pinned tooltip in a
  sheet above it, as tall as the tooltip up to a share of the screen. On wider screens
  hovering a stat opens a popover below it. Clicking keeps the tooltip open: from 1358px on it
  docks beside the loadout and updates while the loadout changes. Every stat that has not been
  opened yet has a pulsing dot. **All seven tooltips** below the legend is collapsed by default.
- The collapsed integration note at the bottom of the page describes the published JSON layout
  and its expanded curve arrays.
  There is no manual schema-version argument. The version baseline is
  `defaultConfig.schemaVersion` in [`src/core/config.ts`](../src/core/config.ts)
  (currently `2.0.0`); its patch component must remain `0`. Maintainers bump the
  major component for breaking schema or export changes, and the minor component
  for backward-compatible additions. The builder compares consumer output with
  the previous published JSON: changed output under the same major/minor gets the
  next patch version automatically. A higher configured major/minor always publishes
  `X.Y.0`, even when the JSON is identical, to alert consumers to newly supported
  schema/API features; a lower one is rejected.

Each v2+ release writes two files to `versions/<major>/`: `CharacterStatInfo.json`, the
minified export (`JSON.stringify` output with no indentation), and
`CharacterStatInfo.json.gz`, a level-9 gzip copy of exactly those bytes. v2 has no indented
copy and no `-NI` file. Legacy v1 exports are read only as the changelog baseline and are
never rewritten.

The build is a no-op only when the configured and published major/minor match,
the published `CharacterStatInfo.json` equals the new minified export byte for byte, and
`CharacterStatInfo.json.gz` exists and decompresses to the same text. In that
case, it leaves all outputs, `update.json`'s timestamp, and `CHANGELOGS.md`
untouched, even when release notes were supplied; notes alone do not create a
release on an unchanged baseline. On a published build, `--release-notes` adds
freeform text alongside the generated data-change summary in `CHANGELOGS.md`,
dated in UTC. A missing or stale gzip copy (or an indented JSON export) is regenerated as
a new patch release; an unreadable gzip file or malformed JSON export stops the build
before anything is written. With `--out-dir`, the builder compares against that directory's
`update.json` when present; if it has no isolated metadata, it reads the prior
published baseline from the repository root. It writes generated files only to
the requested output directory. If a fresh output directory matches the root
release, the builder copies that release at its existing version and timestamp.
The builder stages all replacements and backups before promotion and installs
`update.json` last. Changelog entries report relative override order changes
even when the same release edits their rows.

## Adding a field to a stat

Stat definitions live in one file per stat under [`src/core/stats/`](../src/core/stats/), for example [`melee.ts`](../src/core/stats/melee.ts). Add a field builder call to that stat's `fields` list. Builder calls return `FieldSpec`s; descriptions belong inline in the options for that field.

```ts
import { curve, integerField, numberField } from '../fields/builders';

fields: [
    curve('NewCurve', {
        domain: [0, 100],
        items: { min: 0 },
        description: 'Describe the value represented at each stat point.',
    }),
    numberField('NewScalar', {
        min: 0,
        description: 'Describe this non-integer value.',
    }),
    integerField('NewCount', {
        min: 0,
        description: 'Describe this whole-number value.',
    }),
];
```

Use the actual helper for the data kind: `curve`, `numberField`, `integerField`, `numberArrayField`, `integerArrayField`, `enumField`, `objectField`, `objectArrayField`, or `localeField`. `curve` sets a default nonnegative item constraint; specify `domain` and any field-specific constraints. `hashField`, `nameField`, and `notesField` are the shared entity helpers. Most fields are required by default; set `required: false` for optional fields. Add matching values under `Fields` in the affected [`sources/stats/`](../sources/stats/) file(s). For a curve, source JSON may use raw `Values` or validated piecewise `Segments` (see below).
Use `label` for a concise, unit-specific editor name such as `Damage increase (%)` or `Cooldown scalar`; keep the stable `key` unchanged for source and consumer compatibility. Every form field needs a `label` (`tests/field-labels.test.ts` enforces this); the editor shows it with the key in dimmed monospace text on the meta line under it. `hashField`, `nameField` and `notesField` supply default labels. Every form field also needs `help`: editor-only guidance for data authors (what the value means in game, what to enter, how it relates to nearby fields), shown in the field's info popover. Keep `description` as the consumer-facing text, because it becomes `schema.json` documentation; `help` never reaches the schema.

## Dynamic locale placeholders

Dynamic locale strings can substitute a stat property with `{{Field}}`. Unit tokens such as
`{{Percent}}` are literal suffixes, so `{{DamageIncrease}}{{Percent}}` keeps the property's
stored percentage value unchanged. For a scalar that should be displayed as a percentage, use
the explicit formatter `{{EnergyGainScalar|ScalarPercent}}`; it multiplies that value by 100 and
adds `%` without changing the exported source value. Consumers that render dynamic locale strings
must support this formatter. It accepts numeric or curve fields. Validation rejects incomplete
delimiters, incompatible formatters, and unknown fields.

`{{EnergyGainScalar|SquaredPercent}}` squares the scalar before that and rounds the result to two
decimals: `0.9` becomes `81%`. The Super tooltips use it for energy from damage, which scales with
the square of the stat's curve. Consumers must support it too. A field that offers it in the
text editors names the squared value in `squaredLabel`.

`{{ChargeBasedScaling|ChargeList}}` and `{{ChargeCount|ChargeList}}` mark the per-charge list
format from the [CBSD example](CBSD_example.md): the ability's `ChargeBasedScaling` scalars
become their increase over the rate at zero stored charges, joined by `|` (`[1, 1.415, 2.25]` →
`0%|41.5%|125%`), and the charge counts become `0|1|2`. Core `formatChargeList` produces both
strings. `ChargeList` is valid only on these two contextual tokens; the bare tokens remain valid
and mean the same thing.

Stat-level activity curves and scalars referenced by distinct locale IDs keep their
existing names. For example, `{{PVEGrenadeDamageIncrease}}` and `{{PVPGrenadeDamageIncrease}}`
resolve separate stat fields, preserving Crowdin placeholders. The same applies to
`EnergyGainScalar` and `PVPEnergyGainScalar` on Super. Activity variants on ability and movement
entities and on individual rules use the `{ pve, pvp? }` leaf shape built by
`activityNumberField`. PvP falls back to PvE: the builder marks the `pvp` leaf with
`fallbackTo: 'pve'`, the meaning-based metadata the editor reads for its `= 42` placeholder and
for stepping an empty PvP from the inherited value (never branch on the `pvp` key). A PvP-only
rule uses `{ pvp }`, with no effect in PvE.
Zero is a value wherever the field permits it. Keep raw HP and damage resistance as distinct
properties.

Weapon ReloadSpeed and Handling curves are percentages by which their animation
durations decrease, not duration multipliers. Convert a measured duration
multiplier with `(1 - multiplier) * 100` (for example, `0.9` becomes `10%`
shorter). Both scale linearly from `0%` to `10%` across `0–100` Weapons
(corroborated across live game data, Compendium, and community testing).

## Enum and nested-object fields

Enums store strings. Give each allowed value a description; validation and generated schema use the same list:

```ts
import { enumField, objectField, objectArrayField } from '../fields/builders';

enumField(
    'Activation',
    [
        { value: 'Always', description: 'Active while equipped.' },
        { value: 'Conditional', description: 'Active only while the condition is satisfied.' },
    ],
    { description: 'When this source applies.' },
);

objectField('Rules', rulesSpec, { description: 'Shared rules.' });
objectArrayField('Effects', effectSpec, {
    minItems: 1,
    description: 'Effects supplied by this source.',
});
```

Both nested helpers take an `EntitySpec`. Fields validate recursively, nested curves expand on export, and nested `Notes` stay editor-only. The editor renders every `objectArray` as a compact row table whose layout comes from the entity spec alone (`rowLayout` in `src/editor/components/rowLayout.ts`): `object` fields whose sub-fields are all `hash` fields with an `itemRef`, plus `enum` and `hash` leaves, form the selector line; `activityValue` fields become matrix columns with one row per activity leaf (primary first, then the `fallbackTo` leaves); numeric arrays get their own line, with a `lengthOf` array directly under its source. No collection or field name is consulted, so a new object array needs no editor wiring. A selector's `itemRef` also decides its choices: `ability` offers the stat's registered abilities, `super` the registered Supers, `override` the stat's other overrides and `subclass` the fixed playable list, matching what validation accepts. Arrays support `minItems`, `maxItems`, and `lengthOf`; an entity's `uniqueKey` controls duplicate checks (Movement effects use `Type`). Nested specs drive both the generated contracts and the editor controls. Use `onlyWhen` for fields required only under a particular enum selection and `aliasesKey` for collections with alternate hashes in the primary identity namespace.

`fallbackTo` is a semantic `FieldSpec` key: "when omitted, consumers use this sibling instead". Like the other editor-facing keys it is not read by `schemaGen`, so adding it leaves `schema.json` and `character-stats.d.ts` unchanged. Two more keys only change how the editor shows a field:

- `rare: true` keeps a seldom used field out of a row table until it has a value or the author turns on **More fields**.
- `unsetLabel` replaces the usual _Any &lt;label&gt;_ text of an empty optional selector, for selectors where "any" would be wrong. The editor also shows the selector's label in front of it, for example _Without_ · _No exclusion_.

Set `published: false` on a field whose source data must be retained and validated but is not ready for consumers. The editor marks it **Unpublished**; export and schema omit it recursively. This is distinct from `exported: false`, which is for permanent author-only metadata such as `Notes`. Change `published` to `true` (or remove it) when measurements are ready, then regenerate the schema.

## Ability cooldown calculations

Class, Grenade, Melee, and Super all expose `Abilities`. Super entries use the
`superAbility` role and carry `ActiveRegenScalar`, optional `BaseDuration`, and its optional
`EnhancedDurationTooltip`.

The loadout calculators accept `{ activeOverrides, activity, subclassHash, superHash }`.
The override collection is filtered in source order using each row's `Hash` and
`AlsoMatches`. Passing several identities applies the row once. Exotic armor and
weapons use the current Exotic item hash as `Hash` and the Exotic item name as `Name`;
`AlsoMatches` lists older item versions and the intrinsic plug, so apps that match
equipped items and apps that match socketed plugs both find the row. Each ordered rule
matches all supplied positive Manifest selectors in `Match`:

- `Ability`, `Subclass` and `Super` name what the loadout uses. A missing loadout hash cannot
  satisfy a selector. For Super abilities, the ability's hash is the default equipped Super.
- `Equipped` and `NotEquipped` name another override of the same stat, by its primary `Hash`.
  They are for pairs whose combined result is not the product of their separate effects, such as
  Arbor Warden with Bastion. The other override counts through any of its `AlsoMatches` too.

`Match: {}` applies to all. Validation checks ability, Super and override selectors against
their collections and subclass selectors against the playable Manifest hashes in
`src/core/subclasses.ts`.

### Passive cooldown

```text
base     = the last matching CooldownOverride, else BaseCooldown   (activity values)
rate     = 1 / CooldownScalars[stat]
           + sum of FlatRegenBonus
           + sum of ScaledRegenBonus * EnergyGainScalar[stat]
cooldown = base * (product of Scalar) * (PvP ? PVPCooldownScalar : 1) / rate
```

`stat` is truncated and clamped to 0–100, and the result is rounded to three decimals. Super
has no cooldown or bonus terms, so its rate is 1. `PVPCooldownScalar` is the slower passive
recharge of standard Crucible modes (`1.25` for Grenade, Melee and Class, `1.3333` for Super).
It is a stat field because it applies to every ability. The Prismatic part of the penalty is a
`Scalar.pvp` on the three Prismatic subclass overrides, so callers pass the subclass hash in
`activeOverrides`. Modes with their own recharge rules (Checkmate, Mayhem, Momentum Control) and
Gambit are listed in the field's description, not modeled.

`calculateCooldown` also returns `effectiveBase`, the base after `CooldownOverride` and `Scalar`
but before the rate and `PVPCooldownScalar`.

### Charges

`ExtraCharges` adds to the maximum number of charges, which is the length of
`ChargeBasedScaling`, or 1 without it. Charges from several overrides add up. `chargeScaling`
returns the recharge rate per stored charge with the extra charges included; they repeat the
last known rate.

### Energy gains

Chunk energy and `ActiveRegenScalar` use the last replacement for the activity.
`ActiveRegenScalar` is the Super energy from damage dealt, relative to a Super without the
roaming bonus. The game applies the Super stat twice to hits:

```text
chunk energy              = ChunkEnergyScalar * gain
Orbs, perks, mods (Super) = EnergyGainMultiplier * gain
energy from damage dealt  = ActiveRegenScalar * gain * gain
gain                      = EnergyGainScalar[stat]   (Super in PvP: PVPEnergyGainScalar[stat])
```

`EnergyGainMultiplier` is a rule value, `1` when no active rule has one, and all matching values
multiply. Prismatic Supers have `0.9` in PvP. Energy from damage never uses it, because
`ActiveRegenScalar` already includes the same change. `loadoutSuperEnergyGain` calculates it.

Damage taken uses `gain` twice as well, but its roaming bonus (`1.12` in both activities) is not in
the data. Neither is the `0.4` that most Bosses give in PvE when damaged, which depends on the target. `effectiveCooldown` and `effectiveActiveRegen` can preview explicit override
rows and accept the same selector context as a final argument.

## Movement data and calculations

`sources/movement.json` contains one `Rules` object, `Classes`, `Sources`, and `Weapons`. Hidden Mobility is measured in stat points (`0–100`, rescaled so legacy `30` is `0`). Walk speed is linear (`5.6 + 0.02 * x`) from `5.6 m/s` at `0` Mobility to `7.6 m/s` at `100` Mobility; class bases differ by activity only when `BaseMobility.pvp` is present (Titan/Warlock `0`, Hunter `70` PvE / `40` PvP). Initial ground jump apex heights are published as three curves over `0–100` Mobility: `TapJumpHeight` (`1.385–2.323 m`, independent of frame rate), and the full-hold range `HoldJumpHeightMin` (`1.899–3.018 m`, 30 FPS lower bound) to `HoldJumpHeightMax` (`2.066–3.230 m`, uncapped/high FPS upper bound), where the exact in-game apex within the hold range depends on frame rate. Source `Effects` are generic object arrays with an enum `Type` and cumulative `Values`: index 0 is one stack, index 1 is two stacks, and so on. `BoostedValues` replaces that effect's values when every `BoostRequiresAll` item is equipped. Both arrays must have equal lengths. Unknown Mobility/additive values use 0 and unknown multipliers use 1, with `Notes: "Value unknown — needs testing"`.
`GroundedMultiplier` affects all grounded movement, including sprint, without changing jump height. `JumpHeightMultiplier` scales initial ground jump apex height (derived from jump velocity modifiers; class jump abilities are unaffected). `SprintBoost` represents the non-stacking sprint speed floor (such as `8.5 m/s` from movement Exotics), applied as `max(BaseSprintSpeed, SprintBoost)` before sprint/forward multipliers. `StrafeAdditive` and `CrouchAdditive` add flat m/s to their respective lanes before multipliers and caps.

`RefType` selects `DestinyInventoryItemDefinition` (`item`), `DestinyItemCategoryDefinition` (`itemCategory`), or
`DestinyEquipableItemSetDefinition` (`equipableItemSet`). For a set, `Hash` identifies the set,
`PerkHash` identifies the granted `DestinySandboxPerkDefinition`, and `RequiredPieces` gives
the minimum number of equipped pieces. Count equipped pieces with the matching Manifest
`equipableItemSetHash` and pass that count as `equippedPieces` on the active source.
Missing counts default to zero. Set piece counts and effect stacks are independent. `Activation` is restricted to passive sources (`Always` while equipped or `WhileHeld` while the weapon is readied); conditional combat procs are out of scope for this database. Sources have a fixed size, bonuses and penalties alike, and the speeds are for a character who is not aiming. What the readied weapon does by type, such as the slowdown from Machine Guns, is in [`Weapons`](#what-the-readied-weapon-does). A source hash of 0 is allowed with a warning through `hashField(..., { warnIfZero: true })`; use it only for unverified references. MIDA Multi-Tool (`1.1102`, +20 Mobility), boosted MIDA Synergy (`1.1102`), and core passive Exotic/fragment/frame movement effects use values verified from live game data.

`movementSpeed({ classHash, activity, sources, direction, posture, sprint? }, movement)` takes the movement rules as a validated `MovementSource`: the repository's `sources/movement.json` or an edited copy for previews (core does not import repository data). `activity` is `PVE` or `PVP`. Direction (`Forward`, `Backward`, or `Sideways`) and posture (`Standing` or `Crouched`) are independent. `sprint: true` requires `Forward` and `Standing`. It returns `{ mobility, speed, cappedBy? }` with unrounded m/s, and `cappedBy` names the limiting rule. `movementJumpHeight({ classHash, activity, sources }, movement)` resolves the same Mobility and active sources and returns `{ mobility, tap, holdMin, holdMax }` in meters. Both take an optional `weapon` for what [`Weapons`](#what-the-readied-weapon-does) records about it.

Callers resolve equipped items and held weapons before passing active movement bonuses.
A `WhileHeld` source may name the readied weapon it needs: `HeldWeaponCategories` lists
`DestinyItemCategoryDefinition` hashes (any one matches; `itemRef: 'itemCategory'` gives it a
category picker) and `HeldAmmoType` the weapon's `DestinyAmmunitionType` (`Primary` 1,
`Special` 2, `Heavy` 3), because the Manifest has no item category for Primary weapons. When
both are set, both must match. Both fields are valid only on `WhileHeld` sources and optional
there (`onlyWhen` with `optional: true`); a weapon's own perks and frames leave them unset.
`movementSourceAppliesToHeldWeapon(entry, { itemCategoryHashes, ammoType })` applies these
rules, and `movementSourceHasEffect(entry, { stacks, boosted })` tells whether a source changes
anything at that stack count and boost state (unpaired MIDA Synergy (Macro-Tool) does not).

`AlsoMatches` lists additional inventory-item or plug hashes that activate the same source, such as older Exotic item versions and the Exotic intrinsic plug. `Hash` remains its primary identity. The calculator accepts either the primary hash or an alias and rejects activating the same source through multiple hashes. Validation rejects repeated or ambiguous primary hashes and aliases. `AlsoMatches` and `BoostRequiresAll` use `itemRef: 'item'` for item-picker controls. Lightweight aliases cover all verified Lightweight Frame plugs, movement-granting grenade-launcher Micro-Missile frames, and Exotic Intrinsics granting the Lightweight movement bonus, excluding Ergo Sum's sword-frame plug and non-movement frames with the same name.

Apply at most one of Lightweight Frame, SMG MIDA Synergy, or Macro-Tool MIDA Synergy to the same held weapon. Macro-Tool grants 20 Mobility and a `1.1102` longitudinal multiplier when held with MIDA Multi-Tool equipped, matching MIDA Multi-Tool and boosted MIDA Synergy SMGs. `boosted: true` asserts that all required equipment is present. Apply the prerequisite item's own effects separately. `stacks` defaults to 1 and saturates at the last recorded value. Duplicate source hashes, unknown hashes, invalid stack counts, and incompatible sprint direction/posture are rejected.

For walking, sum and clamp Mobility first. Evaluate `WalkSpeed`, apply the base strafe
multiplier to backward and sideways movement and the base crouch multiplier when crouched,
then add the applicable lane bonuses and floor the result at zero. Apply speed effects that
match the direction and optional `Posture`. `LongitudinalMultiplier` applies to forward and
backward movement, `SidewaysMultiplier` applies to sideways movement, and
`StrafeMultiplier` effects apply to both backward and sideways. A specified posture limits
a speed effect to that posture (the slower sideways and backward walk of Sleeper Simulant and One Thousand Voices is `Standing` only).
Sprint begins at `max(BaseSprintSpeed, SprintBoost)` and receives sprint, forward,
longitudinal, and grounded multipliers. Apply the lowest applicable speed cap at the end.
The forward cap applies to every lane, the strafe cap also applies backward and sideways,
and the crouch cap also applies in all crouched lanes.

### What the readied weapon does

`Weapons` lists what a weapon does to walking and jumping by its type, its frame, or itself.

- Use one entry per readied weapon. An `item` entry (the weapon or one of its plugs, through `Hash`
  or `AlsoMatches`) replaces the `itemCategory` entry, so it lists every effect of that weapon.
  When an `item` entry has `HeldWeaponCategories`, the weapon must also belong to one of them: the
  High-Impact Frame plug is shared by several types, but only Combat Bows differ with it.
- Each effect has one `Type`, and `Values` with one or two numbers. One number is fixed. Two are the
  values at `0` and at `100` of the stat in `DependsOn`, with a straight line between them:
  `Values[0] + (Values[1] - Values[0]) * stat / 100`.
- `DependsOn` is `Handling` (the weapon's stat, `DestinyStatDefinition` `943549884`) or `Mobility`
  (the hidden stat after every bonus). Without the weapon's Handling, use the two values as a range.
- `WalkSpeedPenalty` is the share of walking speed lost in every direction and posture while the
  weapon is readied: multiply the speed by `1 - penalty` before the caps. It is not confirmed for
  sprinting, so it is not applied there.
- `AimingWalkSpeedPenalty` is the same share while aiming, and takes the place of
  `WalkSpeedPenalty`. Show it as a penalty. Perks such as Moving Target scale the penalty, not the
  speed, and they are not in the data, so the calculators never turn it into a speed.
- `TapJumpHeightMultiplier`, `HoldJumpHeightMinMultiplier`, and `HoldJumpHeightMaxMultiplier` multiply
  the jump heights.

Glaives and Swords have no entry. Pass the weapon as
`weapon: { hashes, itemCategoryHashes, handling? }` to `movementSpeed` and `movementJumpHeight`.
Without `handling`, a speed that depends on it comes back as a range: `speed` is the slowest and
`speedMax` the fastest. `aimingWalkSpeedPenalty(movement, weapon)` returns `{ min, max }`, or
`undefined` without an entry, and `movementWeapon(movement, weapon)` returns the entry itself.

### Display

Keep core calculation results exact. Speed previews use `formatMovementSpeed` from the browser-safe display helpers in [`src/core/format.ts`](../src/core/format.ts) for fixed two-decimal display (6.39625 becomes **6.40**, 3.825 becomes **3.83**, 7.225 becomes **7.23** where plain `toFixed` would print 7.22). The formatter handles floating-point noise without changing the core result. The editor re-exports it from `src/editor/components/previewData.ts`, and the partner reference imports it with `formatDecimal` directly.

## Adding an entity or collection

Entity TypeScript interfaces and their `EntitySpec`s live together in [`src/core/entities/index.ts`](../src/core/entities/index.ts). For a new or changed entity property, add the matching interface property and builder call in `EntitySpec.fields`. Use the builders there, add a new spec to `entityRegistry`, and add the collection to a stat's `collections` map (or [`src/core/movement/index.ts`](../src/core/movement/index.ts) for movement). For example, a stat's map can include `collections: { CooldownItems: cooldownItemSpec }`. Add the corresponding optional collection property and type import to `StatSource` or `MovementSource` in [`src/core/sources.ts`](../src/core/sources.ts), then add matching records to the source JSON. Use `uniqueKey` for an entity's non-default identity key and `anyOf` for alternative required-field groups where appropriate.

For behavior that depends on an entity's meaning, use registry metadata rather than branching on collection names. Map the Ability, SuperAbility, Override, and MovementClass entity specs respectively to `role: 'ability'`, `role: 'superAbility'`, `role: 'override'`, and `role: 'movementClass'`. Set `StatSpec.abilityKind` to `grenade`, `melee`, `class`, or `super` for a stat with that ability category (for example, `abilityKind: 'grenade'`); consumers such as manifest filtering should derive the category from this metadata. These hints belong to the registries and do not change source JSON or the public export data shape.

Set `orderSensitive: true` on collection entity specs whose effects depend on order. Source serialization preserves author order for these collections and sorts unordered collections by name. `format:data` validates all inputs before rewriting files.

For example, this follows the existing entity pattern:

```ts
import type { EntitySpec } from '../fields/types';
import { hashField, nameField, notesField, numberField } from '../fields/builders';

export interface CooldownItem {
    Hash: number;
    Name: string;
    BaseCooldown: number;
    Notes?: string;
}

export const cooldownItemSpec: EntitySpec = {
    name: 'CooldownItem',
    fields: [
        hashField(),
        nameField(),
        numberField('BaseCooldown', {
            exclusiveMin: 0,
            round: 3,
            description: 'Base cooldown in seconds.',
        }),
        notesField(),
    ],
};
```

Register the spec in the `entityRegistry` literal:

```ts
export const entityRegistry = {
    Ability: abilitySpec,
    SuperAbility: superAbilitySpec,
    Override: overrideSpec,
    MovementClass: movementClassSpec,
    CooldownItem: cooldownItemSpec,
} as const;
```

Then use it from a stat, e.g. `collections: { CooldownItems: cooldownItemSpec }`. For a new stat-source collection, add its type import and property to `StatSource` in `src/core/sources.ts`, then populate the collection in the stat's source JSON. For example, `CooldownItems?: CooldownItem[]` is the type shape for the collection above.

When adding or changing an entity interface, update the parity fixtures and `it.each` cases in [`tests/entity-interfaces.test.ts`](../tests/entity-interfaces.test.ts). Add a key map for all interface properties (including optional ones), then add it alongside the new spec in the test table:

```ts
const cooldownItemKeys = {
    Hash: true,
    Name: true,
    BaseCooldown: true,
    Notes: true,
} satisfies Record<keyof CooldownItem, true>;

// Add to the existing it.each entries:
{ name: 'CooldownItem', spec: cooldownItemSpec, keys: cooldownItemKeys }
```

The parity test compares the interface keys with `spec.fields`; run `npm test` to verify it.

## Adding a stat

Create a file in [`src/core/stats/`](../src/core/stats/) exporting a `StatSpec`. A minimal curve-based stat uses the same `StatSpec` and builder shape as the existing stat definitions:

```ts
import type { StatSpec } from './types';
import { curve } from '../fields/builders';

export const exampleSpec: StatSpec = {
    name: 'Example',
    hash: 1234567890, // Use the stat's real manifest hash.
    collections: {},
    fields: [
        curve('CooldownScalars', {
            domain: [0, 100],
            items: { min: 0 },
            description: 'Describe the curve and its stat-point indexing.',
        }),
    ],
};
```

Import and export the new spec from [`src/core/stats/index.ts`](../src/core/stats/index.ts), and add it to `statRegistry`:

```ts
import { exampleSpec } from './example';
// Add `exampleSpec` to the existing exports and statRegistry array.
export { exampleSpec };
export const statRegistry = [
    healthSpec,
    meleeSpec,
    grenadeSpec,
    superSpec,
    classSpec,
    weaponsSpec,
    exampleSpec,
] as const;
```

Add `sources/stats/<stat>.json` with matching `Hash`, `Name`, `Fields`, and any registered collections. Add the stat's required English strings in [`locale/en.json`](../locale/en.json): `Overview`, `BaseStatTooltip`, and `EnhancedStatTooltip`, plus `ChargeBasedScalingTooltip` when a registered collection has `role: 'ability'`. Locale IDs are generated from the stat name and key. In `ChargeBasedScaling`, entry `i` is the charge-rate scalar while `i` charges are stored, and the array length is the ability's maximum charges. The `AbilityName`, `ChargeCount`, and `ChargeBasedScaling` tooltip tokens are supplied by the consumer per ability, not stat properties; see the [CBSD example](CBSD_example.md). The registry drives the editor's stat navigation; no editor-specific wiring is needed.

After changing a registry, run `npm run schema`; [`schema.json`](../schema.json) is generated and must never be hand-edited. Then run `npm test`, `npm run validate`, `npm run typecheck`, and `npm run format:check` as appropriate. Update focused tests if they assert a fixed stat list or generated schema.

## Curve sources and expressions

A curve is either raw `{"Values":[...]}` with one finite value per integer x, or a piecewise object with `Domain`, optional `Round`, and `Segments`. The field builder specifies its domain, commonly `0-100`, `0-200`, or `100-200`. Enhanced-only curves start at 100 so the base/zero-enhancement value is explicit; exported array index 0 is stat 100, and indices 1-100 preserve values for stats 101-200. Raw values are ordered from the domain's lower bound.

These are separate valid segment examples for a `0-100` field; each covers that domain exactly once:

```json
{ "Domain": [0, 100], "Round": 3, "Segments": [{ "Type": "Constant", "From": 0, "To": 100, "Value": 1 }] }
{ "Domain": [0, 100], "Segments": [{ "Type": "Linear", "Points": [[0, 1], [50, 0.75], [100, 0.5]] }] }
{ "Domain": [0, 100], "Segments": [{ "Type": "Expression", "From": 0, "To": 100, "Expression": "1 - 0.005*x" }] }
```

`Constant` and `Expression` segments have inclusive integer `From`/`To` bounds. `Linear` segments interpolate between at least two ascending `[x, y]` points. Segments must cover every integer in the domain exactly once. Expressions support numbers, `x`, parentheses, unary signs, `+ - * / ^` (right-associative power), `pi`, `e`, and `min`, `max`, `abs`, `floor`, `ceil`, `round`, `sqrt`, `log` (base 10), `ln` (natural log), `exp`, `pow`, and `clamp`. The parser rejects non-finite intermediate results and `clamp` bounds with the lower bound above the upper bound. Treat curve inputs as immutable and replace the curve object when editing it. Validation and export share the cached analysis.

## Validation, schema, and publishing

`npm run validate` checks sources, locale placeholders, and exported JSON against the committed draft-06 schema. `npm run schema` regenerates that schema from the registries, and the TypeScript declarations next to it. Warnings do not block data builds; errors do.

Validation checks declared numeric rounding at export precision, whole-number array items, and unique rule selectors and unambiguous override identities. `CooldownScalars` starts at 1 and stays positive. `HoldJumpHeightMax` is at least `HoldJumpHeightMin` at every Mobility point.

`character-stats.d.ts` (repository root, served on Pages beside `schema.json`) declares `CharacterStatInfo` (the main export, including `Movement` and the locale-ID string fields) and `UpdateInfo` (`update.json`), with each property's schema description as JSDoc. [`src/core/declarations.ts`](../src/core/declarations.ts) generates the file from `generateSchema()`. Required-property alternatives express the `anyOf` groups used by rules and activity values. Validate data against `schema.json` for array lengths, numeric bounds, and other runtime constraints. Never hand-edit the file. `tests/declarations.test.ts` checks the committed output and compiles fixture and real exports against it. Partners can copy the file into their project and use `import type { CharacterStatInfo } from './character-stats'`. The README has a worked cooldown example that mirrors `calculateCooldown`.

The `ci.yml` workflow runs `typecheck`, `format:check`, `format:data -- --check`, `test` (which includes the checks that the committed `schema.json` and `character-stats.d.ts` match the registries), `validate` and the editor build on every pull request and on pushes to `master`, so editor saves that break validation show up as a failed check before anyone publishes.

Numeric limits encode structure and mathematical meaning, not guessed game-balance ranges. Keep finite numbers, integer hashes/HP/counts, uint32 manifest ranges, curve domains, dependent array lengths, and nonnegative magnitudes. Cooldowns, recharge-rate multipliers, `SprintBoost`, and movement multipliers remain positive. Energy scalars can be zero and have no upper bound. Base Mobility values have no upper bound; the calculator clamps effective Mobility to the configured curve cap. Mobility and additive speed effects may be negative penalties.

In the editor, **Publish** dispatches `build-data.yml` on the selected branch. The
workflow tests and validates, builds the versioned JSON and `update.json`, and
commits generated data as `github-actions[bot]`. Builds on any branch can update
that branch's generated data; only a dispatch on `master` also deploys Pages.
`pages.yml` publishes an allow-list from `master`: `versions/`, `locale/`, `update.json`,
`schema.json`, `character-stats.d.ts`, `CHANGELOGS.md`, `README.md` (also rendered as the
landing page) and the editor under `editor/`. Add a path there when partners need a new file.
Before tests and the build, the workflow fast-forwards to the latest branch head.
If the branch advances after that and the generated-data push is rejected, the
workflow fails safely rather than rebasing stale generated output. A maintainer
should retry the workflow; the new build recomputes the patch version and
changelog against the latest published data.

For v2 and later, `update.json.schemaVersion` is the full `X.Y.Z` version, while
the export directory is `versions/<major>/` (for example, all `2.x.x` exports
are under `versions/2/`). Legacy v1 metadata remains `X.Y`, including when a
patch release was published, and historical v1 directory names are
inconsistent. Consumers should derive the major directory only for v2+ and
continue using the exact legacy paths for v1.

Partner apps do not currently consume locale strings, but future breaking schema releases should version locale files (keep the previous-version keys or use a versioned locale folder) so consumers pinned to an older `schemaVersion` continue to work. For end-user editor instructions, use [`docs/EDITOR.md`](EDITOR.md); for the editor's development architecture and limitations, see [`src/editor/README.md`](../src/editor/README.md).

## One-time GitHub setup

1. In repository **Settings > Pages**, set **Source** to **GitHub Actions**.
2. Register and install the editor's GitHub App on `Database-Clarity/Character-Stats`.
   Give it Contents, Pull requests and Actions read/write access. Enable expiring user
   authorization tokens and register `https://oauth.d2clarity.com/stats/auth/callback`
   as the callback.
3. Use a proxied DNS record for `oauth.d2clarity.com`. Deploy the OAuth Worker on
   `oauth.d2clarity.com/stats/*` with the app credentials, then set the Pages
   build variables and rerun **Deploy Pages**. The Worker checks
   the maintainer's numeric GitHub user ID at sign-in and on every refresh. The setup
   guide covers first deployment, credential rotation and local development.
   [OAuth Worker setup](../workers/oauth/README.md)
