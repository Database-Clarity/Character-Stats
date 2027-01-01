import { isRecord, type ValidationIssue } from '../core/fields';
import {
    FORMATTING_TOKENS,
    resolveLocale,
    validatePlaceholders,
    type LocaleData,
} from '../core/locale';
import { locale as bundledLocale, statNames, stats, type StatId } from './data';
import {
    DEFAULT_PHRASES,
    LEGEND_DEFAULT_ENTRIES,
    LEGEND_DEFAULT_SUBTITLE,
    LEGEND_DEFAULT_TITLE,
} from './phrases';
import type { Line, TooltipModel } from './tooltip';

export const LAYOUT_FILE = 'src/reference/layout.json';
export const LOCALE_FILE = 'locale/en.json';

export type DisplayUnit =
    | 'auto'
    | 'time'
    | 'seconds'
    | 'percent'
    | 'rate'
    | 'hp'
    | 'scalar'
    | 'scalarPercent'
    | 'percentDelta';

export type SignMode = 'auto' | '+' | '−' | 'none';

export interface ValueFormatOverride {
    unit?: DisplayUnit;
    decimals?: number;
    sign?: SignMode;
    prefix?: string;
    suffix?: string;
}

export interface LineOverride {
    label?: string;
    /** Empty string explicitly clears a default hint. */
    hint?: string;
    /** Empty string explicitly clears the PvP continuation row's hint. */
    pvpHint?: string;
    text?: string;
    columns?: string[];
    hidden?: boolean;
    strong?: boolean;
    total?: boolean;
    indent?: boolean;
    divider?: boolean;
    format?: ValueFormatOverride;
}

export interface CustomLine {
    id: string;
    kind: 'head' | 'row' | 'note';
    label?: string;
    hint?: string;
    value?: string;
    text?: string;
    strong?: boolean;
    total?: boolean;
    indent?: boolean;
    divider?: boolean;
}

export interface CardOverride {
    title?: string;
    hiddenTag?: string;
}

export interface LegendEntryOverride {
    text?: string;
    hidden?: boolean;
}

export interface LegendOverride {
    title?: string;
    subtitle?: string;
    entries?: Record<string, LegendEntryOverride>;
    order?: string[];
}

/** Committed default layout config stored in `src/reference/layout.json`. */
export interface ReferenceLayout {
    lines: Record<string, LineOverride>;
    order: Partial<Record<StatId, string[]>>;
    customLines?: Partial<Record<StatId, CustomLine[]>>;
    cards?: Partial<Record<StatId, CardOverride>>;
    phrases?: Record<string, string>;
    legend?: LegendOverride;
}

/** Active owner editing state: candidate default layout + uncommitted live `locale/en.json` edits. */
export interface ReferenceDraft extends ReferenceLayout {
    locale: Record<string, string>;
}

export interface LineDefaults {
    label?: string;
    hint?: string;
    pvpHint?: string;
    text?: string;
    columns?: string[];
    strong?: boolean;
    total?: boolean;
    indent?: boolean;
    divider?: boolean;
}

export interface DisplayLineMeta {
    id: string;
    modified: boolean;
    hidden: boolean;
    /** True on the PvP second half of a split PvE/PvP row pair. */
    isContinuation?: boolean;
    /** True when this line was inserted by the owner via `customLines`. */
    isCustom?: boolean;
    /** True when this row's numeric cells support unit/decimal/sign format overrides. */
    canFormat?: boolean;
    formatOverride?: ValueFormatOverride;
    divider?: boolean;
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

const VALID_UNITS = new Set<DisplayUnit>([
    'auto',
    'time',
    'seconds',
    'percent',
    'rate',
    'hp',
    'scalar',
    'scalarPercent',
    'percentDelta',
]);
const VALID_SIGNS = new Set<SignMode>(['auto', '+', '−', 'none']);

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
        ...(layout.customLines ? { customLines: structuredClone(layout.customLines) } : {}),
        ...(layout.cards ? { cards: structuredClone(layout.cards) } : {}),
        ...(layout.phrases ? { phrases: structuredClone(layout.phrases) } : {}),
        ...(layout.legend ? { legend: structuredClone(layout.legend) } : {}),
    };
}

export function extractLayout(draft: ReferenceDraft): ReferenceLayout {
    return parseLayoutJson(serializeLayout(draft));
}

function cleanFormatOverride(format?: ValueFormatOverride): ValueFormatOverride | undefined {
    if (!format) return undefined;
    const cleaned: ValueFormatOverride = {};
    if (format.unit && format.unit !== 'auto' && VALID_UNITS.has(format.unit)) {
        cleaned.unit = format.unit;
    }
    if (
        typeof format.decimals === 'number' &&
        Number.isInteger(format.decimals) &&
        format.decimals >= 0 &&
        format.decimals <= 4
    ) {
        cleaned.decimals = format.decimals;
    }
    if (format.sign && format.sign !== 'auto' && VALID_SIGNS.has(format.sign)) {
        cleaned.sign = format.sign;
    }
    if (typeof format.prefix === 'string' && format.prefix.length > 0) {
        cleaned.prefix = format.prefix;
    }
    if (typeof format.suffix === 'string' && format.suffix.length > 0) {
        cleaned.suffix = format.suffix;
    }
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cleanLineOverride(override: LineOverride): LineOverride | undefined {
    const cleaned: LineOverride = {};
    if (override.label !== undefined) cleaned.label = override.label;
    if (override.hint !== undefined) cleaned.hint = override.hint;
    if (override.pvpHint !== undefined) cleaned.pvpHint = override.pvpHint;
    if (override.text !== undefined) cleaned.text = override.text;
    if (override.columns !== undefined) cleaned.columns = [...override.columns];
    if (override.hidden) cleaned.hidden = true;
    if (override.strong !== undefined) cleaned.strong = override.strong;
    if (override.total !== undefined) cleaned.total = override.total;
    if (override.indent !== undefined) cleaned.indent = override.indent;
    if (override.divider !== undefined) cleaned.divider = override.divider;
    const format = cleanFormatOverride(override.format);
    if (format) cleaned.format = format;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cleanCustomLine(raw: unknown): CustomLine | undefined {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) return undefined;
    if (raw.kind !== 'head' && raw.kind !== 'row' && raw.kind !== 'note') return undefined;
    const entry: CustomLine = { id: raw.id, kind: raw.kind };
    if (typeof raw.label === 'string') entry.label = raw.label;
    if (typeof raw.hint === 'string') entry.hint = raw.hint;
    if (typeof raw.value === 'string') entry.value = raw.value;
    if (typeof raw.text === 'string') entry.text = raw.text;
    if (typeof raw.strong === 'boolean') entry.strong = raw.strong;
    if (typeof raw.total === 'boolean') entry.total = raw.total;
    if (typeof raw.indent === 'boolean') entry.indent = raw.indent;
    if (typeof raw.divider === 'boolean') entry.divider = raw.divider;
    return entry;
}

function cleanCardOverride(raw: CardOverride | undefined): CardOverride | undefined {
    if (!raw) return undefined;
    const cleaned: CardOverride = {};
    if (typeof raw.title === 'string' && raw.title.trim()) cleaned.title = raw.title;
    if (typeof raw.hiddenTag === 'string' && raw.hiddenTag.trim())
        cleaned.hiddenTag = raw.hiddenTag;
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cleanLegendOverride(raw: LegendOverride | undefined): LegendOverride | undefined {
    if (!raw) return undefined;
    const cleaned: LegendOverride = {};
    if (typeof raw.title === 'string' && raw.title !== LEGEND_DEFAULT_TITLE) {
        cleaned.title = raw.title;
    }
    if (typeof raw.subtitle === 'string' && raw.subtitle !== LEGEND_DEFAULT_SUBTITLE) {
        cleaned.subtitle = raw.subtitle;
    }
    if (raw.entries) {
        const entries: Record<string, LegendEntryOverride> = {};
        const defaultMap = new Map(
            LEGEND_DEFAULT_ENTRIES.map((entry) => [entry.id, entry.defaultText]),
        );
        for (const id of Object.keys(raw.entries).sort()) {
            const item = raw.entries[id];
            if (!item) continue;
            const next: LegendEntryOverride = {};
            if (typeof item.text === 'string' && item.text !== defaultMap.get(id)) {
                next.text = item.text;
            }
            if (item.hidden === true) next.hidden = true;
            if (Object.keys(next).length > 0) entries[id] = next;
        }
        if (Object.keys(entries).length > 0) cleaned.entries = entries;
    }
    if (raw.order && raw.order.length > 0) {
        const natural = LEGEND_DEFAULT_ENTRIES.map((entry) => entry.id);
        const reconciled = reconcileOrder(natural, raw.order);
        if (!sameOrder(reconciled, natural)) cleaned.order = reconciled;
    }
    return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function parseLayoutJson(raw: string): ReferenceLayout {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyLayout();
    const validStats = new Set<string>([...statNames, 'Mobility']);
    const lines: Record<string, LineOverride> = {};
    if (isRecord(parsed.lines)) {
        for (const [key, value] of Object.entries(parsed.lines)) {
            if (!isRecord(value)) continue;
            const entry: LineOverride = {};
            if (typeof value.label === 'string') entry.label = value.label;
            if (typeof value.hint === 'string') entry.hint = value.hint;
            if (typeof value.pvpHint === 'string') entry.pvpHint = value.pvpHint;
            if (typeof value.text === 'string') entry.text = value.text;
            if (
                Array.isArray(value.columns) &&
                value.columns.every((col) => typeof col === 'string')
            ) {
                entry.columns = [...value.columns];
            }
            if (value.hidden === true) entry.hidden = true;
            if (typeof value.strong === 'boolean') entry.strong = value.strong;
            if (typeof value.total === 'boolean') entry.total = value.total;
            if (typeof value.indent === 'boolean') entry.indent = value.indent;
            if (typeof value.divider === 'boolean') entry.divider = value.divider;
            if (isRecord(value.format)) {
                const format = cleanFormatOverride(value.format as ValueFormatOverride);
                if (format) entry.format = format;
            }
            const cleaned = cleanLineOverride(entry);
            if (cleaned) lines[key] = cleaned;
        }
    }
    const order: Partial<Record<StatId, string[]>> = {};
    if (isRecord(parsed.order)) {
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
    const customLines: Partial<Record<StatId, CustomLine[]>> = {};
    if (isRecord(parsed.customLines)) {
        for (const [key, value] of Object.entries(parsed.customLines)) {
            if (!validStats.has(key) || !Array.isArray(value)) continue;
            const list = value
                .map(cleanCustomLine)
                .filter((item): item is CustomLine => Boolean(item));
            if (list.length > 0) customLines[key as StatId] = list;
        }
    }
    const cards: Partial<Record<StatId, CardOverride>> = {};
    if (isRecord(parsed.cards)) {
        for (const [key, value] of Object.entries(parsed.cards)) {
            if (!validStats.has(key) || !isRecord(value)) continue;
            const cleaned = cleanCardOverride(value as CardOverride);
            if (cleaned) cards[key as StatId] = cleaned;
        }
    }
    const phrases: Record<string, string> = {};
    if (isRecord(parsed.phrases)) {
        for (const [key, value] of Object.entries(parsed.phrases)) {
            if (typeof value === 'string' && value !== DEFAULT_PHRASES[key]) {
                phrases[key] = value;
            }
        }
    }
    const legend = isRecord(parsed.legend)
        ? cleanLegendOverride(parsed.legend as LegendOverride)
        : undefined;

    return {
        lines,
        order,
        ...(Object.keys(customLines).length > 0 ? { customLines } : {}),
        ...(Object.keys(cards).length > 0 ? { cards } : {}),
        ...(Object.keys(phrases).length > 0 ? { phrases } : {}),
        ...(legend ? { legend } : {}),
    };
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
    const out: ReferenceLayout = { lines: sortedLines, order: sortedOrder };
    if (layout.customLines) {
        const sortedCustom: Partial<Record<StatId, CustomLine[]>> = {};
        for (const key of (Object.keys(layout.customLines) as StatId[]).sort()) {
            const list = layout.customLines[key]?.map(cleanCustomLine).filter(Boolean) as
                CustomLine[] | undefined;
            if (list && list.length > 0) sortedCustom[key] = list;
        }
        if (Object.keys(sortedCustom).length > 0) out.customLines = sortedCustom;
    }
    if (layout.cards) {
        const sortedCards: Partial<Record<StatId, CardOverride>> = {};
        for (const key of (Object.keys(layout.cards) as StatId[]).sort()) {
            const cleaned = cleanCardOverride(layout.cards[key]);
            if (cleaned) sortedCards[key] = cleaned;
        }
        if (Object.keys(sortedCards).length > 0) out.cards = sortedCards;
    }
    if (layout.phrases) {
        const sortedPhrases: Record<string, string> = {};
        for (const key of Object.keys(layout.phrases).sort()) {
            const value = layout.phrases[key];
            if (typeof value === 'string' && value !== DEFAULT_PHRASES[key]) {
                sortedPhrases[key] = value;
            }
        }
        if (Object.keys(sortedPhrases).length > 0) out.phrases = sortedPhrases;
    }
    const cleanedLegend = cleanLegendOverride(layout.legend);
    if (cleanedLegend) out.legend = cleanedLegend;
    return JSON.stringify(out, null, 4) + '\n';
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
    if (patch.format !== undefined) {
        const cleanedFormat = cleanFormatOverride(patch.format);
        if (cleanedFormat) merged.format = cleanedFormat;
        else delete merged.format;
    }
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
    if (merged.pvpHint !== undefined && merged.pvpHint === (defaults.pvpHint ?? '')) {
        delete merged.pvpHint;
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
    if (!merged.hidden) delete merged.hidden;
    if (merged.strong !== undefined && merged.strong === Boolean(defaults.strong)) {
        delete merged.strong;
    }
    if (merged.total !== undefined && merged.total === Boolean(defaults.total)) {
        delete merged.total;
    }
    if (merged.indent !== undefined && merged.indent === Boolean(defaults.indent)) {
        delete merged.indent;
    }
    if (merged.divider !== undefined && merged.divider === Boolean(defaults.divider)) {
        delete merged.divider;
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

export function addCustomLine(
    draft: ReferenceDraft,
    stat: StatId,
    kind: CustomLine['kind'],
): ReferenceDraft {
    const existing = draft.customLines?.[stat] ?? [];
    let counter = existing.length + 1;
    let id = `${stat}.custom.${kind}.${counter}`;
    const used = new Set(existing.map((item) => item.id));
    while (used.has(id)) {
        counter++;
        id = `${stat}.custom.${kind}.${counter}`;
    }
    const entry: CustomLine =
        kind === 'head'
            ? { id, kind: 'head', label: 'Section Heading', divider: true }
            : kind === 'note'
              ? { id, kind: 'note', text: 'Custom tooltip note' }
              : { id, kind: 'row', label: 'Custom row', value: 'Value' };
    const nextCustom = { ...(draft.customLines ?? {}), [stat]: [...existing, entry] };
    return { ...draft, customLines: nextCustom };
}

export function updateCustomLine(
    draft: ReferenceDraft,
    stat: StatId,
    id: string,
    patch: Partial<Omit<CustomLine, 'id' | 'kind'>>,
): ReferenceDraft {
    const existing = draft.customLines?.[stat];
    if (!existing) return draft;
    const nextList = existing.map((item) => {
        if (item.id !== id) return item;
        const next: CustomLine = { ...item, ...patch };
        if (patch.hint === '') delete next.hint;
        return next;
    });
    return { ...draft, customLines: { ...(draft.customLines ?? {}), [stat]: nextList } };
}

export function removeCustomLine(draft: ReferenceDraft, stat: StatId, id: string): ReferenceDraft {
    const existing = draft.customLines?.[stat];
    if (!existing) return draft;
    const nextList = existing.filter((item) => item.id !== id);
    const nextCustom = { ...(draft.customLines ?? {}) };
    if (nextList.length > 0) nextCustom[stat] = nextList;
    else delete nextCustom[stat];
    const nextLines = { ...draft.lines };
    delete nextLines[id];
    const nextOrder = { ...draft.order };
    if (nextOrder[stat]) {
        nextOrder[stat] = nextOrder[stat]!.filter((item) => item !== id);
        if (nextOrder[stat]!.length === 0) delete nextOrder[stat];
    }
    const next: ReferenceDraft = { ...draft, lines: nextLines, order: nextOrder };
    if (Object.keys(nextCustom).length > 0) next.customLines = nextCustom;
    else delete next.customLines;
    return next;
}

export function setCardOverride(
    draft: ReferenceDraft,
    stat: StatId,
    patch: Partial<CardOverride>,
): ReferenceDraft {
    const current = draft.cards?.[stat] ?? {};
    const merged: CardOverride = { ...current, ...patch };
    if (merged.title === stat) delete merged.title;
    if (merged.hiddenTag === DEFAULT_PHRASES['tag.hidden']) delete merged.hiddenTag;
    const nextCards = { ...(draft.cards ?? {}) };
    const cleaned = cleanCardOverride(merged);
    if (cleaned) nextCards[stat] = cleaned;
    else delete nextCards[stat];
    const next: ReferenceDraft = { ...draft };
    if (Object.keys(nextCards).length > 0) next.cards = nextCards;
    else delete next.cards;
    return next;
}

export function setPhraseOverride(
    draft: ReferenceDraft,
    key: string,
    value: string,
): ReferenceDraft {
    const nextPhrases = { ...(draft.phrases ?? {}) };
    if (value === DEFAULT_PHRASES[key]) {
        delete nextPhrases[key];
    } else {
        nextPhrases[key] = value;
    }
    const next: ReferenceDraft = { ...draft };
    if (Object.keys(nextPhrases).length > 0) next.phrases = nextPhrases;
    else delete next.phrases;
    return next;
}

export function resetPhraseOverride(draft: ReferenceDraft, key: string): ReferenceDraft {
    if (!draft.phrases || !Object.hasOwn(draft.phrases, key)) return draft;
    const nextPhrases = { ...draft.phrases };
    delete nextPhrases[key];
    const next: ReferenceDraft = { ...draft };
    if (Object.keys(nextPhrases).length > 0) next.phrases = nextPhrases;
    else delete next.phrases;
    return next;
}

export function setLegendMetaOverride(
    draft: ReferenceDraft,
    patch: { title?: string; subtitle?: string },
): ReferenceDraft {
    const merged: LegendOverride = { ...(draft.legend ?? {}), ...patch };
    const cleaned = cleanLegendOverride(merged);
    const next: ReferenceDraft = { ...draft };
    if (cleaned) next.legend = cleaned;
    else delete next.legend;
    return next;
}

export function setLegendEntryOverride(
    draft: ReferenceDraft,
    entryId: string,
    patch: Partial<LegendEntryOverride>,
): ReferenceDraft {
    const currentEntries = draft.legend?.entries ?? {};
    const merged: LegendOverride = {
        ...(draft.legend ?? {}),
        entries: {
            ...currentEntries,
            [entryId]: { ...(currentEntries[entryId] ?? {}), ...patch },
        },
    };
    const cleaned = cleanLegendOverride(merged);
    const next: ReferenceDraft = { ...draft };
    if (cleaned) next.legend = cleaned;
    else delete next.legend;
    return next;
}

export function moveLegendEntry(
    draft: ReferenceDraft,
    entryId: string,
    delta: -1 | 1,
): ReferenceDraft {
    const natural = LEGEND_DEFAULT_ENTRIES.map((entry) => entry.id);
    const current = reconcileOrder(natural, draft.legend?.order);
    const from = current.indexOf(entryId);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= current.length) return draft;
    const nextOrder = [...current];
    const [moved] = nextOrder.splice(from, 1);
    nextOrder.splice(to, 0, moved!);
    const cleaned = cleanLegendOverride({ ...(draft.legend ?? {}), order: nextOrder });
    const next: ReferenceDraft = { ...draft };
    if (cleaned) next.legend = cleaned;
    else delete next.legend;
    return next;
}

export function resetLegendOverride(draft: ReferenceDraft): ReferenceDraft {
    if (!draft.legend) return draft;
    const next: ReferenceDraft = { ...draft };
    delete next.legend;
    return next;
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

function customLineToLine(entry: CustomLine): Line {
    switch (entry.kind) {
        case 'head':
            return {
                kind: 'head',
                label: entry.label ?? 'Section Heading',
                ...(entry.hint ? { hint: entry.hint } : {}),
                tone: 'on',
                layout: 'wide',
                columns: [],
            };
        case 'note':
            return { kind: 'note', text: entry.text ?? 'Custom tooltip note' };
        case 'row':
            return {
                kind: 'row',
                label: entry.label ?? 'Custom row',
                ...(entry.hint ? { hint: entry.hint } : {}),
                ...(entry.strong ? { strong: true } : {}),
                ...(entry.total ? { total: true } : {}),
                ...(entry.indent ? { indent: true } : {}),
                layout: 'wide',
                cells: entry.value ? [{ text: entry.value, tone: 'on' }] : [],
            };
    }
}

function groupLogicalBlocks(
    stat: StatId,
    lines: Line[],
    customLines: readonly CustomLine[] = [],
): { id: string; lines: Line[]; custom?: CustomLine }[] {
    const ids = lineIdsFor(stat, lines);
    const blocks: { id: string; lines: Line[]; custom?: CustomLine }[] = [];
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
    for (const custom of customLines) {
        blocks.push({ id: custom.id, lines: [customLineToLine(custom)], custom });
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

function defaultsOf(line: Line, pvpLine?: Line, defaultDivider = false): LineDefaults {
    switch (line.kind) {
        case 'head':
            return {
                label: line.label,
                ...(line.hint !== undefined ? { hint: line.hint } : {}),
                columns: [...line.columns],
                divider: defaultDivider,
            };
        case 'row':
            return {
                label: line.label,
                ...(line.hint !== undefined ? { hint: line.hint } : {}),
                ...(pvpLine?.kind === 'row' && pvpLine.hint !== undefined
                    ? { pvpHint: pvpLine.hint }
                    : {}),
                strong: Boolean(line.strong),
                total: Boolean(line.total),
                indent: Boolean(line.indent),
                divider: defaultDivider,
            };
        case 'held':
            return { label: line.label, divider: defaultDivider };
        case 'note':
            return { text: line.text, divider: defaultDivider };
        case 'mod':
            return { label: line.label, divider: defaultDivider };
    }
}

function applyOverrideToLine(line: Line, override: LineOverride): Line {
    switch (line.kind) {
        case 'head': {
            const next: Extract<Line, { kind: 'head' }> = {
                ...line,
                // The credit always names Clarity.
                label: line.credit ? line.label : (override.label ?? line.label),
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
            if (line.continued && override.pvpHint !== undefined) {
                if (override.pvpHint) next.hint = override.pvpHint;
                else delete next.hint;
            }
            if (override.strong !== undefined) {
                if (override.strong) next.strong = true;
                else delete next.strong;
            }
            if (override.total !== undefined) {
                if (override.total) next.total = true;
                else delete next.total;
            }
            if (override.indent !== undefined) {
                if (override.indent) next.indent = true;
                else delete next.indent;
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
 * Applies layout overrides (renamed labels/hints/notes/columns, styling flags, custom inserted
 * lines, hidden lines, and custom row ordering) to a built `TooltipModel`.
 */
export function applyDraftToModel(
    model: TooltipModel,
    draft: ReferenceDraft,
    editMode: boolean,
): AppliedTooltipModel {
    const customList = draft.customLines?.[model.stat] ?? [];
    const blocks = groupLogicalBlocks(model.stat, model.lines, customList);
    const naturalOrder = blocks.map((block) => block.id);
    const logicalOrder = reconcileOrder(naturalOrder, draft.order[model.stat]);
    const blockById = new Map(blocks.map((block) => [block.id, block]));
    const firstBlock = blocks[0];
    const minMovableIndex = firstBlock?.lines[0]?.kind === 'head' && !firstBlock.custom ? 1 : 0;

    const lines: Line[] = [];
    const lineMeta: (DisplayLineMeta | undefined)[] = [];
    const affectedLineIds = new Set<string>();

    logicalOrder.forEach((id, blockIndex) => {
        const block = blockById.get(id);
        if (!block) return;
        const override = draft.lines[id];
        const hidden = Boolean(override?.hidden);
        if (override || block.custom) affectedLineIds.add(id);
        if (hidden && !editMode) return;
        const canMove = blockIndex >= minMovableIndex;
        const primaryRaw = block.lines[0]!;
        const pvpRaw = block.lines[1];
        const defaultDivider =
            blockIndex > 0 &&
            (primaryRaw.kind === 'head' ||
                (primaryRaw.kind === 'row' && Boolean(primaryRaw.total)));
        const effectiveDivider =
            block.custom?.divider !== undefined
                ? block.custom.divider
                : override?.divider !== undefined
                  ? override.divider
                  : defaultDivider;
        const canFormat =
            !block.custom &&
            primaryRaw.kind === 'row' &&
            primaryRaw.layout === 'stat' &&
            primaryRaw.cells.some((cell) => cell !== null);

        block.lines.forEach((rawLine, subIndex) => {
            const nextLine = override ? applyOverrideToLine(rawLine, override) : rawLine;
            lines.push(nextLine);
            if (subIndex === 0) {
                lineMeta.push({
                    id,
                    modified: Boolean(override || block.custom),
                    hidden,
                    ...(block.custom ? { isCustom: true } : {}),
                    ...(canFormat ? { canFormat: true } : {}),
                    ...(override?.format ? { formatOverride: override.format } : {}),
                    divider: effectiveDivider,
                    defaults: defaultsOf(primaryRaw, pvpRaw, defaultDivider),
                    canMoveUp: canMove && blockIndex > minMovableIndex,
                    canMoveDown: canMove && blockIndex < logicalOrder.length - 1,
                });
            } else {
                lineMeta.push({
                    id,
                    modified: Boolean(override),
                    hidden,
                    isContinuation: true,
                    defaults: defaultsOf(primaryRaw, pvpRaw, defaultDivider),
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
    const cardEdited = Boolean(draft.cards?.[model.stat]);

    return {
        model: { ...model, lines },
        lineMeta,
        naturalOrder,
        logicalOrder,
        editCount:
            affectedLineIds.size + localeEdits + (orderEdited ? 1 : 0) + (cardEdited ? 1 : 0),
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
