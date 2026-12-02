# Open Questions & Verification Backlog

Tracks unresolved mechanics questions, conflicting community reports, and provisional values that need in-game confirmation. Move items to [DECISIONS.md](DECISIONS.md) / [MECHANICS_SPEC.md](MECHANICS_SPEC.md) once settled.

---

## OQ-1 [BLOCKING `data/passive-regen-overrides`]: Does `AdditionalBaseRegenRate` scale with `EnergyGainScalar`?

### The conflict
Two independent community sources disagree on how additive base regeneration bonuses behave in Edge of Fate / Armor 3.0, and the runtime consumer for additive regen slots has not been traced directly in code:

- **Evidence FOR `EnergyGainScalar` scaling (`A * EnergyGainScalar[stat]`, `0.4` at 0 → `0.9` at 100):**
  - Community *"D2 Ability Cooldowns and Factors"* sheet (*Regen Effects* / *Armor 3.0 Stat Info* tabs) lists effective values at stat 0 / 100 equal to `raw * 0.4` and `raw * 0.9`:
    - Spark of Recharge (`4.0` raw) → `160%` / `360%`
    - Flow State (`2.0` raw) → `80%` / `180%`
    - Starfire Protocol (`0.2` raw) → `8%` / `18%`
  - Clarity updated **Eye of Another World** (`0.5` raw in live game data / Compendium) in July 2026 to **`45%`**, which matches `50% * 0.90 = 45%` at 100 stat.
- **Evidence AGAINST `EnergyGainScalar` scaling (unscaled `m + A`):**
  - Community testing reported that **Starfire Protocol** recharges Fusion Grenades **`~20%` faster at 0 stat** and **`~7%` faster at 100 stat**, which matches unscaled `m + 0.20` almost exactly (`1.20 / 1.00 = +20.0%` at 0; `2.95 / 2.75 = +7.27%` at 100).
  - Structurally in live game data, **Eye of Another World** uses the shared additive regen buff (`+0.5`, same family as Spark of Recharge / Flow State), whereas **Starfire Protocol** does not spawn that buff — it toggles a Fusion Grenade ability key directly. So it is also possible that Starfire and Eye of Another World behave differently from each other.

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

- Compendium lists `1.154×` passive Grenade Regeneration Speed (Clarity lists `15%`) while Magnetic, Suppressor, Void Spike, or Void Wall is equipped. Currently modeled as multiplicative `Scalar: 0.8665511265` (`1 / 1.154`).
- **Needs confirmation:** Time Magnetic Grenade on Void Warlock with Chaos Accelerant at **0 Grenade** (`119.35 s` if multiplicative `1.154×`, vs `137.73 s` baseline) and **100 Grenade** (`43.40 s` if multiplicative `1.154×`, vs `50.08 s` baseline) to confirm it is truly multiplicative rather than additive.

---

## OQ-3: `Shatter Grenade` (`1399218`) `ChunkEnergyScalar`

- Added in Update 9.7.0 (Monument of Triumph); `BaseCooldown: 105.4` matches the 105.4s tier, while `ChunkEnergyScalar: 0.875` in `sources/stats/grenade.json` is provisional.
- **Needs confirmation:** Verify chunk energy return in-game (e.g., Demolitionist / Innervation) against `0.875×` vs `1.0×`.

---

## OQ-4: `Unbreakable - Prismatic Aspect` (`1262901521`) non-Void grenade chunk scalars

- `sources/stats/grenade.json` currently applies `ChunkEnergyOverride: [0.5]` / `PVPChunkEnergyOverride: [0.4]` across all grenades (`Requirements: [0]`).
- **Needs confirmation:** Verify in-game whether non-Void Prismatic grenades also inherit the `0.5×` PvE / `0.4×` PvP chunk scalar when Unbreakable is equipped.

---

## OQ-5: `Class` stat `PVPOvershieldDamageResistance` (`50%`)

- `sources/stats/class.json` sets `PVPOvershieldDamageResistance: 50` (20 eHP at 200 Class) based on Compendium in-game PvP testing (`PVEOvershieldDamageResistance: 25` is verified directly from live game data).
- **Needs confirmation:** Re-verify in private Crucible match if Class overshield PvP DR changes in future sandbox updates.

---

## OQ-6: `Arbor Warden` (`2445247031`) stacking behavior

- Currently modeled in `sources/stats/class.json` as multiplicative `Scalar` (`0.6910167818` on Towering Barricade → `70 s`, `0.6896551724` on Rally Barricade → `38 s`).
- **Needs confirmation:** Verify whether Arbor Warden stacks multiplicatively with PvP Bastion (`PVPScalar`) or overrides to a fixed base cooldown (`70 s` / `38 s`) like Icefall Mantle.

---

## OQ-7: Schema versioning before publishing v2 to consumers

- `defaultConfig.schemaVersion` in `src/core/config.ts` is currently `2.0.0`.
- When publishing `AdditionalBaseRegenRate` and the Exotic intrinsic plug hash migration to `versions/2/`, confirm whether `2.0.0` is still pre-release (keep `2.0.0`) or if partners already consume `2.0.0` (bump minor/major appropriately).
