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
    - Grants increased damage at the same cooldown. Grenade gives `0–65%` PvE / `0–20%` PvP. Grapple melee gets the Grenade bonus on top of the Melee bonus, but only up to `32.5%` against bosses (`PVEGrappleMeleeBossDamageIncrease`, linear). Melee gives `0–30%` PvE / `0–20%` PvP across powered, unpowered, and glaive melees. Class gives `0–65%` PvE / `0–10%` PvP for eligible damage and `0–40` PvE / `0–10` PvP raw overshield HP. The Class overshield takes `25%` less damage from combatants. It has no resistance against Players.
    - The hit that breaks the Class overshield is reduced by up to twice the HP that was left, because its absorb rule is listed twice in live game data. A full one stops up to `20` from one hit in PvP (`10` HP) and up to `106.7` from a combatant in PvE (`2 × 40 / 0.75`). Smaller hits cost it their full damage, so a resistance percentage does not describe it.

### Cooldown composition order (`src/core/calc.ts`)

1. Read the ability's `BaseCooldown` activity value, using the PvE value as the PvP fallback.
2. Select equipped overrides by primary hash or alias. Evaluate their rules in source order. Every supplied selector in `Match` must match, including `Equipped` / `NotEquipped` (another override of the same stat).
3. Apply the last matching `CooldownOverride` for the activity, then multiply all matching `Scalar` values.
4. Divide by the recharge rate at the stat: `1 / CooldownScalars[s] + sum(FlatRegenBonus) + sum(ScaledRegenBonus) * EnergyGainScalar[s]`, with `s = clamp(trunc(statValue), 0, 100)`.
5. In PvP, multiply by the stat's `PVPCooldownScalar`. Round to three decimals.

Use `loadoutCooldown` or `loadoutActiveRegen` with equipped hashes, activity, and any relevant
subclass or Super hash. Pass a Prismatic subclass hash in `activeOverrides` too: it carries part of the Crucible penalty.

### Crucible recharge penalty

Confirmed in live game data. It slows passive recharge only, for every ability:

| Mode                                 | Grenade, Melee, Class                 | Super               | Data                                                                                 |
| ------------------------------------ | ------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ |
| Standard Crucible                    | `0.8×`                                | `0.75×`             | `PVPCooldownScalar` `1.25` / `1.3333333333`                                          |
| Standard Crucible, Prismatic (total) | `0.64×`                               | `0.7125×`           | extra `Scalar.pvp` `1.25` / `1.0526315789` on the three Prismatic subclass overrides |
| Checkmate                            | `0.7×`                                | `0.8×`              | field description only                                                               |
| Mayhem                               | grenade `8×`, melee `10×`, class `4×` | `8×`                | field description only                                                               |
| Momentum Control                     | no passive recharge                   | no passive recharge | field description only                                                               |
| Gambit                               | `1×`                                  | `1×`                | field description only                                                               |

### Class & Subclass intrinsic cooldown modifiers

- **Warlock Grenades (`2271682572`):** `1.1×` passive grenade regen speed → `Scalar: { pve: 0.9090909091 }` (`1 / 1.1`) with `Match: {}`.
- **Prismatic PvP chunk penalty** applies `0.8×` to Prismatic Grenades, Melees, and Class abilities. The Class replacements from Hoarfrost-Z, Spirit of Hoarfrost, Icefall Mantle, and Mask of Bakris preserve the penalty in `ChunkEnergyOverride.pvp`.
- Icefall Mantle requires Glacial Quake on Prismatic. Mask of Bakris requires Silence and Squall or Storm’s Edge on Prismatic. [Bungie Icefall Mantle change](https://www.bungie.net/7/en/News/Article/twid_10_03_2024) · [Bungie Mask of Bakris change](https://www.bungie.net/7/en/News/Article/twid_06_19_2025)
- **Threaded Specter** applies the equip-time cooldown penalty to Marksman's and Gambler's Dodge. Acrobat's Dodge is exempt. [Bungie Update 8.0.5.4](https://www.bungie.net/7/en/News/article/destiny_2_update_8_0_5_4)
- **Prismatic Strand Melees:** Frenzied Blade (`1980796564`) and Arcane Needle (`3644045871`) have `0.7×` passive regen speed on Prismatic → `Scalar: { pve: 1.4285714286 }` (`1 / 0.7`).
- **Drengr's Lash (Prismatic):** Thruster recharges at `0.654×` speed (`79.7 s`) with a `0.8×` chunk scalar. Its override comes before Arbor Warden, whose `70 s` Thruster cooldown takes priority.
- **Hoarfrost-Z** needs a Stasis Super. Rally uses Towering's `101.3 s`, and both Barricades use a `1.0×` chunk scalar. Spirit of Hoarfrost does the same on Prismatic without the Super requirement.
- **Unbreakable:** `219.6 s` and a `0.5×` chunk scalar on every grenade except Thermite on Prismatic.
- **Arbor Warden with Bastion:** Towering `100 s` and Rally `80.1 s`, in PvE and PvP, with Rally's chunk scalar back at `1.0×`. Bastion's rules are split with `NotEquipped` / `Equipped` for this. Without Arbor Warden, Bastion only slows Barricades in PvP (`142.7 s` / `108.0 s`).
- **Threaded Spike** returns `0.6×` chunk energy on Strand and Prismatic (`0.48×` on Prismatic in PvP). **Phantom Surge** returns `1.0×` in PvE and `0.6×` in PvP.
- **Shatter Grenade with Bleak Watcher:** the cooldown stays `105.4 s`; only the chunk scalar changes, to `0.625×`.

## 2. Super Stat

- **Passive cooldown:** Fixed independent of Super stat (`m = 1` across `0–200`), still subject to `CooldownOverride` and `Scalar`.
- **Energy from Orbs of Power, perks, and mods:** multiplied once by `EnergyGainScalar` (`0.4 → 0.9` PvE) or `PVPEnergyGainScalar` (`0.4 → 1.15` PvP).
- **Energy from damage dealt (`ActiveRegenScalar`):** the activity value or the last matching `ActiveRegenOverride`, multiplied by the **square** of the same curve: `0.16 / 0.4214 / 0.81` at 0 / 50 / 100 in PvE and `0.16 / 0.5987 / 1.3225` in PvP. Each Super's own hit formula holds the stat curve, and every gain is multiplied by it again. Damage taken works the same way.
    - All Supers share the same values regardless of cooldown tier ([Update 8.0.0.1](https://destiny.bungie.org/patchnotes/273)). Roaming Supers have a `2.5×` higher factor against combatants, but a lower base (`1%` of the bar against `1.092%` for a hit of 200 or more): `2.5 / 1.092 = 2.289×` in PvE and `1 / 1.092 = 0.916×` in PvP. Barrow-Dyad, Hierarchy of Needs, and Outbreak Perfected have their own factors. Celestial Nighthawk and Pyrogale Gauntlets remove the `2.5×` but not the lower base, and damage from abilities then gives no Super energy.
    - For damage taken, roaming Supers get `0.924 / 0.824 = 1.12×` in both activities. Orbs, perks, and mods have no roaming bonus. Damage to most Bosses gives `0.4×` (Update 9.7.0). These two are only in the field descriptions.
    - Prismatic Supers get `0.9×` of every gain in PvP. `ActiveRegenScalar.pvp` includes it, and Celestial Nighthawk preserves it. For Orbs, perks, and mods it is `EnergyGainMultiplier` on the three Prismatic subclass overrides.
- **Enhanced Super damage** applies to all Super damage. Well of Radiance and Ward of Dawn have no exception, so their longer duration comes on top of it.
- **Enhanced Super duration (`100–200`):** `roundValue(BaseDuration * (1 + SuperDurationIncrease[clamp(stat, 100, 200) - 100] / 100), 2)` — currently `0 → 33.33%` (`30s → 40.0s`) for Well of Radiance and Ward of Dawn.

## 3. Passive Recharge and Charge Census

Every obtainable item whose recharge or charge bonus is always active, from live game data and the Manifest descriptions.

### Passive recharge bonuses

| Item / Aspect            | `Hash`       | Stat file(s)          | Field              | Value                         | Scope                                       |
| ------------------------ | ------------ | --------------------- | ------------------ | ----------------------------- | ------------------------------------------- |
| **Eye of Another World** | `925466717`  | grenade, melee, class | `ScaledRegenBonus` | `0.5`                         | All abilities                               |
| **Starfire Protocol**    | `599049453`  | grenade               | `FlatRegenBonus`   | `0.2`                         | Fusion Grenade                              |
| **Chaos Accelerant**     | `2321824285` | grenade               | `Scalar`           | `0.8666666667` (`1 / 1.1538`) | Magnetic, Suppressor, Void Spike, Void Wall |
| **Arbor Warden**         | `523456396`  | class                 | `CooldownOverride` | `70 s` / `38.1 s` / `70 s`    | Towering, Rally, Thruster                   |
| **Warlock**              | `2271682572` | grenade               | `Scalar`           | `0.9090909091` (`1 / 1.1`)    | All grenades                                |

- Starfire Protocol's bonus does not change with the stat: `+20%` recharge at 0 Grenade and about `+7%` at 100.
- Eye of Another World's bonus is multiplied by `EnergyGainScalar`: `+20%` at stat 0, and at 100 about `+16%` for grenades and melees and `+19%` for class abilities. The bonus and its scaling are in live game data and match [Bungie's description](https://www.bungie.net/7/en/News/Article/destiny_update_9_0_0_1).

### Extra charges

Each source adds its own charge, so several add up. Live game data limits the total per ability (two extra for Lightning and Skip Grenade, one for other grenades), but no combination in the game reaches a limit.

| Source                                     | Stat file | Abilities                                                                                                                                                    |
| ------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Starfire Protocol                          | grenade   | Fusion Grenade                                                                                                                                               |
| Armamentarium, Spirit of the Armamentarium | grenade   | All grenades                                                                                                                                                 |
| Shinobu's Vow                              | grenade   | Skip Grenade                                                                                                                                                 |
| Osmiomancy Gloves                          | grenade   | Coldsnap Grenade                                                                                                                                             |
| Nothing Manacles                           | grenade   | Scatter Grenade                                                                                                                                              |
| Touch of Thunder                           | grenade   | Lightning Grenade                                                                                                                                            |
| Widow's Silk                               | grenade   | Strand grenades, Grapple included                                                                                                                            |
| Chaos Accelerant                           | grenade   | All Void grenades                                                                                                                                            |
| Claws of Ahamkara, Spirit of the Claw      | melee     | All melees                                                                                                                                                   |
| Omnioculus                                 | melee     | Snare Bomb                                                                                                                                                   |
| Ophidia Spathe                             | melee     | Knife Trick, Proximity Explosive Knife, Weighted Throwing Knife. Lightweight Knife is excluded ([Update 8.0.0.1](https://destiny.bungie.org/patchnotes/273)) |
| Second Chance                              | melee     | Shield Throw                                                                                                                                                 |
| Wishful Ignorance                          | melee     | Frenzied Blade                                                                                                                                               |
| Howl of the Storm                          | melee     | Shiver Strike                                                                                                                                                |
| The Sixth Coyote, Spirit of the Coyote     | class     | Hunter dodges                                                                                                                                                |

### Confirmed out of scope (conditional procs / deprecated / non-stat)

- **Conditional Exotics:** Hallowfire Heart (requires full Solar Super), Vesper of Radius (requires ≥3 enemies within 15 m), Fr0st-EE5 (requires sprinting), Heart of Inmost Light (ability usage), Crown of Tempests (Arc/Jolt kills), Nezarec's Sin (Void kills), Graviton Forfeit (Void Invisibility), Contraverse Hold (overcharged grenade damage), Sunbracers (powered melee kill + grenade throw), Verity's Brow (matching weapon kills), Caliban's Hand (Proximity Knife active), Gyrfalcon's Hauberk (finisher from invis), Spirit of Starfire (empowered weapon hits/kills only — no passive +20% regen).
- **Conditional Aspects/Fragments:** Flow State (Amplified), Spark of Recharge (Critical Health), Spark of Focus (sprinting), Ember of Benevolence (healing/buffing allies), Ember of Singeing (Scorch), Whisper of Shards (shattering Stasis crystals), Winter's Shroud (Slowing targets), Into the Fray (Woven Mail), Facet of Hope (elemental buffs), Empowering Rift (standing in rift).
- **Deprecated / unrelated:** Paragon Mod (deprecated Armor 1.0 mod), Astrocyte Verse (Blink jump cooldown, not an ability stat).

## 4. Exotic Item and Intrinsic Plug Hash Reference

Exotic entries use the current Exotic item hash (Armor 3.0 or the current weapon item, with a `collectibleHash`) as `Hash` and the Exotic name as `Name`. `AlsoMatches` holds the older item versions and the intrinsic plug, in that order (see [DECISIONS.md](DECISIONS.md#2-exotic-identity-the-current-exotic-item-hash-is-primary)). The Manifest displays the Pyrogale plug as Percussive Flames.

| Exotic                 | Intrinsic                | `Hash` (current item) | Older item hashes          | Intrinsic plug hash | Source file                                |
| ---------------------- | ------------------------ | --------------------- | -------------------------- | ------------------- | ------------------------------------------ |
| Eye of Another World   | Cerebral Uplink          | `925466717`           | `2523259392`, `3381022970` | `3927963100`        | `grenade.json`, `melee.json`, `class.json` |
| Starfire Protocol      | Fusion Harness           | `599049453`           | `2782999717`, `2082483156` | `926349161`         | `grenade.json`                             |
| Armamentarium          | And Another Thing        | `2999866952`          | `2829609851`, `3874247549` | `883550427`         | `grenade.json`                             |
| Nothing Manacles       | Scatter Charge           | `3982932616`          | `300502917`                | `395373724`         | `grenade.json`                             |
| Osmiomancy Gloves      | Fervid Coldsnap          | `2555349547`          | `3259193988`               | `921817150`         | `grenade.json`                             |
| Shinobu's Vow          | New Tricks               | `1611241895`          | `1786557270`, `1053737370` | `3907299874`        | `grenade.json`                             |
| Claws of Ahamkara      | The Whispers             | `171695625`           | `2970800254`, `3288917178` | `2637025676`        | `melee.json`                               |
| Omnioculus             | Beyond The Veil          | `4255001288`          | `1935198785`               | `553093017`         | `melee.json`                               |
| Ophidia Spathe         | Scissor Fingers          | `3642110725`          | `3392742912`, `978537162`  | `3666112472`        | `melee.json`                               |
| Second Chance          | Myrmidon's Reach         | `4268030601`          | `1443166262`               | `1437147326`        | `melee.json`                               |
| Wishful Ignorance      | Wish-Dragon's Talons     | `4157369212`          | `3717431477`               | `1358612221`        | `melee.json`                               |
| The Sixth Coyote       | Double Dodge             | `1168370782`          | `4070560771`, `1474735277` | `2192678015`        | `class.json`                               |
| Arbor Warden           | Barri-nade               | `523456396`           | `90009855`                 | `2445247031`        | `class.json`                               |
| Hoarfrost-Z            | Glacial Fortification    | `4165710258`          | `1322544481`               | `2471523345`        | `class.json`                               |
| Icefall Mantle         | Glacial Guard            | `1734674241`          | `1467044898`               | `185514250`         | `class.json`                               |
| Mask of Bakris         | Light Shift              | `508515818`           | `1619425569`               | `692285813`         | `class.json`                               |
| Celestial Nighthawk    | Hawkeye Hack             | `3960926756`          | `1321354573`, `1667080810` | `2663272110`        | `super.json`                               |
| Pyrogale Gauntlets     | Percussive Flames        | `864224653`           | `2066430310`               | `1630940558`        | `super.json`                               |
| St0mp-EE5              | Hydraulic Boosters       | `2405271937`          | `193869520`, `1245809814`  | `1694242450`        | `movement.json`                            |
| Lucky Pants            | Illegally Modded Holster | `2405271939`          | `193869522`, `1245809812`  | `1694242448`        | `movement.json`                            |
| Dunemarchers           | Linear Actuators         | `1437375562`          | `1160559849`, `3790373072` | `3241194942`        | `movement.json`                            |
| Peacekeepers           | Mecha Holster            | `53126580`            | `3539357319`, `3790373075` | `3241194941`        | `movement.json`                            |
| Transversive Steps     | Strange Protractor       | `3337759189`          | `138282166`, `2954558333`  | `3347978673`        | `movement.json`                            |
| Radiant Dance Machines | The Dance                | `1709794165`          | `1702288800`               | `117669763`         | `movement.json`                            |
| MIDA Multi-Tool        | MIDA Multi-Tool          | `1331482397`          | none                       | `377257911`         | `movement.json`                            |

## 5. Movement & Jump Height (`sources/movement.json`)

- **Class baselines (`0–100` Mobility, rescaled so legacy `30` is `0`):**
    - Hunter (`671679327`): `70` PvE / `40` PvP base Mobility, `8.6 m/s` base sprint speed (Update 9.1.5).
    - Titan (`3655393761`) & Warlock (`2271682572`): `0` base Mobility, `8.0 m/s` base sprint speed.
- **Rules (`0–100` hidden Mobility):**
    - `WalkSpeed`: `5.6 + 0.02*x` across `0–100` (`5.6 m/s` at 0 → `7.6 m/s` at 100).
    - `TapJumpHeight`: `1.385 m` (0) → `2.323 m` (100), with a slope break at Mobility 10. It does not depend on frame rate.
    - `HoldJumpHeightMin` (30 FPS): `1.899 m` (0) → `3.018 m` (100). Simulated step by step from live game data. The same simulation gives `1.983 m` at 60 FPS and `2.044 m` at 144 FPS, and its limit is `HoldJumpHeightMax`.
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
- Sleeper Simulant (`4036115577`) and One Thousand Voices (`2069224589`) multiply standing sideways
  and backward speed by `5/6` while held. They also multiply take-off speed by `0.8696` and `0.875`,
  which lowers a jump to `0.766–0.8×` and `0.775–0.808×` of its height.
- Machine Guns and Rocket Launchers slow walking by `20%` at `0` Handling to `10%` at `100` while
  held and not aiming, in a straight line. Crouching is most likely slowed too and is calculated that way. Sprinting is not
  confirmed and not included.
- Aiming replaces that with its own penalty, before perks (`0` → `100` Handling):

| Weapons                                                                                                                     | Penalty while aiming         |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Combat Bows, Grenade Launchers, Hand Cannons, Machine Guns, Rocket Launchers, Sniper Rifles, Forerunner                     | `27.5%` → `22.5%`            |
| Fusion Rifles, Linear Fusion Rifles                                                                                         | `28%` → `22%`                |
| Sidearms, High-Impact Combat Bows, Micro-Missile Pulse Rifles, Heirloom, New Malpais                                        | `17.5%` → `12.5%`            |
| Auto Rifles, other Pulse Rifles, Scout Rifles, Shotguns, Submachine Guns, Trace Rifles, One Thousand Voices, Vex Mythoclast | `25%`, whatever the Handling |

- Glaives have no entry. Live game data gives them `15%`, `0%` or `-15%` by fire rate, and it is not
  known whether their guard counts as aiming.
- Sublime Transit gives `+15` Mobility and an `8.5 m/s` sprint floor at four equipped pieces of
  Per Audacia (set `2618364783`, sandbox perk `3091068917`). The two-piece perk requires kills.
- Lion Rampant and Lunafaction Boots do not change movement. Their hip-fire bonus for Primary
  weapons has no movement part in current game data.

## 6. Where other sources differ from live game data

The data follows live game data (see [DECISIONS.md](DECISIONS.md#13-live-game-data-is-the-source-of-truth)). These sources list something else as of 2026-12-30:

| Value                                                       | Live game data (used)                                                    | Destiny Data Compendium                  | Community cooldown sheet or reports |
| ----------------------------------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------- | ----------------------------------- |
| Super stat on energy from damage dealt and taken            | squared                                                                  | applied once                             | not listed                          |
| Large ammo bricks above 100 Weapons                         | PvE only, not in Gambit                                                  | not limited to PvE                       | not listed                          |
| Extra Crucible penalty on Prismatic (grenade, melee, class) | `0.8×`                                                                   | `0.85×`                                  | `0.85×`                             |
| Class overshield damage resistance against Players          | none, but the hit that breaks it is reduced by up to twice its HP (`20`) | `50%`, up to 20 effective HP             | not listed                          |
| Threaded Spike chunk scalar                                 | `0.6×`                                                                   | `0.8×`                                   | `0.8×`                              |
| Phantom Surge chunk scalar                                  | `1.0×` PvE, `0.6×` PvP                                                   | `0.9×`                                   | not listed                          |
| Shatter Grenade cooldown with Bleak Watcher                 | `105.4 s`                                                                | `175.7 s`                                | not listed                          |
| Unbreakable grenade cooldown                                | `219.6 s`                                                                | `152 s`                                  | not listed                          |
| Slicewire Grenade                                           | its own values                                                           | Shackle Grenade's values                 | not listed                          |
| Starfire Protocol recharge bonus                            | `+0.2`, not scaled by the stat                                           | `20%`, scaling not stated                | scaled, `8%` to `18%`               |
| Arbor Warden with Bastion in PvE                            | `100 s` / `80.1 s`                                                       | `100 s` / `80 s` listed as Crucible only | reports of `70 s` / `38 s`          |
| Well of Radiance and Ward of Dawn above 100 Super           | longer duration and Super damage                                         | longer duration instead of Super damage  | not listed                          |
| Lion Rampant and Lunafaction Boots hip-fire bonus           | no movement bonus                                                        | `+30` Mobility                           | not listed                          |
