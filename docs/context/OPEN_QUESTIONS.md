# Open Questions & Verification Backlog

Tracks mechanics questions that live game data does not answer. Move items to [DECISIONS.md](DECISIONS.md) / [MECHANICS_SPEC.md](MECHANICS_SPEC.md) once settled.

---

## OQ-19: Super energy from damage dealt

- `ActiveRegenScalar` and the squared stat factor are read from live game data. Nobody has measured the energy of one hit at a known Super stat.
- Quick check in PvE: equip Golden Gun with `0` Super and no energy mods or Celestial Nighthawk. Starting from an empty bar, land 100 Scout Rifle hits of 200 damage or more on Minor or Elite combatants without picking up Orbs. About `23%` of the bar, plus `0.18%` for every second that passed, confirms the data. About `58%` means the stat counts once.

## Values in live game data that the data does not have

Adding them later does not break consumers. Movement penalties need an owner decision first, because [DECISIONS.md](DECISIONS.md#1-passive-only-scope-across-movement-and-overrides) leaves them out.

- Hunters' Ready and Stow times: `0.9×` in PvE and `0.95×` in PvP with every weapon (Update 9.1.5).
- Super energy from damage taken (roaming `1.12×`), from damage to most Bosses (`0.4×`), and the `0.9×` on every gain of Prismatic Supers in PvP.
- Moebius Quiver lasts `16 s`, or `20 s` with Orpheus Rig. The duration of Marksman Golden Gun with Knock 'Em Down is not settled: live game data gives `14.93 s`, Destiny Data Compendium `16 s`.
- Machine Guns and Rocket Launchers in hand, not while aiming: walking speed `× (0.8 + 0.001 × Handling)`.
- Sleeper Simulant (`4036115577`) and One Thousand Voices (`2069224589`) in hand: backward and sideways speed `0.8333×`, and take-off speed `0.8696×` and `0.875×`. Jump height changes by more than the take-off speed.

## OQ-7: Schema versioning before publishing v2 to consumers

- `defaultConfig.schemaVersion` in `src/core/config.ts` is currently `2.0.0`.
- The approved rules, activity values, and intrinsic identities are in the pre-release v2 contract. Confirm the published baseline before versioning subsequent changes.

## Settled

Question numbers are not reused. [MECHANICS_SPEC.md](MECHANICS_SPEC.md#6-where-other-sources-differ-from-live-game-data) lists where other sources disagree.

- **OQ-1 (Eye of Another World, Starfire Protocol):** Eye's `+0.5` is scaled by the stat (`+0.2` at 0, `+0.45` from 100). Starfire's `+0.2` is flat, Fusion Grenade only.
- **OQ-2 (Chaos Accelerant):** `1.154×` recharge as a multiplier on Magnetic, Suppressor, Void Spike, and Void Wall.
- **OQ-3 (Shatter Grenade):** `105.4 s` and `0.875×`.
- **OQ-4 (Unbreakable):** `219.6 s` and `0.5×` (`0.4×` Prismatic PvP). Thermite Grenade is exempt on Prismatic.
- **OQ-5 (Class overshield in PvP):** `10` HP and no resistance, but the hit that breaks it is reduced by up to twice the HP that was left. `PVPOvershieldDamageResistance` stays `0`.
- **OQ-6 (Arbor Warden with Bastion):** `100 s` Towering and `80.1 s` Rally in PvE and PvP. Modeled with `Equipped` / `NotEquipped`.
- **OQ-8 (Scatter Grenade):** `0.625×` since Update 9.7.0.
- **OQ-9 (Bleak Watcher):** Duskfield and Coldsnap on Stasis and Healing on Prismatic use `175.7 s`. Vortex is already longer.
- **OQ-10 (Crucible recharge):** `0.8×` for grenades, melees, and class abilities, `0.75×` for Supers, and a further `0.8×` / `0.95×` on Prismatic.
- **OQ-11 (Bastion in PvP):** `142.7 s` Towering, `108.0 s` Rally, and `0.5×` for Rally without Arbor Warden.
- **OQ-12 (Movement):** Per Audacia gives `+15` Mobility and an `8.5 m/s` sprint floor, and Hunters sprint at `8.6 m/s` ([Update 9.1.5](https://www.bungie.net/7/en/News/Article/destiny_update_9_1_5)). Lion Rampant and Lunafaction Boots have no movement bonus.
- **OQ-13 (Other passive items):** extra charges are in the data. Still left out, because no stat drives them: longer Moebius Quiver with Orpheus Rig, longer Marksman Golden Gun with Knock 'Em Down, and the weapon bonuses of Iron Battalion and The Dragon's Shadow.
- **OQ-14 (Weapons ammo bonus):** PvE only. In PvP and Gambit the large brick is the same as the normal one. This corrects the earlier answer.
- **OQ-15 (Grapple against bosses):** linear from 0 to `32.5%`, now `PVEGrappleMeleeBossDamageIncrease`.
- **OQ-16 (Threaded Spike, Phantom Surge):** `0.6×`, and `1.0×` PvE / `0.6×` PvP.
- **OQ-17 (Shatter Grenade with Bleak Watcher):** keeps `105.4 s`; only its chunk scalar changes.
- **OQ-18 (Enhanced Super duration):** live game data has the same `30 s` to `40 s` line for Well of Radiance and Ward of Dawn, in PvE and PvP.
