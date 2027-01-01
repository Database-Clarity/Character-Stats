# Settled Design & Scope Decisions

Record of deliberate decisions made during v2 development so future sessions stay consistent and do not reopen settled choices without explicit user direction.

## 1. Passive-only scope across Movement and Overrides

- **Included:** Effects that are always active while equipped (`Always`) or passively active while a matching weapon is readied (`WhileHeld`), plus passive subclass/aspect/exotic cooldown and regeneration modifiers that require no combat trigger.
- **Excluded (out of scope):**
  - Conditional combat/ability procs (e.g., kills, hits, sprinting, being Amplified/Radiant/Invisible/Surrounded, Critical Health, charged Super, active buffs like Heart of Inmost Light, Crown of Tempests, Nezarec's Sin, Fr0st-EE5, Vesper of Radius, Hallowfire Heart, Contraverse Hold, Sunbracers, Verity's Brow, Graviton Forfeit, Flow State, Spark of Recharge, etc.).
  - Sword guarding.
- **State-based bonuses stay out (owner decision, 2027-01-01).** A sweep of Exotics, mods, set bonuses, artifact perks, Aspects, Fragments and weapon perks in live game data found no missing source that is always on. What is left needs a state: Font mods and Well Prepared (Armor Charge), Hallowfire Heart (full Super), Arc Soul and Network Admin (allies nearby), and everything that needs a buff, sprinting or enemies nearby. Apps can add a bonus such as a Font mod to the stat themselves and read the result. Unflinching mods are not in the data either.
- **The readied weapon is part of the calculation, with a range where its Handling is unknown (owner decision, 2027-01-01).** Movement is calculated for a character who is not aiming. Bonuses and penalties count the same, so the slower sideways and backward walk of Sleeper Simulant and One Thousand Voices is a `WhileHeld` source like Lightweight Frame or MIDA.
  - `Movement.Weapons` has the slowdown from Machine Guns and Rocket Launchers in hand (by Handling) and the lower jumps of Sleeper Simulant and One Thousand Voices (by Mobility).
  - Handling itself is not tracked, because too many sources change it. Apps that know it pass it, and everyone else gets the range.
  - Aiming is published as a penalty and never calculated into a speed, because perks scale the penalty.
  - The two Exotics scale take-off speed. Their height multipliers follow from the published jump formulas, as a straight line over Mobility that is within 0.5 mm. `JumpHeightMultiplier` stays in core without repository data.
- `WhileHeld` Exotic armor records the readied weapon it needs: `HeldWeaponCategories` (`DestinyItemCategoryDefinition` hashes, any one matches) and `HeldAmmoType` (`Primary`, `Special` or `Heavy`, because the Manifest has no item category for Primary weapons). A weapon's own perks and frames leave both unset. `movementSourceAppliesToHeldWeapon` evaluates them.

## 2. Exotic identity: the current Exotic item hash is primary

- Every Exotic armor piece in Destiny 2 has multiple equippable armor item hashes across Armor 1.0, Armor 2.0, and Armor 3.0 (Edge of Fate), while all versions share a single Exotic intrinsic plug hash (`DestinyInventoryItemDefinition`, `plugCategoryIdentifier: 'intrinsics'`). Exotic weapons likewise have an item hash and an intrinsic plug.
- **Rule:** Every Exotic armor and Exotic weapon entry across both `sources/movement.json` and `sources/stats/*.json` uses the **current Exotic item hash** (the Armor 3.0 or current weapon item, the one with a `collectibleHash`) as `Hash`, and the Exotic item name as `Name`.
  `AlsoMatches` lists the older item versions **and** the intrinsic plug hash, so apps that match equipped item hashes and apps that match socketed plug hashes both find the entry. Matches through several identities apply the entry once. Verify hashes against the live Bungie Manifest.
- This replaces the earlier rule that made the intrinsic plug the primary `Hash`.
- Subclass Aspects, Fragments, and Exotic Class Item perks (`Spirit of ...`) use their own plug manifest hashes. Subclass-level overrides (e.g., `Prismatic Titan - Subclass`, `Warlock`) use their subclass/class manifest hash. Weapon perks shared by many weapons (Lightweight Frame, MIDA Synergy) keep a plug hash as `Hash`; MIDA Synergy (Macro-Tool) also matches the MIDA Macro-Tool item.

## 3. Mobility `0–100` scale & jump height over raw jump velocity

- **Rescaled Mobility (`0–100`):** Hidden Mobility is rescaled with legacy `30` mapped to `0` (`domain: [0, 100]`, `MaxMobility: 100`). Titan and Warlock start at `BaseMobility: { pve: 0 }`. Hunter uses `BaseMobility: { pve: 70, pvp: 40 }`. Mobility bonuses (`+20`, `+30/+50/+60`, etc.) remain unchanged deltas.
- **Jump height over jump velocity:** Raw jump velocity is not consumer-friendly; the database publishes initial ground jump **apex heights** in meters across `0–100` hidden Mobility:
  - `TapJumpHeight` — quick-tap jump apex (`1.385–2.323 m`), independent of frame rate.
  - `HoldJumpHeightMin` — 30 FPS lower bound of full-hold jump apex (`1.899–3.018 m`).
  - `HoldJumpHeightMax` — uncapped/high-FPS upper bound of full-hold jump apex (`2.066–3.230 m`).
  - `JumpHeightMultiplier` — approximate apex-height multiplier for passive movement sources that alter jump velocity.
- Tooltips and editor previews explicitly note that where a player lands inside the hold-jump range depends on frame rate. Class jump abilities (Lift, Glide, Double/Triple Jump, Blink) are out of scope.

## 4. Exact core calculations; round only where specified

- Core movement helpers (`movementSpeed`, `movementJumpHeight`) return exact unrounded values; display rounding happens in the UI/preview layer (e.g., `formatMovementSpeed` rounds to 2 decimals).
- Display rounding is half away from zero on the decimal value, with an epsilon nudge for binary floating-point noise (`formatDecimal` in `src/core/format.ts`): 7.225 m/s shows as `7.23`, never `7.22`. The partner reference uses it for every value, and the editor re-exports core `formatMovementSpeed` from `previewData.ts`.
- Cooldown helpers (`calculateCooldown`, `effectiveCooldown`) round final cooldown seconds to 3 decimals (`roundValue(..., 3)`). Super duration rounds to 2 decimals.
- `CooldownScalars` and `EnergyGainScalar` curves use `Round: 4` in source JSON.

## 5. Activity splits (`PVE` vs `PVP`)

- Ability and Movement baselines use `{ pve, pvp? }`. Individual override effects also
  accept `{ pvp }` for PvP-only effects. PvP falls back to PvE and zero remains a value.
- Stat-level fields retain their independent names when locale placeholders reference
  them separately, including the `PVE...` and `PVP...` curves and the Super energy
  curves. Preserve Crowdin placeholder keys and keep raw HP separate from damage resistance.
- Overrides and their `Rules` are ordered. An empty `Match` matches all loadouts.
  Every supplied selector (`Ability`, `Subclass`, `Super`, `Equipped`, `NotEquipped`) must match.
  The last replacement wins, matching cooldown scalars multiply, and regeneration bonuses and
  extra charges add up.
- Every ability collection is exported as `Abilities`. The `superAbility` role supplies
  the Super-only data contract.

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

## 10. Movement direction and set activation

- Direction has three values, `Forward`, `Backward`, and `Sideways`. Posture is independent.
  The latter two directions share the base strafe multiplier and cap. Longitudinal perks
  apply forward and backward in either posture. An effect with a `Posture` applies only in
  that posture.
- Armor-set sources use `RefType: 'equipableItemSet'` and store both the set and granted perk
  hashes. Core applies their effects at the specified `RequiredPieces` threshold using
  the explicit input count `equippedPieces`. Consumers count equipped armor pieces
  using Manifest set membership. [Bungie Manifest set definition](https://bungie-net.github.io/multi/schema_Destiny-Definitions-Items-DestinyEquipableItemSetDefinition.html)

## 11. Editor collection and form conventions

- Desktop auto-selection: outside the phone layout, a collection that appears with nothing
  selected opens the item last selected in that stat and collection, else the first listed item.
  It navigates with `'sync'` (no browser history entry), runs once per collection visit and never
  while a filter, draft or group edit is active. Phones start on the list.
- Optional filter choices read _Any &lt;label&gt;_ (lower-case label, for example _Any ability_,
  _Any subclass_). An empty optional selector or enum is that choice and matches everything;
  required ones read _Not set_ instead.
- Computed context values (cooldowns, deltas, movement results) are neutral text. A result is
  emphasized by size and an accent left rule, never by the cyan saved/modified colour or by a
  green/red judgement of the number.
- Values sheets keep registry order: only consecutive top-level number, integer and enum fields
  share a sheet, so the editor never reorders fields relative to the registry.

## 12. v2.0.0 launches with documented limits

- Owner decision (2026-12-26): publish v2.0.0 without waiting for the remaining in-game tests.
- The README's **Known limits** section is the public list of unconfirmed and missing values,
  because source `Notes` are not exported. Update it when a question is settled.
- v2.0.0 launches with English text only.

## 13. Live game data is the source of truth

- Owner decision (2026-12-30): when sources disagree, use live game data. Record what the others
  say in the entry's `Notes` and in
  [MECHANICS_SPEC.md](MECHANICS_SPEC.md#6-where-other-sources-differ-from-live-game-data).
  Clarity's own live text can lag behind the Compendium, so it is not evidence.
- A value the format cannot express is a reason to extend the format, not to publish an
  approximation. This added `PVPCooldownScalar`, `Equipped` / `NotEquipped`, `FlatRegenBonus`,
  `ScaledRegenBonus`, `ExtraCharges`, and `PVEGrappleMeleeBossDamageIncrease`.
- Mode-wide rules belong to stat fields. A rule that depends on another item uses the other
  override's primary hash, and is written on the item whose effect changes.
- Fields that few rules need are marked `rare`, so the editor keeps ordinary rules short.
