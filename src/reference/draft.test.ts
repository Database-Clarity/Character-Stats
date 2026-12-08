import { describe, expect, it } from 'vitest';
import { locale } from './data';
import {
    applyDraftToModel,
    availablePlaceholders,
    buildMergedLocale,
    buildReviewMarkdown,
    countDraftEdits,
    DRAFT_STORAGE_KEY,
    emptyDraft,
    exportDraftJson,
    lineIdsFor,
    loadDraft,
    moveLineOrder,
    parseDraftJson,
    reconcileOrder,
    resetLineOverride,
    resetLocaleOverride,
    saveDraft,
    setLineOverride,
    setLocaleOverride,
    validateLocaleDraft,
} from './draft';
import { presets } from './loadout';
import { buildTooltip, renderStatLocaleEntry } from './tooltip';

const warlock = presets[0]!.loadout;
const hunter = presets[1]!.loadout;

describe('reference WYSIWYG-lite draft state', () => {
    it('attaches deterministic IDs to tooltip lines and shares IDs across PvE/PvP continued rows', () => {
        const model = buildTooltip(warlock, 'Health');
        const ids = lineIdsFor('Health', model.lines);
        expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
        const baseHealthIndices = model.lines.flatMap((line, index) =>
            line.kind === 'row' && line.label === 'Base Health' ? [index] : [],
        );
        expect(baseHealthIndices).toHaveLength(2);
        expect(ids[baseHealthIndices[0]!]).toBe(ids[baseHealthIndices[1]!]);
    });

    it('renames labels and clears or sets hints, reverting cleanly when restored to default', () => {
        const model = buildTooltip(warlock, 'Health');
        const ids = lineIdsFor('Health', model.lines);
        const orbIndex = model.lines.findIndex(
            (line) => line.kind === 'row' && line.label === 'Health from Orbs of Power',
        );
        const id = ids[orbIndex]!;

        let draft = setLineOverride(
            emptyDraft(),
            id,
            { label: 'Orb Heal', hint: '' },
            { label: 'Health from Orbs of Power', hint: 'over 1.5s' },
        );
        expect(countDraftEdits(draft)).toBe(1);

        const applied = applyDraftToModel(model, draft, false);
        const updated = applied.model.lines[orbIndex];
        expect(updated?.kind === 'row' && updated.label).toBe('Orb Heal');
        expect(updated?.kind === 'row' && updated.hint).toBeUndefined();

        // Restoring original label & hint removes the override completely.
        draft = setLineOverride(
            draft,
            id,
            { label: 'Health from Orbs of Power', hint: 'over 1.5s' },
            { label: 'Health from Orbs of Power', hint: 'over 1.5s' },
        );
        expect(countDraftEdits(draft)).toBe(0);
    });

    it('hides both PvE and PvP halves in view mode while keeping them restorable in edit mode', () => {
        const model = buildTooltip(warlock, 'Health');
        const ids = lineIdsFor('Health', model.lines);
        const baseHealthIndex = model.lines.findIndex(
            (line) => line.kind === 'row' && line.label === 'Base Health',
        );
        const baseHealthId = ids[baseHealthIndex]!;
        const draft = setLineOverride(emptyDraft(), baseHealthId, { hidden: true });

        const view = applyDraftToModel(model, draft, false);
        expect(
            view.model.lines.some((line) => line.kind === 'row' && line.label === 'Base Health'),
        ).toBe(false);

        const edit = applyDraftToModel(model, draft, true);
        const shown = edit.model.lines.filter(
            (line) => line.kind === 'row' && line.label === 'Base Health',
        );
        expect(shown).toHaveLength(2);
        const primaryIndex = edit.lineMeta.findIndex((meta) => meta?.id === baseHealthId);
        expect(edit.lineMeta[primaryIndex]?.hidden).toBe(true);

        const cleared = resetLineOverride(draft, baseHealthId);
        expect(countDraftEdits(cleared)).toBe(0);
    });

    it('reorders logical blocks together and clears custom order when moved back to natural order', () => {
        const model = buildTooltip(warlock, 'Health');
        const initial = applyDraftToModel(model, emptyDraft(), true);
        const targetId = initial.naturalOrder[2]!; // ADS Flinch Resistance
        const movedUp = moveLineOrder(
            emptyDraft(),
            'Health',
            initial.naturalOrder,
            initial.logicalOrder,
            targetId,
            -1,
            1,
        );
        expect(movedUp.order.Health?.[1]).toBe(targetId);

        const applied = applyDraftToModel(model, movedUp, false);
        expect(applied.logicalOrder[1]).toBe(targetId);

        const movedBack = moveLineOrder(
            movedUp,
            'Health',
            applied.naturalOrder,
            applied.logicalOrder,
            targetId,
            1,
            1,
        );
        expect(movedBack.order.Health).toBeUndefined();
        expect(countDraftEdits(movedBack)).toBe(0);
    });

    it('reconciles custom order cleanly when newly active lines appear', () => {
        const order = reconcileOrder(['a', 'b', 'c', 'd'], ['a', 'c', 'b']);
        expect(order).toEqual(['a', 'c', 'b', 'd']);
    });

    it('live-renders locale overrides in tooltips and exports formatted locale/en.json', () => {
        let draft = setLocaleOverride(
            emptyDraft(),
            'Health.BaseStatTooltip',
            'Custom heal: {{OrbOfPowerHealthRestore}}{{HP}}.',
            locale,
        );
        expect(countDraftEdits(draft)).toBe(1);

        const model = buildTooltip(warlock, 'Health', { localeOverrides: draft.locale });
        expect(model.summary[0]).toMatch(/^Custom heal: \d+ HP\.$/);
        expect(model.summaryEntries[0]?.localeId).toBe('Health.BaseStatTooltip');

        const exported = buildMergedLocale(draft, locale);
        expect(exported.changes).toHaveLength(1);
        expect(exported.changes[0]?.id).toBe('Health.BaseStatTooltip');
        expect(exported.json.endsWith('\n')).toBe(true);
        const reparsed = JSON.parse(exported.json) as typeof locale;
        expect(reparsed.Health.BaseStatTooltip).toBe(
            'Custom heal: {{OrbOfPowerHealthRestore}}{{HP}}.',
        );

        const md = buildReviewMarkdown(draft, locale);
        expect(md).toContain('Health.BaseStatTooltip');
        expect(md).toContain('Custom heal: {{OrbOfPowerHealthRestore}}{{HP}}.');

        draft = resetLocaleOverride(draft, 'Health.BaseStatTooltip');
        expect(countDraftEdits(draft)).toBe(0);
    });

    it('renders non-active stat tooltip variants cleanly for editing', () => {
        const enhancedPreview = renderStatLocaleEntry(warlock, 'Health', 'EnhancedStatTooltip');
        expect(enhancedPreview?.localeId).toBe('Health.EnhancedStatTooltip');
        expect(enhancedPreview?.paragraphs.join(' ')).toContain('Enhanced:');
        expect(enhancedPreview?.paragraphs.join(' ')).not.toContain('{{');
    });

    it('validates placeholders and lists valid tokens per locale key', () => {
        expect(
            validateLocaleDraft(
                'Health.BaseStatTooltip',
                'Restore {{OrbOfPowerHealthRestore}}{{HP}}',
            ),
        ).toHaveLength(0);
        expect(validateLocaleDraft('Health.BaseStatTooltip', 'Bad {{NopeField}}')).toHaveLength(1);
        expect(availablePlaceholders('Health.BaseStatTooltip')).toContain('{{FlinchResistance}}');
        expect(availablePlaceholders('ChargeBasedScaling')).toContain('{{ChargeCount|ChargeList}}');
        expect(availablePlaceholders('Movement.Overview')).toEqual([]);
    });

    it('supports Mobility summary entries and lossless JSON/storage round-trip', () => {
        const model = buildTooltip(hunter, 'Mobility');
        expect(model.summaryEntries[0]?.localeId).toBe('Movement.Overview');

        const ids = lineIdsFor('Mobility', model.lines);
        const draft = setLineOverride(
            setLocaleOverride(emptyDraft(), 'Movement.Overview', 'Short mobility copy.', locale),
            ids[1]!,
            { label: 'Class Base Mobility' },
        );
        const reparsed = parseDraftJson(exportDraftJson(draft));
        expect(reparsed).toEqual(draft);

        const mem = new Map<string, string>();
        const fakeStorage = {
            getItem: (key: string) => mem.get(key) ?? null,
            setItem: (key: string, value: string) => {
                mem.set(key, value);
            },
            removeItem: (key: string) => {
                mem.delete(key);
            },
        };
        saveDraft(draft, fakeStorage);
        expect(mem.has(DRAFT_STORAGE_KEY)).toBe(true);
        expect(loadDraft(fakeStorage)).toEqual(draft);

        saveDraft(emptyDraft(), fakeStorage);
        expect(mem.has(DRAFT_STORAGE_KEY)).toBe(false);
    });
});
