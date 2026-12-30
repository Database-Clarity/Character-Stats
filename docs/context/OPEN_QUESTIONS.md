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

## OQ-2: `Chaos Accelerant` Handheld Supernova passive regen (`2321824285`)

- Compendium lists `1.154×` passive Grenade Regeneration Speed (Clarity lists `15%`) while Magnetic, Suppressor, Void Spike, or Void Wall is equipped. The paused branch models this as multiplicative `Scalar: 0.8665511265` (`1 / 1.154`).
- **Needs confirmation:** Time Magnetic Grenade on Void Warlock with Chaos Accelerant at **0 Grenade** (`119.35 s` if multiplicative `1.154×`, vs `137.73 s` baseline) and **100 Grenade** (`43.40 s` if multiplicative `1.154×`, vs `50.08 s` baseline) to confirm it is truly multiplicative rather than additive.

---

## OQ-3: `Shatter Grenade` (`1399218`) `ChunkEnergyScalar`

- Added in Update 9.7.0 (Monument of Triumph); `BaseCooldown: 105.4` matches the 105.4s tier, while `ChunkEnergyScalar: 0.875` in `sources/stats/grenade.json` is provisional.
- **Needs confirmation:** Verify chunk energy return in-game (e.g., Demolitionist / Innervation) against `0.875×` vs `1.0×`.

---

## OQ-4: Unbreakable cooldown and Prismatic grenade chunk scalars

- The Void and Prismatic overrides model a `219.6 s` base cooldown. Destiny Data Compendium and Clarity list `152 s`.
- The Prismatic override applies `0.5×` PvE and `0.4×` PvP chunk scalars to all grenades. Time the passive cooldown with Suppressor Grenade on Void and a non-Void grenade on Prismatic. Measure perk energy on the Prismatic grenade in both activities under fixed stats and conditions.

---

## OQ-5: `Class` stat `PVPOvershieldDamageResistance` (`50%`)

- The `50%` PvP value (20 effective overshield HP at 200 Class) comes from Destiny Data Compendium. Verify it independently with controlled damage in a private Crucible match.

---

## OQ-6: `Arbor Warden` (`2445247031`) stacking behavior

- The model uses cooldown multipliers for `70 s` Towering and `38 s` Rally Barricades. A `70 s` class-slot replacement is another candidate. Destiny Data Compendium lists `38 s` for Rally.
- Time Towering, Rally, and Thruster with Arbor Warden. Repeat the Barricade tests with Bastion equipped in PvP to distinguish a fixed slot replacement from multiplicative stacking.

---

## OQ-7: Schema versioning before publishing v2 to consumers

- `defaultConfig.schemaVersion` in `src/core/config.ts` is currently `2.0.0`.
- The approved rules, activity values, and intrinsic identities are in the pre-release v2 contract. Confirm the published baseline before versioning subsequent changes.

## OQ-8: Scatter Grenade perk energy

- The current chunk scalar is `0.75×`. Bungie reduced Scatter Grenade's perk energy gain by 12.5% in [Update 9.7.0](https://www.bungie.net/7/en-us/News/Article/destiny_update_9_7_0). The patch wording leaves `0.625×` as a candidate.
- Measure a fixed perk energy gain and compare it with a known grenade in the same activity, with fixed Grenade stat and loadout.

## OQ-9: Bleak Watcher cooldown coverage

- Check the Stasis cooldown replacement for Duskfield and Shatter Grenades and the Prismatic replacement for Healing and Vortex Grenades. Time each with and without Bleak Watcher at the same Grenade stat and account for the Warlock grenade regen bonus.

## OQ-10: Global Crucible passive cooldown penalties

- Candidate passive regen multipliers in Crucible are `0.8×` for Grenade, Melee, and Class with a further `0.85×` on Prismatic, and `0.75×` for Super with a further `0.95×` on Prismatic. Per-ability `BaseCooldown.pvp` currently excludes these mode-wide penalties.
- Compare equivalent builds in PvE and a private Crucible match, holding stats and equipment fixed. Test both a standalone subclass and Prismatic.
- Quickest check: a Solar Warlock's Fusion Grenade at 0 Grenade stat, with nothing else affecting grenade energy. PvE is `95.8 s`. The `0.8×` candidate gives `119.8 s` in a private match.
- Not a launch blocker: v2.0.0 documents this in the README's **Known limits** section, which also asks for testers.

## OQ-11: Bastion PvP cooldown and Rally chunk override

- The model gives `142.7 s` Towering and `108 s` Rally base cooldowns in PvP before mode-wide scaling. Destiny Data Compendium lists `100 s` and `80 s`, respectively.
- Time both Barricades with Bastion in a private Crucible match and account for the mode's passive regen. Verify the provisional `0.5×` Rally chunk override with a fixed energy source.

## OQ-12: Movement follow-up

- **Per Audacia:** independently verify the modeled `+15` Mobility and `8.5 m/s` sprint floor with four equipped pieces.
- **Hunter sprint:** the model uses `8.6 m/s`. Recheck the unmodified Hunter sprint baseline in-game before revisiting the value.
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
- Measure Grapple melee damage against a boss at Grenade 100, 150, and 200 to learn whether the bonus scales linearly from 101 to 200. Then add it as a stat field (with its own locale placeholder) instead of prose, and drop the locale lookup in `src/reference/tooltip.ts`.
