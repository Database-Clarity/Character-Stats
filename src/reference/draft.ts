import { isRecord, type ValidationIssue } from '../core/fields';
import {
    FORMATTING_TOKENS,
    resolveLocale,
    validatePlaceholders,
    type LocaleData,
} from '../core/locale';
import { locale as bundledLocale, statNames, stats, type StatId } from './data';
import type { Line, TooltipModel } from './tooltip';

export const LAYOUT_FILE = 'src/reference/layout.json';
export const LOCALE_FILE = 'locale/en.json';

export interface LineOverride {
    label?: string;
    /** Empty string explicitly clears a default hint. */
    hint?: string;
    text?: string;
    columns?: string[];
    hidden?: boolean;
}

/** Committed default layout config stored in `src/reference/layout.json`. */
export interface ReferenceLayout {
    lines: Record<string, LineOverride>;
    order: Partial<Record<StatId, string[]>>;
}

/** Active owner editing state: candidate default layout + uncommitted live `locale/en.json` edits. */
export interface ReferenceDraft extends ReferenceLayout {
    locale: Record<string, string>;
}

export interface LineDefaults {
    label?: string;
    hint?: string;
    text?: string;
    columns?: string[];
}

export interface DisplayLineMeta {
    id: string;
    modified: boolean;
    hidden: boolean;
    /** True on the PvP second half of a split PvE/PvP row pair. */
    isContinuation?: boolean;
    defaults: LineDefaults;
    canMoveUp: boolean;
    canMoveDown: boolean;
}

export interface AppliedTooltipModel {
    model: TooltipModel;
    lineMeta: (DisplayLineMeta | undefined)[];
    /** Natural logical ID order before custom reordering. */
    naturalOrder: string[];
    /** Current logical ID order after custom reordering. */
    logicalOrder: string[];
    /** Number of custom overrides currently configured for this stat card. */
    editCount: number;
}

export function emptyLayout(): ReferenceLayout {
    return { lines: {}, order: {} };
}

export function emptyDraft(): ReferenceDraft {
    return { locale: {}, lines: {}, order: {} };
}

export function draftFromLayout(layout: ReferenceLayout): ReferenceDraft {
    return {
        locale: {},
        lines: structuredClone(layout.lines),
        order: structuredClone(layout.order),
    };
}

function cleanLineOverride(override: LineOverride): LineOverride | undefined {
    const cleaned: LineOverride = {};
    if (override.label !== undefined) cleaned.label = override.label;
    if (override.hint !== undefined) cleaned.hint = override.hint;
    if (override.text !== undefined) cleaned.text = override.text;
    if (override.columns !== undefined) cleaned.columns = [...override.columns];
    if (override.hidden) cleaned.hidden = true;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function parseLayoutJson(raw: string): ReferenceLayout {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyLayout();
    const lines: Record<string, LineOverride> = {};
    if (isRecord(parsed.lines)) {
        for (const [key, value] of Object.entries(parsed.lines)) {
            if (!isRecord(value)) continue;
            const entry: LineOverride = {};
            if (typeof value.label === 'string') entry.label = value.label;
            if (typeof value.hint === 'string') entry.hint = value.hint;
            if (typeof value.text === 'string') entry.text = value.text;
            if (
                Array.isArray(value.columns) &&
                value.columns.every((col) => typeof col === 'string')
            ) {
                entry.columns = [...value.columns];
            }
            if (value.hidden === true) entry.hidden = true;
            const cleaned = cleanLineOverride(entry);
            if (cleaned) lines[key] = cleaned;
        }
    }
    const order: Partial<Record<StatId, string[]>> = {};
    if (isRecord(parsed.order)) {
        const validStats = new Set<string>([...statNames, 'Mobility']);
        for (const [key, value] of Object.entries(parsed.order)) {
            if (
                validStats.has(key) &&
                Array.isArray(value) &&
                value.every((id) => typeof id === 'string')
            ) {
                order[key as StatId] = [...value];
            }
        }
    }
    return { lines, order };
}

/** Deterministic 4-space JSON serialization for `src/reference/layout.json`. */
export function serializeLayout(layout: ReferenceLayout): string {
    const sortedLines: Record<string, LineOverride> = {};
    for (const key of Object.keys(layout.lines).sort()) {
        const cleaned = cleanLineOverride(layout.lines[key]!);
        if (cleaned) sortedLines[key] = cleaned;
    }
    const sortedOrder: Partial<Record<StatId, string[]>> = {};
    for (const key of (Object.keys(layout.order) as StatId[]).sort()) {
        const ids = layout.order[key];
        if (ids && ids.length > 0) sortedOrder[key] = [...ids];
    }
    return JSON.stringify({ lines: sortedLines, order: sortedOrder }, null, 4) + '\n';
}

export function layoutEquals(a: ReferenceLayout, b: ReferenceLayout): boolean {
    return serializeLayout(a) === serializeLayout(b);
}

export function setLocaleOverride(
    draft: ReferenceDraft,
    localeId: string,
    value: string,
    sourceLocale: LocaleData = bundledLocale,
): ReferenceDraft {
    const original = resolveLocale(sourceLocale, localeId);
    const nextLocale = { ...draft.locale };
    if (original !== undefined && value === original) {
        delete nextLocale[localeId];
    } else {
        nextLocale[localeId] = value;
    }
    return { ...draft, locale: nextLocale };
}

export function resetLocaleOverride(draft: ReferenceDraft, localeId: string): ReferenceDraft {
    if (!Object.hasOwn(draft.locale, localeId)) return draft;
    const nextLocale = { ...draft.locale };
    delete nextLocale[localeId];
    return { ...draft, locale: nextLocale };
}

export function setLineOverride(
    draft: ReferenceDraft,
    lineId: string,
    patch: Partial<LineOverride>,
    defaults: LineDefaults = {},
): ReferenceDraft {
    const current = draft.lines[lineId] ?? {};
    const merged: LineOverride = { ...current, ...patch };
    if (
        merged.label !== undefined &&
        defaults.label !== undefined &&
        merged.label === defaults.label
    ) {
        delete merged.label;
    }
    if (merged.hint !== undefined && merged.hint === (defaults.hint ?? '')) {
        delete merged.hint;
    }
    if (merged.text !== undefined && defaults.text !== undefined && merged.text === defaults.text) {
        delete merged.text;
    }
    if (
        merged.columns !== undefined &&
        defaults.columns !== undefined &&
        merged.columns.length === defaults.columns.length &&
        merged.columns.every((col, index) => col === defaults.columns![index])
    ) {
        delete merged.columns;
    }
    if (!merged.hidden) {
        delete merged.hidden;
    }
    const nextLines = { ...draft.lines };
    const cleaned = cleanLineOverride(merged);
    if (cleaned) nextLines[lineId] = cleaned;
    else delete nextLines[lineId];
    return { ...draft, lines: nextLines };
}

export function resetLineOverride(draft: ReferenceDraft, lineId: string): ReferenceDraft {
    if (!Object.hasOwn(draft.lines, lineId)) return draft;
    const nextLines = { ...draft.lines };
    delete nextLines[lineId];
    return { ...draft, lines: nextLines };
}

const slugify = (value: string) =>
    value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'item';

/**
 * Derives stable logical IDs for a tooltip's lines. A `continued` PvP row shares the ID of the
 * PvE row immediately above it so both halves rename, hide, and reorder as one logical entry.
 */
export function lineIdsFor(stat: StatId, lines: readonly Line[]): string[] {
    const counts = new Map<string, number>();
    let lastId: string | undefined;
    return lines.map((line) => {
        if (line.kind === 'row' && line.continued && lastId) {
            return lastId;
        }
        const rawKey =
            line.kind === 'note'
                ? 'note'
                : `${line.kind}.${slugify('label' in line ? line.label : '')}`;
        const base = `${stat}.${rawKey}`;
        const seen = counts.get(base) ?? 0;
        counts.set(base, seen + 1);
        const id = seen === 0 ? base : `${base}.${seen + 1}`;
        lastId = id;
        return id;
    });
}

function groupLogicalBlocks(stat: StatId, lines: Line[]): { id: string; lines: Line[] }[] {
    const ids = lineIdsFor(stat, lines);
    const blocks: { id: string; lines: Line[] }[] = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index]!;
        const id = ids[index]!;
        const prev = blocks.at(-1);
        if (prev && prev.id === id) {
            prev.lines.push(line);
        } else {
            blocks.push({ id, lines: [line] });
        }
    }
    return blocks;
}

/**
 * Reconciles a saved ID order with the current natural IDs so newly active lines (for example
 * enhanced rows or newly equipped modifiers) stay near their natural predecessors.
 */
export function reconcileOrder(
    naturalIds: readonly string[],
    savedOrder?: readonly string[],
): string[] {
    if (!savedOrder || savedOrder.length === 0) return [...naturalIds];
    const naturalSet = new Set(naturalIds);
    const ordered = savedOrder.filter((id) => naturalSet.has(id));
    const placed = new Set(ordered);
    for (let index = 0; index < naturalIds.length; index++) {
        const id = naturalIds[index]!;
        if (placed.has(id)) continue;
        let insertAt = 0;
        for (let prev = 0; prev < index; prev++) {
            const pos = ordered.indexOf(naturalIds[prev]!);
            if (pos >= 0) insertAt = Math.max(insertAt, pos + 1);
        }
        ordered.splice(insertAt, 0, id);
        placed.add(id);
    }
    return ordered;
}

const sameOrder = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((item, index) => item === b[index]);

export function moveLineOrder(
    draft: ReferenceDraft,
    stat: StatId,
    naturalIds: readonly string[],
    currentIds: readonly string[],
    targetId: string,
    delta: -1 | 1,
    minIndex = 0,
): ReferenceDraft {
    const from = currentIds.indexOf(targetId);
    const to = from + delta;
    if (from < minIndex || to < minIndex || to >= currentIds.length) return draft;
    const nextIds = [...currentIds];
    const [moved] = nextIds.splice(from, 1);
    nextIds.splice(to, 0, moved!);
    const nextOrder = { ...draft.order };
    if (sameOrder(nextIds, naturalIds)) {
        delete nextOrder[stat];
    } else {
        nextOrder[stat] = nextIds;
    }
    return { ...draft, order: nextOrder };
}

export function resetStatOrder(draft: ReferenceDraft, stat: StatId): ReferenceDraft {
    if (!draft.order[stat]) return draft;
    const nextOrder = { ...draft.order };
    delete nextOrder[stat];
    return { ...draft, order: nextOrder };
}

function defaultsOf(line: Line): LineDefaults {
    switch (line.kind) {
        case 'head':
            return {
                label: line.label,
                ...(line.hint !== undefined ? { hint: line.hint } : {}),
                columns: [...line.columns],
            };
        case 'row':
            return {
                label: line.label,
                ...(line.hint !== undefined ? { hint: line.hint } : {}),
            };
        case 'held':
            return { label: line.label };
        case 'note':
            return { text: line.text };
        case 'mod':
            return { label: line.label };
    }
}

function applyOverrideToLine(line: Line, override: LineOverride): Line {
    switch (line.kind) {
        case 'head': {
            const next: Extract<Line, { kind: 'head' }> = {
                ...line,
                label: override.label ?? line.label,
                columns:
                    override.columns && override.columns.length === line.columns.length
                        ? override.columns
                        : line.columns,
            };
            if (override.hint !== undefined) {
                if (override.hint) next.hint = override.hint;
                else delete next.hint;
            }
            return next;
        }
        case 'row': {
            const next: Extract<Line, { kind: 'row' }> = {
                ...line,
                label: override.label ?? line.label,
            };
            if (!line.continued && override.hint !== undefined) {
                if (override.hint) next.hint = override.hint;
                else delete next.hint;
            }
            return next;
        }
        case 'held':
            return override.label !== undefined ? { ...line, label: override.label } : line;
        case 'note':
            return override.text !== undefined ? { ...line, text: override.text } : line;
        case 'mod':
            return line;
    }
}

/**
 * Applies layout overrides (renamed labels/hints/notes/columns, hidden lines, and custom row
 * ordering) to a built `TooltipModel`. In edit mode, hidden lines stay visible with metadata so
 * they can be restored; in view mode, hidden lines are omitted.
 */
export function applyDraftToModel(
    model: TooltipModel,
    draft: ReferenceDraft,
    editMode: boolean,
): AppliedTooltipModel {
    const blocks = groupLogicalBlocks(model.stat, model.lines);
    const naturalOrder = blocks.map((block) => block.id);
    const logicalOrder = reconcileOrder(naturalOrder, draft.order[model.stat]);
    const blockById = new Map(blocks.map((block) => [block.id, block]));
    const firstBlock = blocks[0];
    const minMovableIndex = firstBlock?.lines[0]?.kind === 'head' ? 1 : 0;

    const lines: Line[] = [];
    const lineMeta: (DisplayLineMeta | undefined)[] = [];
    const affectedLineIds = new Set<string>();

    logicalOrder.forEach((id, blockIndex) => {
        const block = blockById.get(id);
        if (!block) return;
        const override = draft.lines[id];
        const hidden = Boolean(override?.hidden);
        if (override) affectedLineIds.add(id);
        if (hidden && !editMode) return;
        const canMove = blockIndex >= minMovableIndex;
        block.lines.forEach((rawLine, subIndex) => {
            const nextLine = override ? applyOverrideToLine(rawLine, override) : rawLine;
            lines.push(nextLine);
            if (subIndex === 0) {
                lineMeta.push({
                    id,
                    modified: Boolean(override),
                    hidden,
                    defaults: defaultsOf(rawLine),
                    canMoveUp: canMove && blockIndex > minMovableIndex,
                    canMoveDown: canMove && blockIndex < logicalOrder.length - 1,
                });
            } else {
                lineMeta.push({
                    id,
                    modified: Boolean(override),
                    hidden,
                    isContinuation: true,
                    defaults: defaultsOf(rawLine),
                    canMoveUp: false,
                    canMoveDown: false,
                });
            }
        });
    });

    const statPrefix = model.stat === 'Mobility' ? 'Movement.' : model.stat + '.';
    let localeEdits = 0;
    for (const key of Object.keys(draft.locale)) {
        if (
            key.startsWith(statPrefix) ||
            (key === 'ChargeBasedScaling' &&
                model.summaryEntries.some((entry) => entry.localeId === 'ChargeBasedScaling'))
        ) {
            localeEdits++;
        }
    }
    const orderEdited = Boolean(draft.order[model.stat] && !sameOrder(logicalOrder, naturalOrder));

    return {
        model: { ...model, lines },
        lineMeta,
        naturalOrder,
        logicalOrder,
        editCount: affectedLineIds.size + localeEdits + (orderEdited ? 1 : 0),
    };
}

/** Validates placeholder syntax and field names for a `locale/en.json` dot path. */
export function validateLocaleDraft(localeId: string, text: string): ValidationIssue[] {
    if (localeId === 'ChargeBasedScaling') {
        return validatePlaceholders(
            text,
            ['ChargeCount', 'ChargeBasedScaling', 'AbilityName'],
            localeId,
        );
    }
    const stat = statNames.find((name) => localeId.startsWith(name + '.'));
    if (stat) {
        return validatePlaceholders(text, stats[stat].spec.fields, localeId);
    }
    return validatePlaceholders(text, [], localeId);
}

/** Returns clickable placeholder tokens valid for a given `locale/en.json` dot path. */
export function availablePlaceholders(localeId: string): string[] {
    if (localeId === 'ChargeBasedScaling') {
        return [
            '{{ChargeCount|ChargeList}}',
            '{{AbilityName}}',
            '{{ChargeBasedScaling|ChargeList}}',
        ];
    }
    const stat = statNames.find((name) => localeId.startsWith(name + '.'));
    if (!stat) return [];
    const tokens: string[] = [];
    for (const field of stats[stat].spec.fields) {
        if (field.exported === false || field.published === false) continue;
        if (!['int', 'number', 'curve'].includes(field.kind)) continue;
        tokens.push(
            field.key.includes('Scalar') ? `{{${field.key}|ScalarPercent}}` : `{{${field.key}}}`,
        );
    }
    const extras: (keyof typeof FORMATTING_TOKENS)[] =
        stat === 'Health' || stat === 'Weapons'
            ? ['Percent', 'HP', 'Time', 'PercentPerSecond', 'Enhancement']
            : stat === 'Super'
              ? [
                    'Cooldown',
                    'AbilityName',
                    'BaseDuration',
                    'SuperDuration',
                    'Percent',
                    'Time',
                    'Enhancement',
                ]
              : ['Cooldown', 'AbilityName', 'Percent', 'HP', 'Time', 'Enhancement'];
    for (const token of extras) {
        const formatted = `{{${token}}}`;
        if (!tokens.includes(formatted)) tokens.push(formatted);
    }
    return tokens;
}

function setNestedString(target: LocaleData, path: string, value: string): void {
    const parts = path.split('.');
    let cursor: LocaleData = target;
    for (let index = 0; index < parts.length - 1; index++) {
        const key = parts[index]!;
        if (!isRecord(cursor[key])) {
            cursor[key] = {};
        }
        cursor = cursor[key] as LocaleData;
    }
    const leaf = parts.at(-1);
    if (leaf) cursor[leaf] = value;
}

export interface MergedLocaleExport {
    json: string;
    merged: LocaleData;
    changes: { id: string; before: string; after: string }[];
}

/** Produces a complete 4-space `locale/en.json` file with every draft locale edit applied. */
export function buildMergedLocale(
    draft: ReferenceDraft,
    sourceLocale: LocaleData = bundledLocale,
): MergedLocaleExport {
    const merged = structuredClone(sourceLocale) as LocaleData;
    const changes: { id: string; before: string; after: string }[] = [];
    for (const id of Object.keys(draft.locale).sort()) {
        const after = draft.locale[id]!;
        const before = resolveLocale(sourceLocale, id) ?? '';
        if (after === before) continue;
        setNestedString(merged, id, after);
        changes.push({ id, before, after });
    }
    return {
        json: JSON.stringify(merged, null, 4) + '\n',
        merged,
        changes,
    };
}

export interface SavePayload {
    files: Record<string, string>;
    layoutChanged: boolean;
    localeChanges: number;
    validationErrors: ValidationIssue[];
    mergedLocale: LocaleData;
    serializedLayout: string;
}

/**
 * Computes the exact repository files to commit (`src/reference/layout.json` and/or
 * `locale/en.json`) relative to the live synced snapshot, plus any placeholder validation errors.
 */
export function prepareSavePayload(
    draft: ReferenceDraft,
    baseLayout: ReferenceLayout,
    baseLocale: LocaleData,
): SavePayload {
    const serializedLayout = serializeLayout(draft);
    const layoutChanged = serializedLayout !== serializeLayout(baseLayout);
    const localeResult = buildMergedLocale(draft, baseLocale);
    const validationErrors: ValidationIssue[] = [];
    for (const { id, after } of localeResult.changes) {
        validationErrors.push(...validateLocaleDraft(id, after));
    }
    const files: Record<string, string> = {};
    if (layoutChanged) files[LAYOUT_FILE] = serializedLayout;
    if (localeResult.changes.length > 0) files[LOCALE_FILE] = localeResult.json;
    return {
        files,
        layoutChanged,
        localeChanges: localeResult.changes.length,
        validationErrors,
        mergedLocale: localeResult.merged,
        serializedLayout,
    };
}

export function defaultCommitMessage(layoutChanged: boolean, localeChanges: number): string {
    if (layoutChanged && localeChanges > 0) {
        return 'Update reference tooltip layout and locale copy';
    }
    if (layoutChanged) return 'Update reference tooltip default layout';
    if (localeChanges > 0) return 'Update tooltip copy in locale/en.json';
    return 'Update reference site';
}
