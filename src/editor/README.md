# Web editor

Run `npm run dev`, open the URL Vite prints, and choose **Use local dev data**. The
local source reads repository JSON through Vite raw imports; it never writes to
these files. Local edits can be reviewed/discarded, but Save and Publish are disabled.
The local button and data imports are excluded from production builds. No Vite
middleware or configuration changes are needed.

## Structure and flow

- `App` mounts the manifest provider and one `EditorProvider`. The compact shell
  provides stat navigation (one roving Tab stop), validation, quick jump (Ctrl/Command+K), semantic change counts,
  previous/next change (Alt+Up/Down), previous/next issue (Shift+F8/F8), Save, Publish, and sign-out.
  The top bar is a fixed-track grid: `primary-actions` (Jump, the `ValidationStatus` chip, the
  fused `‹ Changes N ›` chip, Save) and the toolbar (Publish, `ManifestStatusBadge`, ☰). In layout
  class S (`compactShell`) the 44px top bar keeps only the brand (logo, **Clarity** and a
  `.brand-source` badge: _Local dev_ or the repository's short name) and the manifest badge (glyph
  and word, the same fixed 92px button as on desktop), and App renders
  `.bottom-bar` instead: five equal two-line slots (Jump, `ValidationStatus variant="slot"`,
  Changes, Save, More), `repeat(5, minmax(0, 1fr))`, hidden while a field you type in has focus
  (not a select or a read-only selector, which raise no keyboard). **More**
  opens `MoreSheet` (a `Modal` sheet: Publish with its reason as text, manifest state and
  refresh, previous/next change, Recovery, shortcuts, source and file path, exit). The Issues panel
  and `PendingChanges` carry their own Previous/Next. `ShortcutsDialog` (`?`, the ☰ menu, the
  sidebar footer link and More) lists `SHORTCUTS`. `ReasonButton` keeps Save and
  Publish `aria-disabled` with their reason in a click/tap popover instead of a tooltip.
  `useVisualViewport` publishes `--vv-h`/`--vv-top`, which size the shell and sheets on iOS (the
  viewport meta sets `interactive-widget=resizes-content` for Android).
  Validation issues offer **Go to**: `issueTarget` in `state/editing.ts` maps core issue paths
  to a stat/tab/item/field target, and navigation falls back to the closest rendered
  ancestor `data-field` when the path points inside a control.
  `issueLocationLabel` and `fieldLabel` in `state/locationLabels.ts` turn those paths into
  readable registry labels (`Grenade › Abilities › Flux Grenade › Name`) for the issue list
  and the Changes dock.
  `RepositoryMenu` (the ☰ account menu at the right of the top bar: the data source as its first
  line, Recovery, Keyboard shortcuts and Sign out) and `ValidationStatus`
  (`ValidationPanel.tsx`: the fixed-width chip, its pinned overlay list and the recovery notice/error) are
  separate components; `navigableIssues` is the F8 order. `App`'s keyboard/wheel listeners register once and read the latest
  state through a ref.
  Clicked editor selections are recorded in browser history; Back/Forward restores
  the stat, tab, group, or item selection without changing working values. Wheel
  selection bursts are committed after five seconds of inactivity.
- `data/` loads original file text and the Git branch head; `github/client.ts` is
  the REST boundary. A load racing a branch update is rejected.
- `state/store.tsx` holds originals, working values, legacy unparsed drafts, and
  **isolated item drafts** keyed by file/collection. Item drafts survive navigation
  and saves but never enter source serialization, validation, or pending changes
  until explicitly added. Discarding a source clears its corresponding drafts.
  Core validation and serialization remain authoritative.
- `state/views.ts` has `isMovementView(spec)`: the Movement view is the spec owning a
  `movementClass`-role collection (registry metadata, never a name comparison).
- `state/holdNotes.ts` is a session-only store (`useSyncExternalStore`) of curve hold points to
  verify; notes never enter data, recovery or export, and `CurveEditor` drops a note once its point
  is edited away.
- `state/paths.ts` holds the source path constants (`MOVEMENT_FILE`, `LOCALE_FILE`, `STATS_DIR`)
  and `statFilePath`, which finds a stat's file; use them instead of path literals.
- `state/editing.ts` contains tested pure helpers: identity-based change targets,
  cyclic change navigation (including shared locale consumers), spec-based draft defaults,
  dependent numeric-array resizing and ordered rule edits.
- `StatView` renders registered fields and collection tabs without per-stat form
  wiring. `FieldInput` handles all field kinds; numeric arrays have individual
  controls, not JSON textareas. `EntityForm` groups fields from their spec.
  Enums use described selects, objects use collapsible nested forms, and object
  arrays use reorderable/removable spec-driven rows. Nested field paths flow into
  modified markers, validation and Go-to targets. Structural array changes revert
  at the parent; edits to rows with unchanged identities are tracked by slot and field. Unpublished
  fields retain their controls and show an inline unpublished tag rendered by `FieldName` from `spec.published === false`.
- `EntityList` owns the three-pane collection layout, pinned draft row, sorted
  source/deleted rows, and per-item actions. Rows show the icon and full wrapping name. The type appears below the name outside ability groups. Group headers have **Edit** placed beside it (a sibling of `<details>`), and
  `AbilityGroupEditor` lists members as rows (full source name, type, Open). `ItemEditorPane` shows
  ‹ › at every width (`onStep`, also Alt+PageUp/PageDown), keeping the focused field's offset. Hash edits keep the selected item and
  focus stable across identity changes. `ItemMenu` is a keyboard-operable menu
  portaled outside scrolling panes, so it cannot be clipped by list boundaries; its row
  triggers stay faintly visible until hover, focus or selection. Item rows, and in grouped lists the group headers and Edit group buttons, are one roving Tab stop via `rovingIndex` (`components/navigationShortcuts.ts`); the row menu opens with Shift+F10, the Menu key or Right Arrow and is off the Tab order. The list and the stat sidebar carry a visually hidden "Use arrow keys to move" hint through `aria-describedby`.
  Context is docked from 1024px up (`useDockedContext`, `DOCKED_CONTEXT_QUERY`). Below that the
  editor header shows its summary (`CooldownContextSummary` / `MovementSummary`, fed by the
  same lifted state as the panel: `useCooldownContextState`, `useMovementScenario`) and the summary
  opens the panel as a sheet anchored to the visual viewport. In layout class S the list and the
  editor take turns in one column: selecting an item or group shows its editor, and **‹ List** (or
  browser Back) returns to the list. `EntityRows` freezes list placement (`listPlacement`): an edit never
  regroups or re-sorts a row; `stalePlacement` drives the row marker and the footer's **Regroup**.
  The reserved list footer holds the count, Undo after a delete, and Regroup. Draft **Discard**
  confirms only when the draft differs from its initial value; item **Revert changes** confirms when more than
  one field changed or the item is unsaved. Quick jump and phone selection focus the item
  heading; **+** focuses the new draft's first field. **Undo delete** restores the entry
  with its last working values and selects it.
  Outside layout class S, a collection that appears with nothing selected opens an item once per
  visit (`pickAutoSelectKey` in `navigationShortcuts.ts`): the one last selected in that stat and
  collection (a module-level memory), else the first listed item. It navigates with `'sync'`, so
  it adds no history entry, and it stays away while a filter, draft or group edit is active.
  Removing an item selects its neighbour (`neighbourAfterRemoval`: next, else previous).
  `ItemEditorPane` has three clean empty states: an empty collection (_No … yet_, named with
  `collectionLabel`, with **+ Blank** / **+ Manifest** labelled like the list header's buttons), a
  filter without matches (**Clear filter**), and nothing selected (keyboard hints).
- `FieldInput` pairs each label with help and only renders visible metadata when needed.
  Unmodified fields show the source key when distinct and optionality where applicable.
  Warnings, errors, numeric drafts and saved values replace that text. Narrow forms stack
  controls below labels. The manifest identity wraps below the hash input at 370px or less.
  Activity values (`activityValue`) render as one PvE/PvP row. Every `objectArray` renders as a
  `RowTable` laid out by `rowLayout(entity)` (selector line, activity matrix transposed by a container
  query in narrow panes with the PvE | PvP labels once in the sticky header, stacked below 346px on
  touch, array lines). Each row is a card of two bands: what it matches (the selector line on a
  raised strip, led by a muted **When** when the selectors come from a match object) and what it sets
  (an activity matrix with its own PvE/PvP column names directly above the cells). Optional
  selectors and enums offer an empty _Any &lt;label&gt;_ choice, or the field's `unsetLabel` with the
  label named in front of the control. `visibleLayout` narrows the layout per row: `rare` fields
  show only on rows that hold a value, or on every row while **More fields** is pressed, so column
  counts (`data-cols`) and transposition thresholds are per row. Rows are keyed by identity (`rowKeys`: a `WeakMap` that carries a row's key to
  its replacement on edit and survives insert, move, remove, restore and duplicate), so a cell draft
  never moves to another row. Cells report drafts to a per-cell map (`tableStatus.ts`:
  `withDraft`, `firstDraft`, `tableStatus` priority focused draft → any draft → undo → first issue);
  Undo has its own slot. `savedRowMatch` (in `state/editing.ts`) falls back to the saved row at the
  same index when a row's identity was edited, and Revert names what it restores. The row index
  (**1 ▾**) is the row's single menu. Selector flex bases grow with the stored name (`--sel-ch`) and
  the line wraps, so long names are never cut off. Selectors over closed sets use `SelectorCombobox` with choices
  from `selectorOptions` (`itemRef`: this stat's abilities, registered Supers, the stat's other
  overrides, `subclassOptions`);
  its keys go through the pure `selectorKeyAction` (`selectorKeys.ts`): Backspace/Delete only edit
  the filter, Enter/option/blur commit, Escape restores, typed text without a match never commits
  "Any", and the touch sheet search reuses the same handler. With a coarse pointer the box is
  read-only with a chevron and opens a sheet on `click`. Never open one on `pointerdown`: the
  release of the same tap lands on the option that appeared under the finger and picks it, and a
  scroll that starts on the box opens it too. The sheet opens at the current choice, and its search
  field waits for a tap so the keyboard stays closed. Drafts belong to the value they were
  typed over and are cleared from the table status on unmount.
  `valueState.ts` is the tested state table: `commitNumeric` (never `Number('')`), `leafState`
  (placeholder, clear slot and inherited value from `required`/`fallbackTo`; an inherited value is
  the bare number and `NumberInput` shows `=` in the reserved clear slot), `numericInputMode`
  and the optional-array removal rules. `NumberInput` never steps an empty optional input without
  an inherited value. Single-line strings render as wrapping `AutoResizeTextarea`s (Enter blocked),
  so every character stays visible. `StatusText` (EditorPrimitives) is the one-line meta/status
  text: an issue becomes a button whose popover shows the full message. `Segmented` renders 2–4 choices as native radios beside a
  `<select>` fallback; a container query (buckets from `segmentedFit`) shows the one that fits. `ReferenceArrayInput` shows identity
  chips for item arrays. Pending Changes isolates activity leaves, and the Save
  dialog uses the rule identity and nested field labels to describe conflicts.
- `CurveEditor` uses core expansion/validation; converting Values to Segments
  preserves every expanded value exactly and verifies equality before applying. Saved samples
  always feed the plot (the y-axis is the union of working and saved); the overlay is drawn once
  the curve differs, with a **Saved** toggle that reads **Saved (identical)** while nothing changed.
  From a 760px card (`.curve-layout` container) the plot column sits beside the edit column (format
  toolbar with **Segments | Values** and, for segments, **Round**; `SegmentList`; status line;
  **JSON** toggle) and is sticky while the segment list scrolls; below a 600px viewport height it
  stays static, and narrower cards stack the plot above the edit column. `SegmentList` renders one
  column header (#, Type, Stat range, Value / expression) over compact `SegmentRow`s that align the
  stat range with its endpoint values, with **Split** and **×** inline; a narrow (phone) edit
  column swaps them for one **⋯** menu. **Add segment** appears for uncovered ranges. Contiguous segments share one boundary edited through `BoundaryInput`, which commits
  only on Enter, Tab or blur (`boundaryDraft`), reports its draft x as a ghost line and its error to
  the reserved status line. `curveBoundaries.ts` holds the tested rules: `boundaryLimits` by
  neighbour type, `moveBoundary`/`moveStart` (Linear shrink interpolates on the existing line,
  Linear grow appends a hold point reported as a verify note), `removeSegment` (range goes to the
  previous segment, or the next for the first) and `segmentsSorted`/`sortSegments` (never on load).
  `convertCurve` reuses the previous or saved curve, with its rounding, when it expands to the
  same values, so switching back without edits leaves no change.
  `CurvePlot` is an SVG plot (200px default inline height, `INLINE_DEFAULT_HEIGHT`) with x/y
  crosshair, saved overlay (with hover delta), drag-to-zoom on the X-axis and a ghost line for
  boundary drafts. One `.plot-bar` under it holds, in reserved slots, the probe (a typed
  `x [ 50 ] → y 3.000` readout on fine pointers, a 44px slider on coarse pointers, ←/→ scrub while
  the plot is focused), the series toggles (`aria-pressed`), and the actions **Reset zoom**,
  **View ▾** and **Enlarge**. **View ▾** opens an anchored drawer (`.plot-view-panel`, absolutely
  positioned under the bar's right edge, so opening it never reflows the card); the **Enlarge**
  modal offers the same controls (`curvePlotView.ts` holds the pure zoom/pan/squish/tick-adaptation
  helpers). Users can adjust X-axis width (25–100% to squish aspect ratio without distorting labels),
  plot height, X sub-range, Y-from-0 baseline, sample points, segment boundary markers, and
  (on fields declaring the editor-only `reciprocalLabel` hint, such as `CooldownScalars`) a
  `1/y` reciprocal view showing recharge rate. **Set as default** / **Clear default**
  persists preferred inline and enlarged view settings separately in `localStorage`
  (`clarity:plot-view:inline` / `clarity:plot-view:modal`) and syncs untouched plots. Segment
  controls and raw-domain values are structured inputs. Enhanced-only curves use
  the 100-200 domain, so the editor can set the base/zero-enhancement value at
  stat 100 while retaining the existing 101-200 values. The **JSON** toggle shows the stored curve
  read-only.
- `LocaleTextField` edits text through `TemplateEditor`, which the partner reference shares. It
  shows each `{{Key}}` as a block with the field's label and live value. Typing `{` or **+ Insert
  value** opens a searchable list; clicking a block replaces or removes it, and **Code** shows the
  raw text. The pure parts are `templateText.ts` and `src/core/placeholders.ts`
  (`placeholderOptions`, `parseTemplate`, `searchOptions`). The live preview highlights placeholders left unresolved
  (`splitUnresolvedPlaceholders`), and when the preview ability lacks their data the status line
  offers **Preview with …** the first ability that resolves them (`findMatchingPreviewAbility`).
  The preview heading carries a caption of what it is computed from (_· Towering Barricade · Class
  100_; the stat value only when `previewUsesStat`).
- `TextEditor` uses core locale rendering/placeholder validation and previews
  the base ability without applying overrides. Its stat slider and ability selector are the
  `LongPage` header, sticky above the entries; the preview abilities and the shared preview object
  are memoized, so each entry's memoized match search survives keystrokes and slider steps.
  `ContextPanel` looks up the cooldown curve's errors in the shared structural validation cache.
  The PvE/PvP activity selector controls both the selected ability's cooldown and the
  before/after results, shown as a **Base | With | Δ s** table. The selected ability's computed
  cooldown is a neutral 20px value marked by an accent left rule (computed data is never coloured
  as an edit). Each comparison passes the individual override to core, including
  unadded drafts, and filters on `appliedOverrides`. Selector controls pass the subclass and equipped Super context to core. **Also equipped**
  (`alsoEquipped`) adds a second override to both sides of each comparison, for rules that depend
  on another override.
- `EditorPrimitives` provides persisted collapsibles, changed-field framing,
  numeric sliders (`StatControl`, with an optional `help` ⓘ outside the label and a `className` for
  inline layouts such as `context-control`), and outlines: a 196–252px rail at 1280px and up,
  otherwise an **Outline ▾** popover portaled into the stat's tab-row slot (`TabRowSlotContext`).
  The outline highlight is a scroll-position spy (`outlineSpy.ts`): `activeOutline` picks the last
  section whose top is above the reading line (the last section at the end of the page), resolving
  sections that share a row to the first of them, and `outlineTop` measures a section inside a
  closed `<details>` at that disclosure's summary. Changed entries carry a dot. A single
  **Collapse all / Expand all** toggle (`toggleSectionsKeepingAnchor`) keeps the first visible
  section at its offset. Go-to navigation expands target ancestors, focuses and highlights fields.
- `StatView`'s `FieldsPage` lays out top-level fields with `fieldBlocks.ts`: curves render
  directly, grouped fields in their section, and each run of consecutive top-level number, integer
  or enum fields (`isSheetField`) becomes one collapsible two-column **Values** sheet in registry
  order (a lone scalar keeps its card). The outline shows **Curves** / **Values** captions only when
  the fields form exactly two runs (`outlineCaptioned`), so an all-curve page has none.
- `ManifestUI` uses only the public `manifest/` contract for status, identity
  lookup, icons, subclasses, and search. One search shows role-matched Suggested
  results followed by Other matches; disabled/unavailable manifest states explain
  why and allow creation of a blank draft. `ClassIcon` supplies accurate local
  class glyphs when a class definition has no icon URL. `QuickJump`
  searches registered stats/tabs and source item names/hashes. The UI still works without a manifest.
- `ContextPanel` derives its loadout selectors from the override rule spec
  (`contextSelectorFields`), not from the data, so its controls are constant per stat.
- Movement shows Rules plus Classes/Sources collections. The Rules tab lists the
  `Rules` object's fields directly with an outline, using the same `FieldsPage` as stat
  Fields tabs; its **Rules** header band (title and preview summary) is hidden while the Speed
  preview is docked, since the active tab already names the page. `MovementContext`
  reads cached structural validation before calling core `movementSpeed` and `movementJumpHeight`, keeping Mobility,
  Sprint, all standing and crouched directions, Tap jump, and the Hold jump range visible together. Class and activity
  are global settings; every row shows its signed delta against the same settings with no active
  optional sources. The **Δ vs no sources** heading appears only while a source is active, and an
  exactly-zero delta leaves its reserved line blank. Set sources show **Pieces n / required**, and
  a **Boosted** checkbox carries a screen-reader note naming how many items the boost needs. `Capped:` labels appear only on rows a cap limits, and source rows show readable activation labels; caps and calculation errors remain visible.
  Active sources retain their stack and boosted controls. Set sources expose an equipped piece count;
  selecting a WhileHeld source replaces the previous one, and unchecking it clears
  that selection without removing Always sources. Source rows always render their control
  slots (disabled until active), so ticking a source never grows its row. The summary and
  source selector stay together in one panel; below 1024px it is the sheet opened from the
  header summary, like Context on other stats.
  The stats render as Mobility/Sprint lines, a posture × direction table (`MOVEMENT_MATRIX`) and
  Tap/Hold jump lines; every value reserves a delta line formatted by `formatMovementDelta`
  (`formatDelta` in `previewData.ts`: value precision, `—` for equal, `≈ 0`, neutral colour; the
  movement line leaves an exactly equal value blank), and
  caps (`SPEED_CAP_LABELS`), notes and errors are visible text in a reserved note line. WhileHeld
  sources are radios with a **None** row; Always sources stay checkboxes.
  Rules, Classes, and Sources share the panel's open state and scenario. An invalid edit
  pauses the results while keeping the scenario available for when the data is fixed.
  In the sheet the preview scrolls as one pane and its close button stays in reach.
  Source RefType scopes lookups, icons, and hash pickers to items, item categories,
  or equipable item sets. The set's granted perk resolves in the sandbox-perk table.
  Collection manifest drafts infer RefType from the picked definition table.
  Movement Sources place AlsoMatches immediately after Hash and RefType.
- `PendingChanges` has Previous/Next change, the session's hold-point notes and, when the source
  is writable, **Save…**, which opens `SaveDialog` with `initialMessage` from `commitMessage`
  (stat and entity names only). `SaveDialog` uses a segmented method control and states why Save
  is unavailable as text.
- `PendingChanges` groups semantic changes by stat/tab/item/field and shows
  structured changes by activity, row identity, reference, or curve segment or index.
  Simple changes show wrapping **Before** and **After** values. Structured changes offer
  keyboard-accessible full details. It keeps stable per-file line diffs
  and confirmed file/all discard.
- `SaveDialog` serializes with core `serializeSource`; English JSON retains insertion
  order, four spaces, and trailing LF. A save uses one commit and an unforced ref
  update or a new branch + PR (the dialog shows the PR base, prefills a unique
  `editor/update-YYYYMMDD-HHMM` name and validates names with `github/refNames.ts`).
  `GitHubClient.checkTrackedFiles` compares only the `sources/` tree sha and the
  `locale/en.json` blob (non-recursive trees, so no truncation), and a rejected non-fast-forward
  ref update becomes a typed `StaleHeadError` that re-enters the retry loop (client errors are
  typed: `GitHubError` with readable `describeFailure` text, `StaleHeadError`,
  `BranchExistsError`, `NetworkError.maybeSaved`). If the branch head moves but `sources/**` and
  `locale/en.json` are unchanged, the stored head fast-forwards; otherwise the user can
  reload and merge, or cancel. The `rebase` action runs `state/merge.ts`: a pure three-way
  JSON-path merge per dirty file (base = old `originalValues`, ours = `values`, theirs = the
  reloaded file). Entity collections merge per entity using `identityKey` from the registry
  (`identityResolver`). Ordered overrides and rules merge by identity when their precedence
  can be determined. Overlapping row removals and edits require an array choice. Activity
  objects can merge their leaves independently. Arrays without registered identities and
  scalars merge as a whole value. Overlaps become
  `state.conflicts` (our value stays in `values` until resolved); the Save dialog lists them
  with `conflictLabel`, offers Keep mine / Take theirs (nothing preselected) and blocks Save
  until the `resolve-conflict` action has cleared them. `resolveConflict` applies against the
  current value: a path edited after the merge (`editedSinceMerge`) counts as resolved "mine".
  Conflict IDs are JSON-pointer-escaped paths. Unresolved `conflicts` and `mergedFiles` are
  stored in recovery snapshots (`encodeConflicts`/`decodeConflicts`, validated in
  `parseRecovery`; older snapshots lack the fields), so a restored session stays blocked.
  `saved` derives `originalValues` from
  the committed text, so edits made after the snapshot stay dirty. If the remote already holds
  our serialized files (a save whose response was lost), `alreadyOnRemote` lets the next Save
  adopt it. In PR mode a `BranchExistsError` triggers the same check against the existing
  branch (`existingBranchHead` in SaveDialog) and reuses it when it holds our files. A PR failure after commit is reported separately, and the editor switches to the
  saved branch.
- Local recovery uses IndexedDB with independent scopes for each GitHub owner/repository/branch
  and for Local (read-only dev); it never stores GitHub credentials. Each edit queues an
  asynchronous latest-state write, while the rolling history is debounced by 750 ms,
  capped at 30 snapshots, and retained for 7 days; pruning removes only snapshots beyond the
  newest 30 or older than 7 days. Startup offers restore, discard, or **Continue without
  restoring**, which marks the stored snapshot IDs as kept (`kept` in `useRecovery`): they are
  exempt from the 30-snapshot cap (`appendSnapshot`) and survive the post-save cleanup
  (`keptAfterSave`), expiring only by age; discard asks for confirmation here and in the
  Recovery dialog and stays enabled for unreadable data. The Recovery dialog (☰ repository menu) and React
  error-boundary fallback show timestamped snapshots with change counts and restore/export
  JSON/discard actions. Recovery data preserves the
  snapshot's original base head; a successful Save clears the session's autosaves for both the
  original and resulting branch scopes. If startup storage fails, **Continue without restoring** disables
  local recovery for the session; an alert and notice warn that recovery will not persist. Other IndexedDB errors, including quota failures, are surfaced, and the existing
  beforeunload warning remains. Signing out leaves local recovery intact and directs the user
  to Recovery (☰ menu) to discard it. An edit can still be lost if a crash occurs before its
  asynchronous transaction completes; snapshots are recovery, not backup or undo/redo history.
- `PublishDialog` dispatches `build-data.yml` on the saved branch and shows recent
  runs with their start time (`run-name` makes each run distinguishable). `master` builds
  data and deploys Pages; any other branch is an experimental build that commits generated
  data and a version bump to it, so Dispatch needs an explicit confirmation checkbox. Dispatch
  is also blocked by dirty files and unadded item drafts. Version selection is automatic; there is no manual schema-version
  input. Raising major/minor publishes `X.Y.0` even with identical consumer JSON as
  a feature alert; only identical pretty/minified outputs at the same major/minor
  are a no-op. Local dev mode cannot save or publish.

## Editor polish and assets

- Plots measure their container with `ResizeObserver` and render in CSS-pixel SVG
  coordinates, preserving tick text proportions. The hover label follows pointer
  coordinates independently of the nearest-value crosshair. `curveValueRange.ts`
  widens the value axis to round 1/2/2.5/5 × 10ⁿ ticks and labels the stat domain
  with integer ticks, so gridlines never show unrounded values.
- `FieldHelp` (in `EditorPrimitives`) is the field info button: a real button with a
  popover that opens on click, tap or keyboard, previews on mouse hover, and closes on
  Escape or an outside click. It shows the spec's editor-only `help`, falling back to
  `description`, and is safe inside `<summary>` headings. Help, validation messages and
  keyboard suggestion lists use `useAnchoredPopup` to stay visible outside scrolling panes.
- `textFormat.ts` holds count pluralization (`1 error`, `2 files`) and the display
  name for collection keys (all ability lists show as **Abilities**; Quick jump
  matches words in any order, including raw keys and alias hashes).
- `HashInput` is the digits-only text input for `hash` fields (no stepping, at most 10 digits); a
  hash field is a fixed `.hash-row` (input, Pick, an identity slot that always renders). `NumberInput`
  commits through `commitNumeric`, reserves an optional clear (×) slot, steps an empty input from its
  `inherited` value and reports invalid drafts; callers pass `inputMode` from `numericInputMode`
  (omitted for signed fields so iOS keeps a minus key). `draftValidation.ts` is a context that
  hides a new draft's field errors until the field blurs or Add is attempted (`ItemEditorPane` owns
  the state). `curveChanges.ts` marks segment/value inputs that differ from saved with
  `data-changed`, which `StatView` prefers over the first input only for change navigation (a request
  carrying a change `id`: Alt+Up/Down, Changes dock **Go to**), not validation or Quick jump.
  List placement is frozen until **Regroup** or the next visit to the tab (see `EntityRows` above). Member cards call `memberClickAction(event, tapOpens)` in `MemberDetailIcon`, where `tapOpens` (the click's `pointerType` is `touch`) makes one tap open the member. Hover and focus previews are `role="tooltip"`; pinned details switch to a non-modal `role="dialog"` whose Open button takes focus on keyboard activation (Esc or Tab returns focus to the card). `ManifestPicker` takes
  `existing` hashes (listed last, disabled); `pickedEntry` fills an empty Name on a hash pick.
- `numberStep.ts` is the tested numeric-step helper: integer fields step by one,
  fields constrained to 0–1 by hundredths, and other values by their decimal
  precision (including scientific notation). Numeric arrays and curve values use it.
  `NumberInput` stepper buttons are outside the Tab order; ArrowUp/ArrowDown step the input.
- `manifest/prismatic.ts` detects prismatic ability plugs from manifest type names
  ending in `| Light Ability` / `| Darkness Ability`, never source name suffixes.
  Every manifest icon surface gets the same small corner marker.
- Any `intArray` with `itemRef` uses removable identity chips and a manifest picker. The
  picker table follows `itemRef` (`itemCategory` searches item categories, others items).
- A field with `onlyWhen` shows only for that sibling enum value and is cleared when the
  sibling changes; `onlyWhen.optional` keeps it optional while shown.
  Resolved hash chips show the manifest name followed by the hash in muted monospace text.
  Override selectors use positive hashes and an empty match selects all loadouts.
- The outline has no collapsed state: a fixed rail at XL, a popover below, a sheet in S. Labels wrap at word
  boundaries rather than truncating. The scroll observer watches the nearest scrolling ancestor
  (`scrollingAncestor` in `EditorPrimitives.tsx`), because in layout class S the whole workspace
  scrolls instead of `.long-content`.
- `CurvePlot` anchors the View drawer to the plot column under the plot bar. **Reset zoom** and
  **Saved (identical)** keep their slots while hidden and **Clear default** always renders
  (disabled when unavailable), so the bar never shifts; the value axis always includes saved values
  and the y gutter is sized from the whole domain. `CurveEditor` reports coverage or the first issue in a reserved status
  line; `LocaleTextField` does the same for placeholders.
- First manifest load blocks editing with a modal showing the current loading step
  and indexing progress. Errors (including missing API-key configuration) offer an
  explicit **Continue without manifest** action. Later refreshes stay nonblocking.
  The top-bar manifest badge refreshes on click; Sign out and Recovery are in the ☰
  repository menu at the right of the top bar. Destructive confirmations reuse `Modal`,
  not browser confirm/alert: `Modal` returns focus to its opener when it is still on the
  page, and `ConfirmDialog` opens with Cancel focused.
- A stat without `CooldownScalars` still previews its fixed base cooldown through
  core and has no cooldown-stat slider. Other stat-dependent text previews retain
  their stat controls.
- **Save** writes source edits (`sources/`, `locale/en.json`) in one branch commit,
  or creates a PR. On `master`, it redeploys the site and sends English text to
  Crowdin, but does not change the data apps download. **Publish** regenerates
  `versions/<major>/` and `update.json` from committed source data; on `master`, it
  also redeploys the site. Tooltips and the dialogs distinguish these operations.

Class glyphs (`assets/class-titan.svg`, `assets/class-hunter.svg`,
`assets/class-warlock.svg`) are unmodified SVGs from
[justrealmilk/destiny-icons](https://github.com/justrealmilk/destiny-icons/tree/394ed051455e938f72ddd600d42cf87600ec7172/general),
revision `394ed051455e938f72ddd600d42cf87600ec7172`, under
[CC0 1.0 Universal](https://github.com/justrealmilk/destiny-icons/blob/394ed051455e938f72ddd600d42cf87600ec7172/LICENSE).
CSS inverts their black fill for the dark UI. The owner-provided
`assets/mobility.png` is the Movement navigation glyph.

## Specs and styles

`FieldSpec` drives field rendering, including `activityValue` and selector `itemRef` hints.
`groupByValue` groups abilities and Supers by the PvE leaf of their base cooldown.
`refTypeField` selects which Manifest table resolves an identity. The Manifest worker
indexes armor sets and sandbox perks alongside inventory items. The
`reciprocalLabel` hint enables a `1/y` reciprocal plot for cooldown scalars.
`ManifestIcon` renders a `.manifest-icon-placeholder` box of the same size while the manifest
loads, and a muted ◇ (`data-state="missing"`) when the hash has no icon or the image fails, so rows
never change height when icons arrive.

Plain CSS is split into base/shell, forms, rows (segmented controls, selector combobox, row
tables), collections, overlays, and the responsive entry stylesheet. Colours are tokens defined
in `:root` only (`styles.test.ts` fails on a raw hex value anywhere else): six surfaces
(`--surface-canvas`, `-inset`, `-panel`, `-raised`, `-control`, `-hover`; older names alias them),
three lines (`--line`, `--line-strong` for buttons and pane edges, `--line-control` only for what you
type into or choose from), three text levels (`--text`, `--text-2`, `--text-3`) and strict roles:
green `--accent` is current/selected/yours, cyan `--info` is saved/modified/revert/focus/navigation,
computed data such as deltas is neutral, amber and red are warnings and errors only. Unavailable
reserved actions use the quiet `.slot-action:disabled` style; the Prismatic marker is flat. It uses
neutral graphite surfaces, 13px base text (11px floor, one `--font-mono` stack), 4px spacing units, geometry tokens
(`--control`, `--row`, `--hit`, `--topbar`, `--pane-header`, `--rail`, `--clear-slot`, `--meta-line`),
quiet `--line-strong` button borders with the brighter `--line-control` reserved for editable controls,
3px corners, and Clarity green/cyan accents.

**Layout.** Keep pane widths stable as values change. Let names, messages and previews wrap.
Programmatic focus and scroll follow explicit navigation. Rendering never writes. `styles.css` defines one geometry per class:
**XL** ≥1280 (sidebar 156 · list 256–320 · editor · context), **L** 1024–1279 (rail 64 · list 224 ·
editor · context 320), **M** 700–1023 (rail · list · editor, context sheet) and **S** <700 or height
<500 (drill-in column that scrolls as a whole, sticky editor header, bottom bar). In S the stat
strip is a grid of `minmax(max-content, 1fr)` cells (20px icon above an 11px label, 10px under
350px, at least 44px wide on touch), so a label is never cut; below 700px the editor header is two
rows (‹ List, the wrapping name and item actions, then a full-width context summary),
and `useStickyHeaderOffset` publishes its measured height as `--sticky-header` so rule table
headers pin under it. Keep S in sync
with `compactShellQuery` in `App.tsx` and `PHONE_LAYOUT_QUERY` in `EditorPrimitives.tsx`. Scroll panes and
dialogs use `scrollbar-gutter: stable`; dialogs are top-anchored with height-limited result lists.
Pickers and menus are **sheets**: `<Modal sheet>` renders on the body, closes on a tap outside and
keeps its heading and search field in place while `.sheet-body` (or `.picker-results`) scrolls. In
S a sheet docks to the bottom edge, above the keyboard through `--vv-h`/`--vv-top`, with 48px rows;
elsewhere it is centred near the top. `ItemMenu` and the outline are sheets in S and anchored
popups otherwise. Do not place an absolute popup inside a pane in S: the tab row clips its overflow.
Touch sizing lives in one `@media (pointer: coarse)` block at the end of `styles.css`: 36px controls,
8px gaps, 16px input text, `touch-action: pan-y` on sliders and plots.
There are no UI libraries, decorative shadows, or page-level card stacks. The
logo in `assets/` is also the favicon. Focus rings, explicit labels, native
collapsible summaries, dialogs, and keyboard menus are retained.

Vite's `envDir` points to the repository root. Put `VITE_BUNGIE_API_KEY` in the
ignored root `.env.local` for live manifest names/icons in development. No key is
required to edit local source data. See [the guide](../../docs/EDITOR.md) for the
complete interaction walkthrough.

## Authentication and limitations

The editor signs in with a GitHub App using PKCE S256. `github/oauth.ts` keeps the
pending verifier, CSRF state, and **Remember on this device** choice in session
storage during the redirect. The Worker signs the state to bind it to the editor
origin and handles GitHub's callback at `/stats/auth/callback`. It relays the code
to the origin's `/editor/` path. The editor checks the returned state and removes
the callback parameters before exchanging the code with the Worker. Only the
access token enters editor memory. The Worker stores the refresh token in a
host-only HttpOnly cookie scoped to `/stats` and checks the numeric GitHub user
ID on every exchange and refresh. The editor checks the returned ID as well.

`GitHubClient` shares a token provider across branch changes. It asks for a current
token before each request and retries once after a GitHub 401. The provider
refreshes silently on startup or within a minute of expiry and combines concurrent
refresh requests. Sign-out clears the local credentials and asks the Worker to
expire the cookie. Use **Recovery** in the ☰ repository menu to discard any
saved editor drafts.

Pages sets `VITE_GITHUB_OAUTH_CLIENT_ID` from the repository variable
`OAUTH_CLIENT_ID` (GitHub Actions reserves the `GITHUB_` prefix).
`VITE_OAUTH_WORKER_URL` uses the repository variable `OAUTH_WORKER_URL` if set,
defaulting to `https://oauth.d2clarity.com/stats` in production and
`http://localhost:8787/stats` in Vite dev.
See the deployment guide for the GitHub App permissions, Worker secrets, numeric
allowlist, and local OAuth setup. [OAuth Worker setup](../../workers/oauth/README.md)

Edits and unadded item drafts remain in memory while editing and are also recorded
by local recovery; closing/reloading still warns for dirty files or unadded item
drafts. Recovery writes are asynchronous and do not guarantee that the last edit
survives a crash before its IndexedDB transaction completes. There is no
undo/redo stack or non-English editing. Concurrent source changes during editing
offer reload with a per-path merge (conflicts are resolved in the Save dialog), or cancel. A workflow run may
not be listed immediately after dispatch; use Refresh runs or the Actions link.
Tooltip charge preview uses the first stored charge scaling entry; cooldown preview uses the
selected ability and current overrides.

Validation: `npm run format`, `npm run typecheck`, `npm test`, `npm run build`,
`npm run validate`. `scripts/editor-probe.mjs` is the browser round-trip probe: against a dev
server with local dev data it opens every stat, tab, item and group editor at six viewports
(1440, 1024, 820 touch, 390, 360 and 320 touch; `wide`, `s430` and `s412` on request) and fails when the
Changes count leaves 0 (V2), an input or select clips its value (V1), the page scrolls sideways, a
touch target is below the size for its role, the outline, an item menu or a selector's choices do
not open whole and on screen, a tap on a selector changes its value, a stat button lacks its icon or (from 360px) is cut by the stat strip,
a list name, type, resolved name, editor title or context summary is clipped, help is obscured,
or the console logs an error. `--screenshots <dir>` saves a PNG per viewport, stat and tab
(Playwright is not a dependency; see the script header). Run `npm run schema` and check `git diff -- schema.json` when
changing spec hints. Pure regression tests live in `state/editing.test.ts`,
`state/store.test.ts`, `state/merge.test.ts`, `state/conflictLabels.test.ts`, `github/client.test.ts` and `github/refNames.test.ts`; manifest tests are colocated
with its module. Redesign captures live in `docs/editor-screenshots/`.
