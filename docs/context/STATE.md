# Current Project State

_Last updated: 2026-12-08_

## Recent merged milestones on `master`

- **PR #30** (`f10187a`) — Updated stat curves, Super PvP fields, and movement values from live game data.
- **PR #31** (`98a8e86`, branch `data/overnight-verified-audit-fixes`) — Verified overnight audit fixes across abilities, overrides, stats, movement, and locale:
  - Applied Q1–Q12 audit decisions (movement hidden Mobility stat points, Health cubic above 100, Super active regen scalars, PvE/PvP ability fields, Class overshield DR 25% PvE / 50% PvP).
  - Removed movement ADS penalty data, rules, calculator logic, and preview controls (`0b8d714`).
  - Removed `OverweightMultiplier` and weapon-stat-dependent hip-fire movement sources (`d3f85d6`).
- **PR #34** (`4c8e021`, branch `movement/jump-height-and-passive-scope`) — Published `TapJumpHeight`, `HoldJumpHeightMin`, `HoldJumpHeightMax`, `JumpHeightMultiplier`, and `movementJumpHeight` with frame-rate range notes in locale and editor preview; restricted Movement sources to passive `Always` / `WhileHeld` (14 verified sources; removed all conditional procs and Sword guarding).

## Pre-v2 schema and movement overhaul

- The v2 integration branch includes ordered override rules, activity leaves, and the shared
  `Abilities` key. The six migrated Exotic overrides accept both their intrinsic plug and
  the previous armor item hash. Icefall Mantle and Mask of Bakris resolve the equipped Super
  when a Prismatic class ability is selected.
- Movement separates standing and crouched forward, backward, and sideways speed, with a
  separate sprint calculation. Per Audacia's passive four-piece bonus uses a set identity,
  a perk hash, and an equipped-piece threshold.
- The editor and partner reference use the same calculators. Consumer contracts are generated
  from the registries. See [DECISIONS.md](DECISIONS.md) and [MECHANICS_SPEC.md](MECHANICS_SPEC.md).
- The partner reference (`src/reference/`) was rebuilt on branch
  `t3/rebuild-reference-stat-tooltips` as a stat-tooltip reference modeled on DIM's v1
  Clarity tooltip: one compact tooltip per stat (six armor stats plus hidden Mobility) for an
  editable loadout. It replaces the earlier explorer, sandbox, build-pattern, and partner-spec
  views. Not yet merged to `master`.
- Round 2 of the reference (branch `t3/reference-site-round-2-polish`) fixes the review's data
  and display bugs (shared epsilon rounding, effective Super regen base, no-op overrides shown
  muted, no gold or untagged rows for the other activity), moves ability names into the card
  header, compacts Health, Class, Weapons, and Mobility, merges the deck's override and
  movement lists into one Modifiers grid, and adds a legend card, a docked phone stat bar, a
  custom stat slider, and a popover-to-grid spotlight. The Grapple boss-melee figure is still
  read from locale text: see [OQ-15](OPEN_QUESTIONS.md).

## Paused additive regeneration proposal

`data/passive-regen-overrides` at `41e729c` models Eye of Another World, Starfire Protocol,
and Chaos Accelerant. Its additive formula depends on
[OQ-1](OPEN_QUESTIONS.md#oq-1-blocking-does-additionalbaseregenrate-scale-with-energygainscalar).
If verified, port the effects to the new ordered rules and retain the established Exotic identities.
