# Settled Design & Scope Decisions

Record of deliberate decisions made during v2 development so future sessions stay consistent and do not reopen settled choices without explicit user direction.

## 1. Passive-only scope across Movement and Overrides

- **Included:** Effects that are always active while equipped (`Always`) or passively active while a matching weapon is readied (`WhileHeld`), plus passive subclass/aspect/exotic cooldown and regeneration modifiers that require no combat trigger.
- **Excluded (out of scope):**
  - Conditional combat/ability procs (e.g., kills, hits, sprinting, being Amplified/Radiant/Invisible/Surrounded, Critical Health, charged Super, active buffs like Heart of Inmost Light, Crown of Tempests, Nezarec's Sin, Fr0st-EE5, Vesper of Radius, Hallowfire Heart, Contraverse Hold, Sunbracers, Verity's Brow, Graviton Forfeit, Flow State, Spark of Recharge, etc.).
  - Weapon-stat-dependent movement penalties (Handling-scaled ADS movement penalties and hip-fire overweight multipliers) and Sword guarding.

## 2. Exotic armor identity: always use Intrinsic plug hashes

- Every Exotic armor piece in Destiny 2 has multiple equippable armor item hashes across Armor 1.0, Armor 2.0, and Armor 3.0 (Edge of Fate), while **all versions share a single Exotic intrinsic plug hash** (`DestinyInventoryItemDefinition`, `plugCategoryIdentifier: 'intrinsics'`).
- **Rule:** All Exotic armor entries across both `sources/movement.json` and `sources/stats/*.json` (`Overrides` / `SuperOverrides`) MUST use the **Exotic intrinsic plug hash** as `Hash`, named `<Intrinsic Name> (<Exotic Armor Name>)` (for example, `Cerebral Uplink (Eye of Another World)`, `Fusion Harness (Starfire Protocol)`, `Hawkeye Hack (Celestial Nighthawk)`).
- Subclass Aspects, Fragments, and Exotic Class Item perks (`Spirit of ...`) use their own plug manifest hashes. Subclass-level overrides (e.g., `Prismatic Titan - Subclass`, `Warlock`) use their subclass/class manifest hash.

## 3. Mobility `0–100` scale & jump height over raw jump velocity

- **Rescaled Mobility (`0–100`):** Hidden Mobility is rescaled with legacy `30` mapped to `0` (`domain: [0, 100]`, `MaxMobility: 100`). Titan and Warlock start at `BaseMobility: 0`; Hunter starts at `BaseMobility: 70` (PvE) / `BaseMobilityPVP: 40` (PvP). Mobility bonuses (`+20`, `+30/+50/+60`, etc.) remain unchanged deltas.
- **Jump height over jump velocity:** Raw jump velocity is not consumer-friendly; the database publishes initial ground jump **apex heights** in meters across `0–100` hidden Mobility:
  - `TapJumpHeight` — quick-tap jump apex (`1.385–2.323 m`), independent of frame rate.
  - `HoldJumpHeightMin` — 30 FPS lower bound of full-hold jump apex (`1.870–2.981 m`).
  - `HoldJumpHeightMax` — uncapped/high-FPS upper bound of full-hold jump apex (`2.066–3.230 m`).
  - `JumpHeightMultiplier` — approximate apex-height multiplier for passive movement sources that alter jump velocity.
- Tooltips and editor previews explicitly note that where a player lands inside the hold-jump range depends on frame rate. Class jump abilities (Lift, Glide, Double/Triple Jump, Blink) are out of scope.

## 4. Exact core calculations; round only where specified

- Core movement helpers (`movementSpeed`, `movementJumpHeight`) return exact unrounded values; display rounding happens in the UI/preview layer (e.g., `formatMovementSpeed` rounds to 2 decimals).
- Cooldown helpers (`calculateCooldown`, `effectiveCooldown`) round final cooldown seconds to 3 decimals (`roundValue(..., 3)`). Super duration rounds to 2 decimals.
- `CooldownScalars` and `EnergyGainScalar` curves use `Round: 4` in source JSON.

## 5. Activity splits (`PVE` vs `PVP`)

- When PvP differs from PvE, model it with a dedicated optional `PVP*` property (`PVPBaseCooldown`, `PVPChunkEnergyScalar`, `PVPCooldownOverride`, `PVPScalar`, `PVPAdditionalBaseRegenRate`, `PVPChunkEnergyOverride`, `PVPActiveRegenScalar`, `PVPActiveRegenOverride`, `PVPEnergyGainScalar`, `BaseMobilityPVP`).
- Omit the `PVP*` property whenever PvP matches PvE.
- Keep raw HP and damage resistance as separate properties; never bake inferred effective HP into data fields.

## 6. Registry-driven architecture & generated files

- Never branch on collection or field names in core or editor code; use registry metadata (`role`, `abilityKind`, `itemRef`, `lengthOf`, `indexLabel`, `groupBy`).
- Never hand-edit `schema.json`, `character-stats.d.ts`, `versions/`, `update.json`, or generated `CHANGELOGS.md` entries. Always run `npm run schema` after registry edits and `npm run format:data` after hand-editing `sources/` or `locale/en.json`.
- Edit only `locale/en.json`; other locale files are managed by Crowdin.
- Keep `defaultConfig.schemaVersion` patch component at `0` in `src/core/config.ts`.

## 7. Numeric constraints & unknown values

- Schema numeric constraints encode mathematical/structural validity (finite values, positive cooldowns/multipliers, nonnegative scalars/rates, uint32 manifest ranges), never guessed balance bounds.
- Never invent gameplay numbers. Unknown movement values use `0` (Mobility/additive) or `1` (multipliers) with `Notes: "Value unknown — needs testing"`.

## 8. Public repository hygiene

- All files under this repository, commit messages, and PR descriptions must stay strictly public-safe: describe provenance neutrally (`live game data`, `Bungie Manifest`, `Destiny Data Compendium`, `Clarity`, `community testing`, `in-game testing`) without referencing private external repositories or internal engine/binary identifiers.

## 9. Editor authentication

- The editor uses GitHub App user authorization with PKCE. The OAuth Worker checks immutable numeric GitHub user IDs on exchange and refresh. The default allowlist contains `117818418` (StardustD2).
- The Worker handles the `oauth.d2clarity.com/stats/*` route and keeps the rotating refresh token in a host-only HttpOnly cookie with `Path=/stats`. The editor keeps the access token in memory and uses it for GitHub API calls. See [OAuth Worker setup](../../workers/oauth/README.md) for deployment and allowlist changes.
