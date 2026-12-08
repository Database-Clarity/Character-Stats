import { describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '../editor/github/oauth';
import { defaultLayout, locale } from './data';
import {
    addCustomLine,
    applyDraftToModel,
    availablePlaceholders,
    buildMergedLocale,
    defaultCommitMessage,
    draftFromLayout,
    emptyDraft,
    emptyLayout,
    LAYOUT_FILE,
    layoutEquals,
    lineIdsFor,
    LOCALE_FILE,
    moveLegendEntry,
    moveLineOrder,
    parseLayoutJson,
    prepareSavePayload,
    reconcileOrder,
    removeCustomLine,
    resetLegendOverride,
    resetLineOverride,
    resetLocaleOverride,
    resetPhraseOverride,
    serializeLayout,
    setCardOverride,
    setLegendEntryOverride,
    setLegendMetaOverride,
    setLineOverride,
    setLocaleOverride,
    setPhraseOverride,
    updateCustomLine,
    validateLocaleDraft,
} from './draft';
import { detectOwnerBackend } from './liveSync';
import { presets } from './loadout';
import { buildTooltip, renderMobilityLocaleEntries, renderStatLocaleEntry } from './tooltip';

const warlock = presets[0]!.loadout;
const hunter = presets[1]!.loadout;

describe('reference default layout & live-synced editing', () => {
    it('ships a valid committed default layout.json', () => {
        expect(parseLayoutJson(serializeLayout(defaultLayout))).toEqual(defaultLayout);
    });

    it('derives deterministic IDs and shares IDs across PvE/PvP continued rows', () => {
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
        expect(layoutEquals(draft, emptyLayout())).toBe(false);

        const applied = applyDraftToModel(model, draft, false);
        const updated = applied.model.lines[orbIndex];
        expect(updated?.kind === 'row' && updated.label).toBe('Orb Heal');
        expect(updated?.kind === 'row' && updated.hint).toBeUndefined();

        draft = setLineOverride(
            draft,
            id,
            { label: 'Health from Orbs of Power', hint: 'over 1.5s' },
            { label: 'Health from Orbs of Power', hint: 'over 1.5s' },
        );
        expect(layoutEquals(draft, emptyLayout())).toBe(true);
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
        const primaryIndex = edit.lineMeta.findIndex(
            (meta) => meta?.id === baseHealthId && !meta.isContinuation,
        );
        expect(edit.lineMeta[primaryIndex]?.hidden).toBe(true);
        expect(edit.lineMeta[primaryIndex + 1]?.isContinuation).toBe(true);

        const cleared = resetLineOverride(draft, baseHealthId);
        expect(layoutEquals(cleared, emptyLayout())).toBe(true);
    });

    it('reorders logical blocks together and clears custom order when moved back', () => {
        const model = buildTooltip(warlock, 'Health');
        const initial = applyDraftToModel(model, emptyDraft(), true);
        const targetId = initial.naturalOrder[2]!;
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
    });

    it('reconciles custom order cleanly when newly active lines appear', () => {
        expect(reconcileOrder(['a', 'b', 'c', 'd'], ['a', 'c', 'b'])).toEqual(['a', 'c', 'b', 'd']);
    });

    it('renders against a live-synced baseLocale and emits only changed repo files on save', () => {
        const liveLocale = structuredClone(locale) as Record<string, unknown>;
        (liveLocale.Health as Record<string, string>).BaseStatTooltip =
            'Live server text: {{OrbOfPowerHealthRestore}}{{HP}}.';

        const liveModel = buildTooltip(warlock, 'Health', { baseLocale: liveLocale });
        expect(liveModel.summary[0]).toMatch(/^Live server text: \d+ HP\.$/);

        const baseLayout = emptyLayout();
        let draft = draftFromLayout(baseLayout);

        // No edits -> empty file payload.
        expect(prepareSavePayload(draft, baseLayout, liveLocale).files).toEqual({});

        // Edit only layout -> only src/reference/layout.json is staged.
        const ids = lineIdsFor('Health', liveModel.lines);
        draft = setLineOverride(draft, ids[1]!, { label: 'Orb Heal' });
        const layoutOnly = prepareSavePayload(draft, baseLayout, liveLocale);
        expect(Object.keys(layoutOnly.files)).toEqual([LAYOUT_FILE]);
        expect(layoutOnly.layoutChanged).toBe(true);
        expect(layoutOnly.localeChanges).toBe(0);
        expect(defaultCommitMessage(layoutOnly.layoutChanged, layoutOnly.localeChanges)).toContain(
            'layout',
        );

        // Edit live string too -> both files staged, formatted with 4 spaces & trailing LF.
        draft = setLocaleOverride(
            draft,
            'Health.BaseStatTooltip',
            'Updated live text: {{OrbOfPowerHealthRestore}}{{HP}}.',
            liveLocale,
        );
        const both = prepareSavePayload(draft, baseLayout, liveLocale);
        expect(Object.keys(both.files).sort()).toEqual([LOCALE_FILE, LAYOUT_FILE]);
        expect(both.validationErrors).toHaveLength(0);
        expect(both.files[LOCALE_FILE]!.endsWith('\n')).toBe(true);
        expect((JSON.parse(both.files[LOCALE_FILE]!) as typeof locale).Health.BaseStatTooltip).toBe(
            'Updated live text: {{OrbOfPowerHealthRestore}}{{HP}}.',
        );

        // Invalid placeholder is flagged in validationErrors.
        const badDraft = setLocaleOverride(
            draft,
            'Health.BaseStatTooltip',
            'Broken {{DoesNotExist}}',
            liveLocale,
        );
        expect(prepareSavePayload(badDraft, baseLayout, liveLocale).validationErrors).toHaveLength(
            1,
        );

        draft = resetLocaleOverride(draft, 'Health.BaseStatTooltip');
        expect(buildMergedLocale(draft, liveLocale).changes).toHaveLength(0);
    });

    it('renders non-active stat tooltip variants cleanly for editing', () => {
        const enhancedPreview = renderStatLocaleEntry(warlock, 'Health', 'EnhancedStatTooltip');
        expect(enhancedPreview?.localeId).toBe('Health.EnhancedStatTooltip');
        expect(enhancedPreview?.paragraphs.join(' ')).toContain('Enhanced:');
        expect(enhancedPreview?.paragraphs.join(' ')).not.toContain('{{');
        expect(buildTooltip(hunter, 'Mobility').summaryEntries[0]?.localeId).toBe(
            'Movement.Overview',
        );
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

    it('restricts editing to authenticated owner in production (never anonymous visitors)', async () => {
        const unconfigured = {
            configurationError: 'not configured',
            restore: vi.fn().mockResolvedValue(null),
        } as unknown as OAuthSession;
        expect(await detectOwnerBackend(unconfigured, false)).toBeNull();

        const anonymous = {
            configurationError: '',
            restore: vi.fn().mockResolvedValue(null),
        } as unknown as OAuthSession;
        expect(await detectOwnerBackend(anonymous, false)).toBeNull();

        const owner = {
            configurationError: '',
            restore: vi.fn().mockResolvedValue({
                id: 117818418,
                login: 'StardustD2',
                avatar_url: 'https://avatars.githubusercontent.com/u/117818418',
            }),
        } as unknown as OAuthSession;
        const ghBackend = await detectOwnerBackend(owner, false);
        expect(ghBackend?.mode).toBe('github');
        expect(ghBackend?.user?.login).toBe('StardustD2');

        const devBackend = await detectOwnerBackend(unconfigured, true);
        expect(devBackend?.mode).toBe('dev-disk');
    });

    it('supports per-row numeric format overrides (scalar as %, delta %, seconds, decimals, prefix/suffix)', () => {
        const melee = buildTooltip(warlock, 'Melee', {
            lineFormats: {
                'Melee.row.passive-cooldown': { unit: 'seconds', decimals: 1 },
                'Melee.row.external-energy-gain': { unit: 'scalarPercent', decimals: 1 },
                'Melee.row.chunk-energy-return': { unit: 'percentDelta', decimals: 1 },
            },
        });
        const cooldown = melee.lines.find(
            (line) => line.kind === 'row' && line.label === 'Passive Cooldown',
        );
        const gain = melee.lines.find(
            (line) => line.kind === 'row' && line.label === 'External Energy Gain',
        );
        const chunk = melee.lines.find(
            (line) => line.kind === 'row' && line.label === 'Chunk Energy Return',
        );
        expect(cooldown?.kind === 'row' && cooldown.cells[1]?.text).toMatch(/^\d+\.\ds$/);
        expect(gain?.kind === 'row' && gain.cells[1]?.text).toMatch(/^\d+\.\d%$/);
        expect(chunk?.kind === 'row' && chunk.cells[1]?.text).toMatch(/^[+−]\d+\.\d%$/);
    });

    it('supports custom inserted lines, style flags, card headers, phrases, and legend overrides with round-trip serialization', () => {
        let draft = emptyDraft();
        draft = addCustomLine(draft, 'Health', 'head');
        draft = addCustomLine(draft, 'Health', 'row');
        draft = addCustomLine(draft, 'Health', 'note');
        const customRow = draft.customLines!.Health!.find((item) => item.kind === 'row')!;
        draft = updateCustomLine(draft, 'Health', customRow.id, {
            label: 'Custom Metric',
            value: '42 pts',
            strong: true,
            divider: true,
        });
        draft = setCardOverride(draft, 'Health', { title: 'Survivability' });
        draft = setPhraseOverride(draft, 'value.baseShields', '{hp} Shield HP');
        draft = setPhraseOverride(draft, 'mod.cooldownScale', 'CD ×{scale} ({pct}%)');
        draft = setLegendMetaOverride(draft, { title: 'Key', subtitle: 'How to read cards' });
        draft = setLegendEntryOverride(draft, 'same', { text: 'No change', hidden: true });
        draft = moveLegendEntry(draft, 'clarity', -1);

        // Round-trip through layout.json serialization
        const serialized = serializeLayout(draft);
        const reparsed = parseLayoutJson(serialized);
        expect(reparsed).toEqual({
            lines: draft.lines,
            order: draft.order,
            customLines: draft.customLines,
            cards: draft.cards,
            phrases: draft.phrases,
            legend: draft.legend,
        });

        // Phrases apply live in buildTooltip
        const healthModel = buildTooltip(warlock, 'Health', { phrases: draft.phrases! });
        const baseShields = healthModel.lines.find(
            (line) => line.kind === 'row' && line.label === 'Base Shields',
        );
        expect(baseShields?.kind === 'row' && baseShields.cells[0]?.text).toBe('130 Shield HP');

        const grenadeModel = buildTooltip(warlock, 'Grenade', { phrases: draft.phrases! });
        const warlockMod = grenadeModel.lines.find((line) => line.kind === 'mod');
        expect(warlockMod?.kind === 'mod' && warlockMod.effects[0]?.text).toContain('CD ×');

        // Custom lines appear on the applied model and can be removed cleanly
        const applied = applyDraftToModel(healthModel, draft, true);
        expect(
            applied.model.lines.some(
                (line) => line.kind === 'row' && line.label === 'Custom Metric' && line.strong,
            ),
        ).toBe(true);

        draft = removeCustomLine(draft, 'Health', customRow.id);
        expect(draft.customLines!.Health!.some((item) => item.id === customRow.id)).toBe(false);

        draft = resetPhraseOverride(draft, 'value.baseShields');
        draft = resetLegendOverride(draft);
        expect(draft.legend).toBeUndefined();
    });

    it('lists all Mobility rule and class/source locale entries for editing', () => {
        const rules = renderMobilityLocaleEntries('rules');
        const sources = renderMobilityLocaleEntries('sources');
        expect(rules.map((entry) => entry.localeId)).toContain('Movement.WalkSpeed');
        expect(rules.map((entry) => entry.localeId)).toContain('Movement.HoldJumpHeight');
        expect(sources.some((entry) => entry.localeId.startsWith('Movement.Classes.'))).toBe(true);
        expect(sources.some((entry) => entry.localeId.startsWith('Movement.Sources.'))).toBe(true);
    });
});
