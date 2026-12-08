# Current Project State

_Last updated: 2026-12-08_

## Recent merged milestones on `master`

- **PR #30** (`f10187a`) — Updated stat curves, Super PvP fields, and movement values from live game data.
- **PR #31** (`98a8e86`, branch `data/overnight-verified-audit-fixes`) — Verified overnight audit fixes across abilities, overrides, stats, movement, and locale:
  - Applied Q1–Q12 audit decisions (movement hidden Mobility stat points, Health cubic above 100, Super active regen scalars, PvE/PvP ability fields, Class overshield DR 25% PvE / 50% PvP).
  - Removed movement ADS penalty data, rules, calculator logic, and preview controls (`0b8d714`).
  - Removed `OverweightMultiplier` and weapon-stat-dependent hip-fire movement sources (`d3f85d6`).
- **PR #34** (`4c8e021`, branch `movement/jump-height-and-passive-scope`) — Published `TapJumpHeight`, `HoldJumpHeightMin`, `HoldJumpHeightMax`, `JumpHeightMultiplier`, and `movementJumpHeight` with frame-rate range notes in locale and editor preview; restricted Movement sources to passive `Always` / `WhileHeld` (14 verified sources; removed all conditional procs and Sword guarding).

## Editor UI/UX redesign, Round 1 (in review)

- Branch `t3/editor-ui-redesign-round-1`: zero-jump shell (fixed top bar, validation/recovery chip
  with F8, fixed manifest status, top-anchored dialogs), one pane geometry per width class (docked
  context from 1024px, sheet below), "empty means unset" value editing with the core
  `fallbackTo` metadata, and row tables for every `objectArray` (Rules, Movement Effects).
  Headless-Chromium probes measured 0px layout shift at 1440×900, 1024×768, 820×1180 and 390×844
  (touch).
- Still open before Round 1 closes: the real-device keyboard checklist on iOS Safari and Android
  Chrome (emulation cannot show the on-screen keyboard). Round 2 (curve card, list density,
  context matrix, review panel, text autocomplete) is specified but not started.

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

## Paused additive regeneration proposal

`data/passive-regen-overrides` at `41e729c` models Eye of Another World, Starfire Protocol,
and Chaos Accelerant. Its additive formula depends on
[OQ-1](OPEN_QUESTIONS.md#oq-1-blocking-does-additionalbaseregenrate-scale-with-energygainscalar).
If verified, port the effects to the new ordered rules and retain the established Exotic identities.
