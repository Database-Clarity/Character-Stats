# Current Project State

_Last updated: 2026-12-02_

## Recent merged milestones on `master`

- **PR #30** (`f10187a`) — Updated stat curves, Super PvP fields, and movement values from live game data.
- **PR #31** (`98a8e86`, branch `data/overnight-verified-audit-fixes`) — Verified overnight audit fixes across abilities, overrides, stats, movement, and locale:
  - Applied Q1–Q12 audit decisions (movement hidden Mobility stat points, Health cubic above 100, Super active regen scalars, PvE/PvP ability fields, Class overshield DR 25% PvE / 50% PvP).
  - Removed movement ADS penalty data, rules, calculator logic, and preview controls (`0b8d714`).
  - Removed `OverweightMultiplier` and weapon-stat-dependent hip-fire movement sources (`d3f85d6`).
- **PR #34** (`4c8e021`, branch `movement/jump-height-and-passive-scope`) — Published `TapJumpHeight`, `HoldJumpHeightMin`, `HoldJumpHeightMax`, `JumpHeightMultiplier`, and `movementJumpHeight` with frame-rate range notes in locale and editor preview; restricted Movement sources to passive `Always` / `WhileHeld` (14 verified sources; removed all conditional procs and Sword guarding).

## Active working branches

### 1. `movement/rescale-mobility-0-100` (current branch)

- **Base commit:** `4c8e021` (`origin/master`)
- **Status:** Ready to review/commit/PR.
- **Goal:** Rescale hidden Mobility from `0–130` to `0–100` with legacy `30` mapped to `0` (`MaxMobility: 100`, Titan/Warlock `0`, Hunter `70` PvE / `40` PvP, `WalkSpeed: 5.6 + 0.02*x`, jump height curves shifted to `0–10` / `11–100`, updated `locale/en.json`, regenerated `schema.json` / `character-stats.d.ts`, updated tests & docs), plus the new `docs/context/` reference docs.

### 2. `data/passive-regen-overrides` (paused local WIP at `41e729c`)

- **Base commit:** `4c8e021` (`origin/master`)
- **Status:** Local WIP commit `41e729c` (unpushed), **paused pending OQ-1 verification** (see [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md#oq-1-blocking-does-additionalbaseregenrate-scale-with-energygainscalar)). Rebase onto `master` once `movement/rescale-mobility-0-100` merges.
- **Goal:** Add always-on passive ability regeneration-boosting overrides (**Eye of Another World**, **Starfire Protocol**, **Chaos Accelerant**) and unify all Exotic armor overrides onto their Exotic intrinsic plug hashes.

### What is currently implemented (uncommitted)

1. **Schema & entity spec** (`src/core/entities/index.ts`, regenerated `schema.json` and `character-stats.d.ts`):
   - Added optional `AdditionalBaseRegenRate?: number[]` and `PVPAdditionalBaseRegenRate?: number[]` (`lengthOf: 'Requirements'`, `items: { min: 0 }`) to `Override` and `overrideSpec.anyOf`.
   - Updated `Hash` help text on `Override` and `SuperOverride` to reference Exotic intrinsic plugs.
2. **Calculator** (`src/core/calc.ts`):
   - `calculateCooldown` accepts optional trailing `energyGainScalar?: Curve`.
   - `effectiveCooldown` passes `source.Fields.PVPEnergyGainScalar ?? source.Fields.EnergyGainScalar` in PvP and `source.Fields.EnergyGainScalar` in PvE.
   - **Current formula (subject to OQ-1):**
     ```text
     cooldown = effectiveBase / (1 / CooldownScalars[stat] + sum(AdditionalBaseRegenRate) * EnergyGainScalar[stat])
     ```
     When `sum(AdditionalBaseRegenRate) === 0`, returns `roundValue(effectiveBase * cooldownScalar, 3)` unchanged.
3. **Stat source files** (`sources/stats/grenade.json`, `melee.json`, `class.json`, `super.json`):
   - Added `Cerebral Uplink (Eye of Another World)` (`3927963100`, `Requirements: [0]`, `AdditionalBaseRegenRate: [0.5]`) to `grenade.json`, `melee.json`, and `class.json`.
   - Added `Fusion Harness (Starfire Protocol)` (`926349161`, `Requirements: [1013086087]`, `AdditionalBaseRegenRate: [0.2]`) to `grenade.json`.
   - Added `Chaos Accelerant - Void Aspect` (`2321824285`, `Requirements: [1547656727, 2265076177, 1255073825, 2809141585]`, `Scalar: [0.8665511265, ...]`) to `grenade.json`.
   - Migrated all 6 existing Exotic armor overrides in `class.json` and `super.json` from armor item hashes to their Exotic intrinsic plug hashes (see [MECHANICS_SPEC.md](MECHANICS_SPEC.md#exotic-intrinsic-plug-hash-reference)).
4. **Tests & docs**:
   - Updated `tests/entity-interfaces.test.ts`, `tests/calc-locale.test.ts`, `tests/fields.test.ts`, `docs/DEVELOPMENT.md`, `docs/EDITOR.md`, and `README.md`.

### Last verification run on `data/passive-regen-overrides`

All checks passed before pausing on OQ-1:
- `npm run schema` — clean
- `npm run format:data -- --check` — clean
- `npm run typecheck` — clean (app + core)
- `npm test` — 49 files, 595/595 passed
- `npm run validate` — 0 error(s), 0 warning(s)
- `npm run format:check` — clean
- `npm run build` — clean

### Immediate next steps once OQ-1 is resolved

1. If OQ-1 confirms **scaled** (`A * EnergyGainScalar`), keep `calc.ts` as-is.
2. If OQ-1 confirms **unscaled** (`A` added directly to `1 / CooldownScalars[stat]`), remove the `EnergyGainScalar` multiplication from `calculateCooldown` / `effectiveCooldown`, update schema descriptions, `docs/DEVELOPMENT.md`, `docs/EDITOR.md`, `README.md`, `sources/stats/*.json` Notes, and `tests/calc-locale.test.ts`, then re-run `npm run schema` and full checks.
3. If OQ-1 finds that **Eye of Another World** and **Starfire Protocol** diverge (one scaled, one unscaled), model the distinction cleanly in `Override` (e.g., separate fields or scaling mode) before merging.
4. Commit, push `data/passive-regen-overrides`, and open a PR.
