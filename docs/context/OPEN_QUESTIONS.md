# Open Questions & Verification Backlog

Tracks mechanics questions that live game data does not answer. Move items to [DECISIONS.md](DECISIONS.md) / [MECHANICS_SPEC.md](MECHANICS_SPEC.md) once settled.

---

## OQ-1: Eye of Another World scaling

- Live game data gives Eye of Another World a raw `+0.5` recharge bonus for grenade, melee, and class abilities. It does not show whether the stat scales that bonus.
- The data scales it by `EnergyGainScalar` (`+20%` recharge at stat 0; at 100 about `+16%` for grenades and melees and `+19%` for class abilities). [Update 9.0.0.1](https://www.bungie.net/7/en/News/Article/destiny_update_9_0_0_1) says points 1–100 also improve "regeneration speed scalars from other sources", and the community cooldown sheet lists the same scaling. Destiny Data Compendium lists `50%` and does not mention scaling.
- Starfire Protocol does not follow that rule: its bonus is flat in live game data.
- Quick check at 0 Class with a Healing Rift in PvE: `99.0 s` confirms the data, `79.2 s` means the bonus is not scaled. If it is not scaled, move the value from `ScaledRegenBonus` to `FlatRegenBonus`.

## OQ-5: Class overshield in PvP

- The data has `PVPOvershieldDamageResistance` at `0`, because live game data only reduces damage from combatants. Destiny Data Compendium lists `50%`, up to 20 effective HP.
- Both can be true. The Class overshield is the only shield in live game data whose absorb rule is listed twice. If the game applies both, 10 HP absorbs up to 20 damage from one large hit without any damage resistance. The same would apply in PvE.
- Quick check in a private match at 200 Class with a Titan's Barricade: hit once for 40. Losing `30` health confirms the data. Losing `20` means the overshield absorbs 20, and hits of 7 to 9 then tell the two explanations apart. Health is lost on the 2nd hit if the rule applies twice, and on the 3rd if it is a `50%` resistance.
- If the rule applies twice, a resistance percentage can't describe it, in PvP or PvE. Decide on the format before publishing.

## OQ-18: Enhanced Super duration

- The `33.33%` longer duration at 200 Super (`30 s` to `40 s`) for Well of Radiance and Ward of Dawn comes from Destiny Data Compendium and Clarity. It was not found in live game data or in Bungie's patch notes.
- Quick check: time a Well of Radiance at 200 Super. `40 s` confirms the end point, and about `35 s` at 150 Super confirms that it is linear.

## OQ-7: Schema versioning before publishing v2 to consumers

- `defaultConfig.schemaVersion` in `src/core/config.ts` is currently `2.0.0`.
- The approved rules, activity values, and intrinsic identities are in the pre-release v2 contract. Confirm the published baseline before versioning subsequent changes.

## Settled

Question numbers are not reused. [MECHANICS_SPEC.md](MECHANICS_SPEC.md#6-where-other-sources-differ-from-live-game-data) lists where other sources disagree.

- **OQ-1 (part, Starfire Protocol):** flat `+0.2`, Fusion Grenade only.
- **OQ-2 (Chaos Accelerant):** `1.154×` recharge as a multiplier on Magnetic, Suppressor, Void Spike, and Void Wall.
- **OQ-3 (Shatter Grenade):** `105.4 s` and `0.875×`.
- **OQ-4 (Unbreakable):** `219.6 s` and `0.5×` (`0.4×` Prismatic PvP). Thermite Grenade is exempt on Prismatic.
- **OQ-6 (Arbor Warden with Bastion):** `100 s` Towering and `80.1 s` Rally in PvE and PvP. Modeled with `Equipped` / `NotEquipped`.
- **OQ-8 (Scatter Grenade):** `0.625×` since Update 9.7.0.
- **OQ-9 (Bleak Watcher):** Duskfield and Coldsnap on Stasis and Healing on Prismatic use `175.7 s`. Vortex is already longer.
- **OQ-10 (Crucible recharge):** `0.8×` for grenades, melees, and class abilities, `0.75×` for Supers, and a further `0.8×` / `0.95×` on Prismatic.
- **OQ-11 (Bastion in PvP):** `142.7 s` Towering, `108.0 s` Rally, and `0.5×` for Rally without Arbor Warden.
- **OQ-12 (Movement):** Per Audacia gives `+15` Mobility and an `8.5 m/s` sprint floor, and Hunters sprint at `8.6 m/s` ([Update 9.1.5](https://www.bungie.net/7/en/News/Article/destiny_update_9_1_5)). Lion Rampant and Lunafaction Boots have no movement bonus.
- **OQ-13 (Other passive items):** extra charges are in the data. Still left out, because no stat drives them: longer Moebius Quiver with Orpheus Rig, longer Marksman Golden Gun with Knock 'Em Down, and the weapon bonuses of Iron Battalion and The Dragon's Shadow.
- **OQ-14 (Weapons ammo bonus):** the chance for extra ammo is not limited to PvE.
- **OQ-15 (Grapple against bosses):** linear from 0 to `32.5%`, now `PVEGrappleMeleeBossDamageIncrease`.
- **OQ-16 (Threaded Spike, Phantom Surge):** `0.6×`, and `1.0×` PvE / `0.6×` PvP.
- **OQ-17 (Shatter Grenade with Bleak Watcher):** keeps `105.4 s`; only its chunk scalar changes.
