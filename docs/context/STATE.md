# Current Project State

_Last updated: 2027-01-02_

## v2.0.0 launch status

- The editor, the partner reference and all v2 code are live from `master`. **v2 data has not been
  published yet:** `versions/2/` does not exist and `update.json` still reports `1.9`. The first
  **Publish** (`build-data.yml`) will create v2.0.0 and date the pending `CHANGELOGS.md` entry.
- v2.0.0 launches with a short list of documented limits. See
  [DECISIONS.md](DECISIONS.md#12-v200-launches-with-documented-limits) and the README's
  **Known limits** section. Keep that section in sync with [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
- The old `database-clarity.github.io/Character-Stats` URLs redirect to
  `character-stats.d2clarity.com` without a CORS header, so browser apps cannot use them.
  D2ArmorPicker still requests them (v1.9). DIM removed its v1 character stats in November 2026.
- Translations contain no v2 text yet. v2 launches in English, and consumers fall back to
  `locale/en.json` for blank or missing strings.

## Data audit before the v2.0.0 launch (2026-12-30)

- Every ability, override, stat curve, and movement source was checked against current live game data,
  the Bungie Manifest, patch notes, Destiny Data Compendium, and community testing.
- Corrected: Slicewire Grenade, Scatter Grenade's chunk scalar, Arcane Needle, active Super
  regeneration for all Supers, and the Arbor Warden, Hoarfrost, Unbreakable, and Bleak Watcher rules.
- Added: Chaos Accelerant and Drengr's Lash (Prismatic).
- Second pass (branch `data/game-files-second-pass`), with live game data as the source of truth: settled every question that was waiting
  for an in-game test. What is left is in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md).
  - Format: `PVPCooldownScalar`, rules that depend on another override, additive regeneration
    bonuses, extra charges, and Grapple's boss bonus. The editor, the
    calculators and the partner reference support them.
  - Data: Crucible recharge penalties, Eye of Another World, Starfire Protocol, every passive extra
    charge, Arbor Warden with Bastion, Threaded Spike, Phantom Surge, and the PvP Class overshield.
  - Third comparison with live game data (2027-01-01): the Super stat counts twice on hits, `ActiveRegenScalar` of
    roaming Supers is `2.289` / `0.916`, `HoldJumpHeightMin` is `1.899–3.018 m`, and large ammo bricks are PvE only.
  - `Movement.Weapons` has what the readied weapon does by itself: walk penalties in hand and while aiming (by Handling) and
    lower jumps (by Mobility). Unknown Handling gives a range, and aiming is only a penalty, never a speed. Sleeper Simulant and One Thousand
    Voices are back as `WhileHeld` sources. Prismatic Supers' `0.9×` from Orbs and perks in PvP is `EnergyGainMultiplier`.
  - This replaces the unmerged `data/passive-regen-overrides` branch.

## Recent merged milestones on `master`

- **PR #30** (`f10187a`) — Updated stat curves, Super PvP fields, and movement values from live game data.
- **PR #31** (`98a8e86`, branch `data/overnight-verified-audit-fixes`) — Verified overnight audit fixes across abilities, overrides, stats, movement, and locale:
  - Applied Q1–Q12 audit decisions (movement hidden Mobility stat points, Health cubic above 100, Super active regen scalars, PvE/PvP ability fields, Class overshield DR 25% PvE / 50% PvP).
  - Removed movement ADS penalty data, rules, calculator logic, and preview controls (`0b8d714`).
  - Removed `OverweightMultiplier` and weapon-stat-dependent hip-fire movement sources (`d3f85d6`).
- **PR #34** (`4c8e021`, branch `movement/jump-height-and-passive-scope`) — Published `TapJumpHeight`, `HoldJumpHeightMin`, `HoldJumpHeightMax`, `JumpHeightMultiplier`, and `movementJumpHeight` with frame-rate range notes in locale and editor preview; restricted Movement sources to passive `Always` / `WhileHeld` (14 verified sources; removed all conditional procs and Sword guarding).

## Editor UI/UX redesign, Round 1 (merged, PR #40)

- Zero-jump shell (fixed top bar, validation/recovery chip
  with F8, fixed manifest status, top-anchored dialogs), one pane geometry per width class (docked
  context from 1024px, sheet below), "empty means unset" value editing with the core
  `fallbackTo` metadata, and row tables for every `objectArray` (Rules, Movement Effects).
  Headless-Chromium probes measured 0px layout shift at 1440×900, 1024×768, 820×1180 and 390×844
  (touch).
- Still open: the real-device keyboard checklist on iOS Safari and Android Chrome (emulation cannot
  show the on-screen keyboard), plus the Round 2 additions to it (the 320px bottom bar, the More
  sheet above the keyboard, the combobox sheet search with a hardware keyboard).

## Editor UI/UX redesign, Round 2 (merged, PR #40)

- Round-1 fixes: combobox Backspace only
  edits the filter (`selectorKeyAction`), row tables keyed by identity (`rowKeys`) with a per-cell
  draft map and an always-visible Undo, Revert-rule fallback (`savedRowMatch`), the five-slot phone
  bottom bar with a top-anchored More sheet, transposed/stacked rule cells that keep 12-digit values
  whole at 320px, two-line column headers, selector widths from stored names, one action slot per
  optional list, quiet disabled slots, form fields stacked below 480px, wrapping single-line text.
- Tokens consolidated (six surfaces, three lines, three text levels, strict colour roles, no raw
  hex outside `:root`), flat Prismatic marker, neutral deltas at value precision (`formatDelta`).
- Curve card: commit-on-Enter/Tab/blur boundaries with interpolated shrink and hold-point grow
  (session-only verify notes), compact segment rows and automatic saved overlay (the View popover
  and typed-x readout were reworked in PRs #42 and #43, below). Lists: 28px rows without
  hashes, one-row group headers, ‹ › item stepping at every width, group member table. Movement context: posture × direction
  matrix, visible cap notes, WhileHeld radios with None. Review → Save handoff with a prefilled
  public-safe message. `{{` autocomplete. Movement checks use registry metadata (`isMovementView`).
  Shortcut sheet (`?`). `scripts/editor-probe.mjs` checks V2 (Changes stays 0) and V1 at six
  viewports.

## Editor curve layout and polish, Rounds 1–3 (merged, PRs #42 and #43)

- Supersedes the Round 2 View popover and
  typed-x bullets above.
- Curve card: one `.plot-bar` under the plot (typed `x → y` probe on fine pointers / slider on
  coarse, series toggles with a reserved **Saved (identical)** slot, Reset zoom · View ▾ · Enlarge),
  the View settings as an anchored drawer that never reflows the card, a 200px default plot height,
  a sticky plot column beside the edit column from a 760px card (static below a 600px viewport
  height), segment rows under one column header with inline **Split** / **×** (a **⋯** menu on
  phones), **Round** in the format toolbar and a **JSON** toggle on the status line.
- Pages: `LongPage` outline highlight is a scroll-position spy (`outlineSpy.ts`, shared-row ties
  resolve to the first entry, closed sheets measured at their summary), a single Collapse/Expand
  toggle, changed dots, **Curves** / **Values** captions only for exactly two runs. Fields pages
  gather consecutive top-level scalars into two-column **Values** sheets (`fieldBlocks.ts`).
  Movement › Rules hides its header band while the Speed preview is docked.
- Collections: desktop auto-selection with per-collection memory, neighbour selection after a
  removal, clean empty states. Rule tables are two-band cards (**When** selectors, per-row
  PvE/PvP headers) with _Any &lt;label&gt;_ optional choices.
- Context and text: cooldown context as a **Base | With | Δ s** table with a neutral 20px computed
  value on an accent rule; Movement Δ heading only while a source is active, blank exact-zero
  deltas, **Pieces n / required**; Text keeps its controls in a sticky header, captions the preview,
  highlights unresolved placeholders and offers **Preview with …**; **{{ }} Insert** picker.
- `scripts/editor-probe.mjs` checks the plot bar and View drawer for clipping.

## Pre-v2 schema and movement overhaul

- Merged in PR #37. Includes ordered override rules, activity leaves, and the shared
  `Abilities` key. Exotic overrides and movement sources use the current Exotic item hash and
  also match older item versions and the intrinsic plug. Icefall Mantle and Mask of Bakris resolve the equipped Super
  when a Prismatic class ability is selected.
- Movement separates standing and crouched forward, backward, and sideways speed, with a
  separate sprint calculation. Per Audacia's passive four-piece bonus uses a set identity,
  a perk hash, and an equipped-piece threshold.
- The editor and partner reference use the same calculators. Consumer contracts are generated
  from the registries. See [DECISIONS.md](DECISIONS.md) and [MECHANICS_SPEC.md](MECHANICS_SPEC.md).
- The partner reference (`src/reference/`) was rebuilt in PR #39 as a stat-tooltip reference modeled on DIM's v1
  Clarity tooltip: one compact tooltip per stat (six armor stats plus hidden Mobility) for an
  editable loadout. It replaces the earlier explorer, sandbox, build-pattern, and partner-spec
  views.
- Round 2 of the reference (also PR #39) fixes the review's data
  and display bugs (shared epsilon rounding, effective Super regen base, no-op overrides shown
  muted, no gold or untagged rows for the other activity), moves ability names into the card
  header, compacts Health, Class, Weapons, and Mobility, merges the deck's override and
  movement lists into one Modifiers grid, and adds a legend card, a docked phone stat bar, a
  custom stat slider, and a popover-to-grid spotlight.
- Redesign v2 of the reference (PR #41) trades compactness for
  clarity. PvE and PvP values show together (one row when they agree, a badged pair when not)
  and the activity switch is gone. Cards are wider and as tall as their content, with no
  reserved rows. The Enhanced section appears only above 100 or in the +10 preview. Health
  lists Base Shields explicitly. Abilities, overrides, movement sources, and weapons carry
  Manifest icons. Six example weapons can be equipped and readied, and held-weapon sources and
  paired perks resolve from them automatically, shown as two-item combos. A **Summary text**
  toggle shows each stat's locale text filled in for the loadout. This supersedes the Round 2
  rules about muting the other activity and reserving line counts.
- Redesign v3 of the reference (PR #48) makes each card explain itself. The locale text opens
  the card and its toggle is gone. PvE and PvP are two fixed columns instead of badged row
  pairs. Every calculated value has its breakdown under it, with overrides highlighted in the
  place where they apply, and `ChunkEnergyScalar` is a named step of Chunk Energy Gain. Names
  come from the registry labels and open a note with an explanation and the data path. The ±10
  columns became optional rows. Text is larger and no longer faded.
- Round 4 of the reference (branch `feat/reference-v4`): every tooltip is one short column that
  fits a phone, a clicked tooltip docks beside the loadout, the full grid is collapsed by default, overrides and gear show what they change
  on hover, and Compare ±10 is a side-by-side table. Edit mode was rebuilt: every line can be
  renamed, explained, reformatted, hidden, and dragged into order. Both editors share one text
  box that shows placeholders as named values.
- All 48 English strings were checked against live game data. MIDA Multi-Tool, Lightweight, MIDA
  Synergy, and Radiant Dance Machines now mention backward speed, and Health says its damage
  resistance does not apply to hits to the head. No entry was retired. The wording then went back
  to the owner's own style: compact `30|50|60 … with 1|2|3` lists, no `+` on positive stats.
- Pull requests can be tried before merging (`npm run build:preview`, `wrangler.jsonc`).
  Connecting the repository to Workers Builds is a one-time step in the Cloudflare dashboard.
- Crowdin strings get generated notes for translators (`npm run crowdin:context`), written by the
  upload workflow. It has not run against the live project yet.
