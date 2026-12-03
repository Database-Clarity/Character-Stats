# Mechanics & Data Specification

Compact technical reference for formulas, stat curves, override precedence, Exotic intrinsic plug hashes, and verified passive sources in `Character-Stats` v2.

## 1. Ability Cooldowns (Grenade, Melee, Class)

### Stat curves (`0–100`, clamped above `100`)

- **Stat recharge-rate multiplier (`m = 1 / CooldownScalars[stat]`):**
  - **Grenade & Melee:** `1.000` at 0 → `2.567` at 70 → `2.750` at 100 (`CooldownScalars`: `1.0000 → 0.3636`, `Round: 4`).
  - **Class:** `1.000` at 0 → `2.072` at 70 → `2.400` at 100 (`CooldownScalars`: `1.0000 → 0.4167`, `Round: 4`).
- **`EnergyGainScalar` (`0–100`, clamped above `100`, `Round: 4`):**
  - **Grenade, Melee, Class (PvE & PvP):** `0.4000` at 0 → `0.6492` at 50 → `0.7967` at 70 → `0.9000` at 100 (`2.25×` span).
- **Enhanced stat (`100–200`, export index `0` = stat `100`):**
  - Grants increased damage at the same cooldown. Grenade gives `0–65%` PvE / `0–20%` PvP. Against bosses, Grapple melee uses up to `32.5%` at 200 Grenade, added to the Melee stat bonus. Melee gives `0–30%` PvE / `0–20%` PvP across powered, unpowered, and glaive melees. Class gives `0–65%` PvE / `0–10%` PvP for eligible damage and `0–40` PvE / `0–10` PvP raw overshield HP. Class overshield has `25%` damage resistance against combatants in PvE and `50%` against Guardians in PvP, the latter from Destiny Data Compendium pending independent verification.

### Cooldown composition order (`src/core/calc.ts`)

1. Start from `ability.PVPBaseCooldown ?? ability.BaseCooldown` (PvP) or `ability.BaseCooldown` (PvE).
2. Match overrides whose `Requirements` contains `0` (wildcard) or `ability.Hash`. Negative entries are negated subclass hashes (reported as `unresolved` by core/editor; resolved by consumer apps).
3. Apply `PVPCooldownOverride ?? CooldownOverride` (PvP) or `CooldownOverride` (PvE) — **last matching replacement wins** in collection order.
4. Multiply by every matching `PVPScalar ?? Scalar` (PvP) or `Scalar` (PvE) at each matching requirement index → produces `effectiveBase`.
5. Apply stat scaling at `clampedStat = clamp(trunc(statValue), 0, 100)` and return `roundValue(effectiveBase * CooldownScalars[clampedStat], 3)`.

Override source and export collections preserve author order. For an explicit loadout, use `loadoutCooldown` or `loadoutActiveRegen` with the equipped override hashes.

Mode-wide Crucible passive regen penalties are unmodeled in `PVPBaseCooldown`. See the [Crucible verification question](OPEN_QUESTIONS.md#oq-10-global-crucible-passive-cooldown-penalties) for candidate factors.

The paused `data/passive-regen-overrides` branch proposes summing matching `AdditionalBaseRegenRate` values (or `PVPAdditionalBaseRegenRate` in PvP). The proposed rate is `1 / CooldownScalars[clampedStat] + additionalBaseRegen * EnergyGainScalar[clampedStat]`, with `roundValue(effectiveBase / rate, 3)` as the cooldown. The [additive regen verification question](OPEN_QUESTIONS.md#oq-1-blocking-does-additionalbaseregenrate-scale-with-energygainscalar) tracks this formula.

### Class & Subclass intrinsic cooldown modifiers

- **Warlock Grenades (`2271682572`):** `1.1×` passive grenade regen speed → `Scalar: [0.9090909091]` (`1 / 1.1`), `Requirements: [0]`.
- **Prismatic PvP chunk penalty** applies `0.8×` to Prismatic Grenades, Melees, and Class abilities. The Class replacements from Hoarfrost-Z, Spirit of Hoarfrost, Icefall Mantle, and Mask of Bakris preserve the penalty in `PVPChunkEnergyOverride`.
- **Threaded Specter** applies the equip-time cooldown penalty to Marksman's and Gambler's Dodge. Acrobat's Dodge is exempt. [Bungie Update 8.0.5.4](https://www.bungie.net/7/en/News/article/destiny_2_update_8_0_5_4)
- **Prismatic Strand Melees:** Frenzied Blade (`1980796564`) and Arcane Needle (`3644045871`) have `0.7×` passive regen speed on Prismatic → `Scalar: [1.4285714286]` (`1 / 0.7`).
- **Provisional values** remain in the current data for [Unbreakable](OPEN_QUESTIONS.md#oq-4-unbreakable-cooldown-and-prismatic-grenade-chunk-scalars), [Scatter Grenade](OPEN_QUESTIONS.md#oq-8-scatter-grenade-perk-energy), [Bleak Watcher](OPEN_QUESTIONS.md#oq-9-bleak-watcher-cooldown-coverage), [Bastion](OPEN_QUESTIONS.md#oq-11-bastion-pvp-cooldown-and-rally-chunk-override), and [Arbor Warden](OPEN_QUESTIONS.md#oq-6-arbor-warden-2445247031-stacking-behavior).

## 2. Super Stat

- **Passive cooldown:** Fixed independent of Super stat (`m = 1` across `0–200`), still subject to `CooldownOverride` and `Scalar`.
- **Active Super regeneration:** `ActiveRegenScalar` (or `PVPActiveRegenScalar`, overridden by `SuperOverride.ActiveRegenOverride` / `PVPActiveRegenOverride`) multiplied by `EnergyGainScalar` (`0.4 → 0.9` PvE) or `PVPEnergyGainScalar` (`0.4 → 1.15` PvP).
  - Roaming Supers carry a ~`3×` PvE active regen bonus (removed in PvP via `PVPActiveRegenScalar`, and removed in PvE by Celestial Nighthawk / Pyrogale Gauntlets).
  - Prismatic Supers carry a `0.9×` PvP active regen penalty (preserved under Celestial Nighthawk as `0.81` on Golden Gun: Marksman - Prismatic).
- **Enhanced Super duration (`100–200`):** `roundValue(BaseDuration * (1 + SuperDurationIncrease[clamp(stat, 100, 200) - 100] / 100), 2)` — currently `0 → 33.33%` (`30s → 40.0s`) for Well of Radiance and Ward of Dawn.

## 3. Passive Regeneration-Boosting Item Census

### Modeled and proposed equipment bonuses

Eye of Another World, Starfire Protocol, and Chaos Accelerant are proposals on the paused `data/passive-regen-overrides` branch. Arbor Warden and Warlock are modeled on `master`. The Arbor Warden table row gives the candidate intrinsic plug hash.

| Item / Aspect | Hash | Stat file(s) | Mechanism | Value | Scope |
| --- | --- | --- | --- | --- | --- |
| **Cerebral Uplink (Eye of Another World)** | `3927963100` | `grenade.json`, `melee.json`, `class.json` | `AdditionalBaseRegenRate` | `+0.5` (`+50%` raw) | All abilities (`[0]`) |
| **Fusion Harness (Starfire Protocol)** | `926349161` | `grenade.json` | `AdditionalBaseRegenRate` | `+0.2` (`+20%` raw) | Fusion Grenade (`1013086087`) |
| **Chaos Accelerant - Void Aspect** | `2321824285` | `grenade.json` | `Scalar` | `0.8665511265` (`1 / 1.154`) | Magnetic (`1547656727`), Suppressor (`2265076177`), Void Spike (`1255073825`), Void Wall (`2809141585`) |
| **Barri-nade (Arbor Warden)** | `2445247031` | `class.json` | `Scalar` | `0.6910167818` (Towering → 70s), `0.6896551724` (Rally → 38s) | All Towering & Rally Barricades |
| **Warlock** | `2271682572` | `grenade.json` | `Scalar` | `0.9090909091` (`1 / 1.1`) | All Grenades (`[0]`) |

### Confirmed out of scope (conditional procs / deprecated / non-stat)

- **Conditional Exotics:** Hallowfire Heart (requires full Solar Super), Vesper of Radius (requires ≥3 enemies within 15 m), Fr0st-EE5 (requires sprinting), Heart of Inmost Light (ability usage), Crown of Tempests (Arc/Jolt kills), Nezarec's Sin (Void kills), Graviton Forfeit (Void Invisibility), Contraverse Hold (overcharged grenade damage), Sunbracers (powered melee kill + grenade throw), Verity's Brow (matching weapon kills), Caliban's Hand (Proximity Knife active), Gyrfalcon's Hauberk (finisher from invis), Spirit of Starfire (empowered weapon hits/kills only — no passive +20% regen).
- **Conditional Aspects/Fragments:** Flow State (Amplified), Spark of Recharge (Critical Health), Spark of Focus (sprinting), Ember of Benevolence (healing/buffing allies), Ember of Singeing (Scorch), Whisper of Shards (shattering Stasis crystals), Winter's Shroud (Slowing targets), Into the Fray (Woven Mail), Facet of Hope (elemental buffs), Empowering Rift (standing in rift).
- **Deprecated / unrelated:** Paragon Mod (deprecated Armor 1.0 mod), Astrocyte Verse (Blink jump cooldown, not an ability stat).

## 4. Exotic Intrinsic Plug Hash Reference

The Bungie Manifest links these Exotic armor variants to shared intrinsic plugs. The proposed migration of existing override hashes is on `data/passive-regen-overrides`.

| Exotic Armor | Intrinsic Plug Name | Intrinsic Plug Hash | Armor 3.0 Item Hash | Legacy Armor 2.0 Item Hash | Stat file(s) |
| --- | --- | --- | --- | --- | --- |
| Eye of Another World | Cerebral Uplink | `3927963100` | `925466717` | `3381022970` | `grenade.json`, `melee.json`, `class.json` |
| Starfire Protocol | Fusion Harness | `926349161` | `599049453` | `2082483156` | `grenade.json` |
| Arbor Warden | Barri-nade | `2445247031` | `523456396` | `90009855` | `class.json` |
| Hoarfrost-Z | Glacial Fortification | `2471523345` | `4165710258` | `1322544481` | `class.json` |
| Icefall Mantle | Glacial Guard | `185514250` | `1734674241` | `1467044898` | `class.json` |
| Mask of Bakris | Light Shift | `692285813` | `508515818` | `1619425569` | `class.json` |
| Celestial Nighthawk | Hawkeye Hack | `2663272110` | `3960926756` | `1321354573` | `super.json` |
| Pyrogale Gauntlets | Percussive Flames | `1630940558` | `864224653` | `2066430310` | `super.json` |

## 5. Movement & Jump Height (`sources/movement.json`)

- **Class baselines (`0–100` Mobility, rescaled so legacy `30` is `0`):**
  - Hunter (`671679327`): `70` PvE / `40` PvP base Mobility, `8.6 m/s` base sprint speed (Update 9.1.5).
  - Titan (`3655393761`) & Warlock (`2271682572`): `0` base Mobility, `8.0 m/s` base sprint speed.
- **Rules (`0–100` hidden Mobility):**
  - `WalkSpeed`: `5.6 + 0.02*x` across `0–100` (`5.6 m/s` at 0 → `7.6 m/s` at 100).
  - `TapJumpHeight` estimates `1.385 m` (0) → `2.323 m` (100), with a slope break at Mobility 10. Update order introduces about `2–3 cm` of uncertainty at 30 FPS.
  - `HoldJumpHeightMin` (30 FPS): `1.870 m` (0) → `2.981 m` (100).
  - `HoldJumpHeightMax` (high/uncapped FPS): `2.066 m` (0) → `3.230 m` (100).
  - Multipliers & caps: `StrafeMultiplier: 0.85`, `CrouchMultiplier: 0.55`, `ForwardSpeedCap: 9`, `StrafeSpeedCap: 6`, `CrouchSpeedCap: 4`, `MaxMobility: 100`.
- **Order of operations (`src/core/calc.ts`):**
  - Sum `Mobility` → clamp `[0, MaxMobility]`.
  - Sprint: `max(BaseSprintSpeed, SprintBoost) * SprintMultiplier * ForwardMultiplier * GroundedMultiplier`, capped at `ForwardSpeedCap`.
  - Walk/Strafe/Crouch uses `max(0, WalkSpeed(mob) * laneMultipliers + laneAdditive)`, then applies direction/posture multipliers and `GroundedMultiplier`, capped at the lowest applicable speed cap.
  - Jump height: `Tap/HoldMin/HoldMax(mob) * JumpHeightMultiplier`.
- **14 modeled passive sources** (`Always` / `WhileHeld`) include Lightweight Frame (36 aliases, including `3377988521` linked to craftable weapons in the Bungie Manifest) and separate MIDA Synergy sources for SMGs and Macro-Tool. The unlinked legacy MIDA Synergy trait lacks the base Lightweight bonus.
- The [movement backlog](OPEN_QUESTIONS.md#oq-12-movement-candidates-and-lane-coverage) tracks Per Audacia's set perk, the backward/sideways split, Heavy Fusion Rifle penalties while standing, and uncertain hip-fire mobility effects. The [passive equipment backlog](OPEN_QUESTIONS.md#oq-13-other-passive-candidates) tracks extra charges, Super durations, and Weapons effects.
