# Mechanics & Data Specification

Compact technical reference for formulas, stat curves, override precedence, Exotic item and intrinsic plug hashes, and verified passive sources in `Character-Stats` v2.

## 1. Ability Cooldowns (Grenade, Melee, Class)

### Stat curves (`0–100`, clamped above `100`)

- **Stat recharge-rate multiplier (`m = 1 / CooldownScalars[stat]`):**
  - **Grenade & Melee:** `1.000` at 0 → `2.567` at 70 → `2.750` at 100 (`CooldownScalars`: `1.0000 → 0.3636`, `Round: 4`).
  - **Class:** `1.000` at 0 → `2.072` at 70 → `2.400` at 100 (`CooldownScalars`: `1.0000 → 0.4167`, `Round: 4`).
- **`EnergyGainScalar` (`0–100`, clamped above `100`, `Round: 4`):**
  - **Grenade, Melee, Class (PvE & PvP):** `0.4000` at 0 → `0.6492` at 50 → `0.7967` at 70 → `0.9000` at 100 (`2.25×` span).
- **Enhanced stat (`100–200`, export index `0` = stat `100`):**
  - Grants increased damage at the same cooldown. Grenade gives `0–65%` PvE / `0–20%` PvP. Against bosses, Grapple melee uses up to `32.5%` at 200 Grenade, added to the Melee stat bonus. Melee gives `0–30%` PvE / `0–20%` PvP across powered, unpowered, and glaive melees. Class gives `0–65%` PvE / `0–10%` PvP for eligible damage and `0–40` PvE / `0–10` PvP raw overshield HP. Class overshield has `25%` damage resistance against combatants in PvE and `50%` against Players in PvP, the latter from Destiny Data Compendium pending independent verification.

### Cooldown composition order (`src/core/calc.ts`)

1. Read the ability's `BaseCooldown` activity value, using the PvE value as the PvP fallback.
2. Select equipped overrides by primary hash or alias. Evaluate their rules in source order. Every supplied selector in `Match` must match.
3. Apply the last matching `CooldownOverride` for the activity, then multiply all matching `Scalar` values.
4. Multiply by `CooldownScalars[clamp(trunc(statValue), 0, 100)]` and round to three decimals.

Use `loadoutCooldown` or `loadoutActiveRegen` with equipped hashes, activity, and any relevant
subclass or Super hash. Mode-wide Crucible passive regen penalties are unmodeled in `BaseCooldown.pvp`.
See [OQ-10](OPEN_QUESTIONS.md#oq-10-global-crucible-passive-cooldown-penalties) for candidate factors.

The paused `data/passive-regen-overrides` branch proposes summing matching `AdditionalBaseRegenRate` values (or `PVPAdditionalBaseRegenRate` in PvP). The proposed rate is `1 / CooldownScalars[clampedStat] + additionalBaseRegen * EnergyGainScalar[clampedStat]`, with `roundValue(effectiveBase / rate, 3)` as the cooldown. The [additive regen verification question](OPEN_QUESTIONS.md#oq-1-blocking-does-additionalbaseregenrate-scale-with-energygainscalar) tracks this formula.

### Class & Subclass intrinsic cooldown modifiers

- **Warlock Grenades (`2271682572`):** `1.1×` passive grenade regen speed → `Scalar: { pve: 0.9090909091 }` (`1 / 1.1`) with `Match: {}`.
- **Prismatic PvP chunk penalty** applies `0.8×` to Prismatic Grenades, Melees, and Class abilities. The Class replacements from Hoarfrost-Z, Spirit of Hoarfrost, Icefall Mantle, and Mask of Bakris preserve the penalty in `ChunkEnergyOverride.pvp`.
- Icefall Mantle requires Glacial Quake on Prismatic. Mask of Bakris requires Silence and Squall or Storm’s Edge on Prismatic. [Bungie Icefall Mantle change](https://www.bungie.net/7/en/News/Article/twid_10_03_2024) · [Bungie Mask of Bakris change](https://www.bungie.net/7/en/News/Article/twid_06_19_2025)
- **Threaded Specter** applies the equip-time cooldown penalty to Marksman's and Gambler's Dodge. Acrobat's Dodge is exempt. [Bungie Update 8.0.5.4](https://www.bungie.net/7/en/News/article/destiny_2_update_8_0_5_4)
- **Prismatic Strand Melees:** Frenzied Blade (`1980796564`) and Arcane Needle (`3644045871`) have `0.7×` passive regen speed on Prismatic → `Scalar: { pve: 1.4285714286 }` (`1 / 0.7`).
- **Drengr's Lash (Prismatic):** Thruster recharges at `0.654×` speed (`79.7 s`) with a `0.8×` chunk scalar. Its override comes before Arbor Warden, whose `70 s` Thruster cooldown takes priority.
- **Hoarfrost-Z** needs a Stasis Super. Rally uses Towering's `101.3 s`, and both Barricades use a `1.0×` chunk scalar. Spirit of Hoarfrost does the same on Prismatic without the Super requirement.
- **Unbreakable:** `219.6 s` and a `0.5×` chunk scalar on every grenade except Thermite on Prismatic.
- **Values that need an in-game test:** [Threaded Spike and Phantom Surge energy](OPEN_QUESTIONS.md#oq-16-threaded-spike-and-phantom-surge-energy-scalars), [Shatter Grenade with Bleak Watcher](OPEN_QUESTIONS.md#oq-17-shatter-grenade-cooldown-with-bleak-watcher), and [Arbor Warden with Bastion in PvE](OPEN_QUESTIONS.md#oq-6-arbor-warden-with-bastion).

## 2. Super Stat

- **Passive cooldown:** Fixed independent of Super stat (`m = 1` across `0–200`), still subject to `CooldownOverride` and `Scalar`.
- **Active Super regeneration:** the activity value from `ActiveRegenScalar` or the last matching `ActiveRegenOverride` multiplied by `EnergyGainScalar` (`0.4 → 0.9` PvE) or `PVPEnergyGainScalar` (`0.4 → 1.15` PvP).
  - All Supers share the same active regen values regardless of cooldown tier ([Update 8.0.0.1](https://destiny.bungie.org/patchnotes/273)). Roaming Supers gain `2.5×` as much in PvE only. Celestial Nighthawk and Pyrogale Gauntlets remove that bonus.
  - Prismatic Supers carry a `0.9×` PvP active regen penalty, which Celestial Nighthawk preserves.
- **Enhanced Super duration (`100–200`):** `roundValue(BaseDuration * (1 + SuperDurationIncrease[clamp(stat, 100, 200) - 100] / 100), 2)` — currently `0 → 33.33%` (`30s → 40.0s`) for Well of Radiance and Ward of Dawn.

## 3. Passive Regeneration-Boosting Item Census

### Modeled and proposed equipment bonuses

Eye of Another World and Starfire Protocol are proposals on the paused `data/passive-regen-overrides` branch. Chaos Accelerant, Arbor Warden, and Warlock are modeled on `master`. Arbor Warden uses its current Exotic item hash and also matches its older armor item and its intrinsic plug.

| Item / Aspect | Hash | Stat file(s) | Mechanism | Value | Scope |
| --- | --- | --- | --- | --- | --- |
| **Cerebral Uplink (Eye of Another World)** | `3927963100` | `grenade.json`, `melee.json`, `class.json` | `AdditionalBaseRegenRate` | `+0.5` (`+50%` raw) | All abilities |
| **Fusion Harness (Starfire Protocol)** | `926349161` | `grenade.json` | `AdditionalBaseRegenRate` | `+0.2` (`+20%` raw) | Fusion Grenade (`1013086087`) |
| **Chaos Accelerant - Void Aspect** | `2321824285` | `grenade.json` | `Scalar` | `0.8666666667` (`1 / 1.1538`) | Magnetic (`1547656727`), Suppressor (`2265076177`), Void Spike (`1255073825`), Void Wall (`2809141585`) |
| **Arbor Warden (Barri-nade)** | `523456396` | `class.json` | `Scalar`, `CooldownOverride` | `0.6910167818` (Towering → 70s), `0.6896551724` (Rally → 38s), `70` (Thruster) | All Towering & Rally Barricades, Thruster |
| **Warlock** | `2271682572` | `grenade.json` | `Scalar` | `0.9090909091` (`1 / 1.1`) | All Grenades |

### Confirmed out of scope (conditional procs / deprecated / non-stat)

- **Conditional Exotics:** Hallowfire Heart (requires full Solar Super), Vesper of Radius (requires ≥3 enemies within 15 m), Fr0st-EE5 (requires sprinting), Heart of Inmost Light (ability usage), Crown of Tempests (Arc/Jolt kills), Nezarec's Sin (Void kills), Graviton Forfeit (Void Invisibility), Contraverse Hold (overcharged grenade damage), Sunbracers (powered melee kill + grenade throw), Verity's Brow (matching weapon kills), Caliban's Hand (Proximity Knife active), Gyrfalcon's Hauberk (finisher from invis), Spirit of Starfire (empowered weapon hits/kills only — no passive +20% regen).
- **Conditional Aspects/Fragments:** Flow State (Amplified), Spark of Recharge (Critical Health), Spark of Focus (sprinting), Ember of Benevolence (healing/buffing allies), Ember of Singeing (Scorch), Whisper of Shards (shattering Stasis crystals), Winter's Shroud (Slowing targets), Into the Fray (Woven Mail), Facet of Hope (elemental buffs), Empowering Rift (standing in rift).
- **Deprecated / unrelated:** Paragon Mod (deprecated Armor 1.0 mod), Astrocyte Verse (Blink jump cooldown, not an ability stat).

## 4. Exotic Item and Intrinsic Plug Hash Reference

Exotic entries use the current Exotic item hash (Armor 3.0 or the current weapon item, with a `collectibleHash`) as `Hash` and the Exotic name as `Name`. `AlsoMatches` holds the older item versions and the intrinsic plug, in that order (see [DECISIONS.md](DECISIONS.md#2-exotic-identity-the-current-exotic-item-hash-is-primary)). The Manifest displays the Pyrogale plug as Percussive Flames. Eye of Another World and Starfire Protocol are proposals on the paused branch.

| Exotic | Intrinsic | `Hash` (current item) | Older item hashes | Intrinsic plug hash | Source file |
| --- | --- | --- | --- | --- | --- |
| Eye of Another World | Cerebral Uplink | `925466717` | `3381022970` | `3927963100` | `grenade.json`, `melee.json`, `class.json` |
| Starfire Protocol | Fusion Harness | `599049453` | `2082483156` | `926349161` | `grenade.json` |
| Arbor Warden | Barri-nade | `523456396` | `90009855` | `2445247031` | `class.json` |
| Hoarfrost-Z | Glacial Fortification | `4165710258` | `1322544481` | `2471523345` | `class.json` |
| Icefall Mantle | Glacial Guard | `1734674241` | `1467044898` | `185514250` | `class.json` |
| Mask of Bakris | Light Shift | `508515818` | `1619425569` | `692285813` | `class.json` |
| Celestial Nighthawk | Hawkeye Hack | `3960926756` | `1321354573`, `1667080810` | `2663272110` | `super.json` |
| Pyrogale Gauntlets | Percussive Flames | `864224653` | `2066430310` | `1630940558` | `super.json` |
| St0mp-EE5 | Hydraulic Boosters | `2405271937` | `193869520`, `1245809814` | `1694242450` | `movement.json` |
| Lucky Pants | Illegally Modded Holster | `2405271939` | `193869522`, `1245809812` | `1694242448` | `movement.json` |
| Dunemarchers | Linear Actuators | `1437375562` | `1160559849`, `3790373072` | `3241194942` | `movement.json` |
| Peacekeepers | Mecha Holster | `53126580` | `3539357319`, `3790373075` | `3241194941` | `movement.json` |
| Transversive Steps | Strange Protractor | `3337759189` | `138282166`, `2954558333` | `3347978673` | `movement.json` |
| Radiant Dance Machines | The Dance | `1709794165` | `1702288800` | `117669763` | `movement.json` |
| MIDA Multi-Tool | MIDA Multi-Tool | `1331482397` | none | `377257911` | `movement.json` |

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
- **Order of operations**
  - Sum Mobility and clamp it to `[0, MaxMobility]`.
  - Sprint uses the larger of base sprint speed and the active sprint floor. Apply sprint,
    forward, longitudinal, and grounded multipliers, then cap at `ForwardSpeedCap`.
  - For walking, start at `WalkSpeed[mobility]`, apply base direction and posture multipliers,
    add lane bonuses, and floor at zero. Apply matching effect multipliers and the lowest cap.
  - Jump height multiplies the initial tap and hold-range curves by `JumpHeightMultiplier`.
- Lightweight, MIDA movement traits, and Radiant Dance Machines apply longitudinal speed
  bonuses in both postures. Radiant Dance Machines applies a separate `1.1×` sideways bonus.
- Held weapon requirements: Peacekeepers needs a Submachine Gun (`HeldWeaponCategories`
  `[3954685534]`), Lucky Pants a Hand Cannon (`[6]`), and Radiant Dance Machines any Primary
  ammo weapon (`HeldAmmoType: "Primary"`).
- Heavy weapon movement penalties (One Thousand Voices, Sleeper Simulant) are out of scope and
  not in the data. Core still supports standing-only strafe effects and `JumpHeightMultiplier`.
- Sublime Transit gives `+15` Mobility and an `8.5 m/s` sprint floor at four equipped pieces of
  Per Audacia (set `2618364783`, sandbox perk `3091068917`). The two-piece perk requires kills.
- The [movement backlog](OPEN_QUESTIONS.md#oq-12-movement-follow-up) tracks remaining
  measurements. The [passive equipment backlog](OPEN_QUESTIONS.md#oq-13-other-passive-candidates)
  tracks extra charges, Super durations, and Weapons effects.
