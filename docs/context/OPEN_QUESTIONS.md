# Open Questions & Verification Backlog

Tracks unresolved mechanics questions, conflicting community reports, and provisional values that need in-game confirmation. Move items to [DECISIONS.md](DECISIONS.md) / [MECHANICS_SPEC.md](MECHANICS_SPEC.md) once settled.

---

## OQ-1 [BLOCKING `data/passive-regen-overrides`]: Does `AdditionalBaseRegenRate` scale with `EnergyGainScalar`?

### The conflict

`master` does not carry the additive regeneration overrides. The proposed fields, formula, and data are on the paused `data/passive-regen-overrides` branch. Community sources disagree on how these bonuses behave in Edge of Fate and Armor 3.0.

- **Evidence FOR `EnergyGainScalar` scaling (`A * EnergyGainScalar[stat]`, `0.4` at 0 → `0.9` at 100):**
  - Community *"D2 Ability Cooldowns and Factors"* sheet (*Regen Effects* / *Armor 3.0 Stat Info* tabs) lists effective values at stat 0 / 100 equal to `raw * 0.4` and `raw * 0.9`:
    - Spark of Recharge (`4.0` raw) → `160%` / `360%`
    - Flow State (`2.0` raw) → `80%` / `180%`
    - Starfire Protocol (`0.2` raw) → `8%` / `18%`
  - Clarity updated **Eye of Another World** (Compendium lists `0.5` raw) in July 2026 to **`45%`**, which matches `50% * 0.90 = 45%` at 100 stat.
- **Evidence AGAINST `EnergyGainScalar` scaling (unscaled `m + A`):**
  - Community testing reported that **Starfire Protocol** recharges Fusion Grenades **`~20%` faster at 0 stat** and **`~7%` faster at 100 stat**, which matches unscaled `m + 0.20` almost exactly (`1.20 / 1.00 = +20.0%` at 0; `2.95 / 2.75 = +7.27%` at 100).
  - Eye of Another World and Starfire Protocol may scale differently. Test each Exotic separately.

- **Official wording (supports scaling):** Bungie's [Update 9.0.0.1 notes](https://www.bungie.net/7/en/News/Article/destiny_update_9_0_0_1) say that points 1–100 of the Grenade, Melee, and Class stats improve "the amount of … energy gained from external sources and any … regeneration speed scalars from other sources". That describes the scaled model and outranks the Starfire Protocol report. Implement the scaled model unless a stopwatch test contradicts it.

### Decisive in-game stopwatch tests (0 stat separates the models cleanly)

At stat 100, scaled and unscaled Starfire are only `0.22 s` apart (`32.70 s` vs `32.48 s`), so **test at 0 stat**:

| Test setup (Warlock, PvE, stat = 0) | Baseline (no exotic) | If **Unscaled** (`m + A`) | If **Scaled** (`m + A × 0.4`) | Split |
| --- | ---: | ---: | ---: | ---: |
| **Starfire Protocol** + Fusion Grenade (0 Grenade) | `95.82 s` | **`79.85 s`** (`+20.0%` rate) | **`88.72 s`** (`+8.0%` rate) | `8.87 s` |
| **Eye of Another World** + Healing Rift (0 Class) | `118.80 s` | **`79.20 s`** (`+50.0%` rate) | **`99.00 s`** (`+20.0%` rate) | `19.80 s` |
| **Eye of Another World** + Fusion Grenade (0 Grenade) | `95.82 s` | **`63.88 s`** (`+50.0%` rate) | **`79.85 s`** (`+20.0%` rate) | `15.97 s` |

### Resolution options once tested
1. **Both scaled:** Keep current `data/passive-regen-overrides` implementation unchanged and merge.
2. **Both unscaled:** Remove `EnergyGainScalar` scaling from `AdditionalBaseRegenRate` in `src/core/calc.ts`, update schema/docs/tests, regenerate schema, and merge.
3. **Divergent (e.g., Eye scaled, Starfire unscaled):** Split or parameterize the override mechanism so each item matches its actual in-game curve.

---

## OQ-5: `Class` stat `PVPOvershieldDamageResistance` (`50%`)

- The `50%` PvP value (20 effective overshield HP at 200 Class) comes from Destiny Data Compendium. Verify it independently with controlled damage in a private Crucible match.

---

## OQ-6: Arbor Warden with Bastion

- Settled: Towering `70 s`, Rally `38 s`, and Thruster `70 s` with Arbor Warden.
- In PvP with Bastion, live game data and community testing agree on `100 s` Towering and `80 s` Rally. The rule format multiplies the two overrides and gives `98.6 s` and `74.5 s`, because a rule cannot depend on another equipped item. This is a known limit.
- **Needs an in-game timing:** whether the `100 s` / `80 s` values also apply in PvE. Community testing shows no PvE penalty (`70 s` / `38 s`), but live game data has no PvP-only condition on them.

## OQ-7: Schema versioning before publishing v2 to consumers

- `defaultConfig.schemaVersion` in `src/core/config.ts` is currently `2.0.0`.
- The approved rules, activity values, and intrinsic identities are in the pre-release v2 contract. Confirm the published baseline before versioning subsequent changes.

## OQ-10: Global Crucible passive cooldown penalties

- Candidate passive regen multipliers in Crucible are `0.8×` for Grenade, Melee, and Class with a further `0.85×` on Prismatic, and `0.75×` for Super with a further `0.95×` on Prismatic. Per-ability `BaseCooldown.pvp` currently excludes these mode-wide penalties.
- Destiny Data Compendium and community testing agree on the `0.8×` baseline. For the additional Prismatic factor they give `0.85×`, while one entry in live game data uses `0.8×`.
- Compare equivalent builds in PvE and a private Crucible match, holding stats and equipment fixed. Test both a standalone subclass and Prismatic.
- Quickest check: a Solar Warlock's Fusion Grenade at 0 Grenade stat, with nothing else affecting grenade energy. PvE is `95.8 s`. The `0.8×` candidate gives `119.8 s` in a private match.
- Not a launch blocker: v2.0.0 documents this in the README's **Known limits** section, which also asks for testers.

## OQ-12: Movement follow-up

- **Hip-fire mobility:** reconcile Lion Rampant and Lunafaction Boots measurements with Destiny Data Compendium, measuring grounded hip-fire and ADS under matched weapon and Mobility conditions.

## OQ-13: Other passive candidates

- **Extra ability charges:** The Sixth Coyote, Spirit of the Coyote, Starfire Protocol, Touch of Thunder, Widow's Silk, and Ophidia Spathe. Verify affected abilities and charge counts before adding source data.
- **Super duration:** test Orpheus Rig with Moebius Quiver (`16 → 20 s`) and Knock 'Em Down with Marksman Golden Gun (`12 → 16 s`).
- **Weapons:** investigate Iron Battalion's four-piece *Primary Honing* and *The Dragon's Shadow* for eligible passive effects.

## OQ-14: Does the enhanced Weapons ammo-brick bonus apply in PvP?

- `LargeAmmoBrickChance` and its locale text are not scoped to an activity, so the partner reference shows the bonus in PvP too.
- Collect ammo bricks in a private Crucible match at Weapons 200 and at 100, counting how often a brick contains extra ammo. If it is PvE-only, encode that in the data and the locale text; the reference then tags the row `PvE` like other PvE-only rows.

## OQ-15: Grapple's boss-melee bonus from the Grenade stat

- The only published figure is prose in the Grenade enhanced tooltip: the bonus "caps at +32.5% at 200 Grenade". The partner reference reads that number from the English locale text, so partners cannot compute the row from the v2 export.
- The maximum is confirmed: Update 9.7.0 halved the bonus against bosses, from `65%` to `32.5%`. Only the values between 100 and 200 are unmeasured, and the other Grenade damage bonuses are linear.
- Measure Grapple melee damage against a boss at Grenade 100, 150, and 200 to learn whether the bonus scales linearly from 101 to 200. Then add it as a stat field (with its own locale placeholder) instead of prose, and drop the locale lookup in `src/reference/tooltip.ts`.

## OQ-16: Threaded Spike and Phantom Surge energy scalars

- **Threaded Spike:** the data uses `0.8×` from Destiny Data Compendium and community testing. Live game data sets the `0.6×` tier on both the Strand and Prismatic versions.
- **Phantom Surge:** the data uses `0.9×` from Destiny Data Compendium. Live game data sets no tier for it, which would be `1.0×`.
- Measure a fixed perk energy gain in PvE and compare it with a known melee at the same Melee stat, for example Combination Blow (`1.0×`).

## OQ-17: Shatter Grenade cooldown with Bleak Watcher

- Live game data gives Shatter Grenade the `0.625×` chunk scalar with Bleak Watcher but no cooldown change, so the data keeps `105.4 s`. Destiny Data Compendium says every Stasis grenade takes Glacier Grenade's `175.7 s`.
- Quick check: a Stasis Warlock with Bleak Watcher and Shatter Grenade at 0 Grenade stat. `95.8 s` confirms the data and `159.7 s` confirms the Compendium.

## Settled

Question numbers are not reused.

- **OQ-2 (Chaos Accelerant):** `1.154×` recharge as a multiplier on Magnetic, Suppressor, Void Spike, and Void Wall. Now in `grenade.json`.
- **OQ-3 (Shatter Grenade):** `105.4 s` and `0.875×`.
- **OQ-4 (Unbreakable):** `219.6 s` and `0.5×` (`0.4×` Prismatic PvP). Thermite Grenade is exempt on Prismatic.
- **OQ-8 (Scatter Grenade):** `0.625×` since Update 9.7.0.
- **OQ-9 (Bleak Watcher):** Duskfield and Coldsnap on Stasis and Healing on Prismatic use `175.7 s`. Vortex is already longer. Shatter moved to [OQ-17](#oq-17-shatter-grenade-cooldown-with-bleak-watcher).
- **OQ-11 (Bastion in PvP):** `142.7 s` Towering, `108.0 s` Rally, and `0.5×` for Rally. The `100 s` / `80 s` in Destiny Data Compendium apply with Arbor Warden equipped.
- **OQ-12 (part):** Per Audacia's `+15` Mobility and `8.5 m/s` sprint floor, and the `8.6 m/s` Hunter sprint speed ([Update 9.1.5](https://www.bungie.net/7/en/News/Article/destiny_update_9_1_5)).
