import { describe, expect, it, vi } from 'vitest';
import type { OAuthSession } from '../editor/github/oauth';
import { defaultLayout, locale } from './data';
import {
    addCustomLine,
    applyDraftToModel,
    buildMergedLocale,
    defaultCommitMessage,
    draftFromLayout,
    emptyDraft,
    emptyLayout,
    insertableValues,
    LAYOUT_FILE,
    layoutEquals,
    lineIdsFor,
    LOCALE_FILE,
    moveLegendEntry,
    moveLine,
    parseLayoutJson,
    prepareSavePayload,
    reconcileOrder,
    removeCustomLine,
    resetCard,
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
    setTermOverride,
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

    it('derives deterministic IDs and uses each once', () => {
        const model = buildTooltip(warlock, 'Health');
        const ids = lineIdsFor('Health', model.lines);
        expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('renames a line and the note it opens, reverting cleanly when restored to default', () => {
        const model = buildTooltip(warlock, 'Health');
        const label = 'Healing per Orb of Power';
        const index = model.lines.findIndex((line) => line.kind === 'row' && line.label === label);
        const id = lineIdsFor('Health', model.lines)[index]!;
        let draft = setLineOverride(emptyDraft(), id, { label: 'Orb Heal' }, { label });
        expect(layoutEquals(draft, emptyLayout())).toBe(false);
        expect(applyDraftToModel(model, draft, false).model.lines[index]).toMatchObject({
            label: 'Orb Heal',
            explain: { title: 'Orb Heal' },
        });
        draft = setLineOverride(draft, id, { label }, { label });
        expect(layoutEquals(draft, emptyLayout())).toBe(true);
    });

    it('renames and rewords the parts a value is worked out from', () => {
        const model = buildTooltip(warlock, 'Grenade');
        const steps = (draft = emptyDraft()) =>
            applyDraftToModel(model, draft, false).model.lines.flatMap((line) =>
                line.kind === 'row' ? (line.steps ?? []) : [],
            );
        const { key, title } = steps()[0]!.explain!;
        const draft = setTermOverride(emptyDraft(), key, { title: 'At 0', text: 'My words' });
        expect(steps(draft)[0]).toMatchObject({
            field: 'At 0',
            explain: { title: 'At 0', text: 'My words' },
        });
        expect(parseLayoutJson(serializeLayout(draft)).terms).toEqual({
            [key]: { title: 'At 0', text: 'My words' },
        });
        const undone = setTermOverride(draft, key, { title: undefined, text: undefined });
        expect(undone.terms).toBeUndefined();
        expect(steps(undone)[0]!.field).toBe(title);
    });

    it('resets one tooltip without touching the others', () => {
        let draft = setCardOverride(emptyDraft(), 'Health', { title: 'Survivability' });
        draft = setCardOverride(draft, 'Melee', { title: 'Punch' });
        draft = addCustomLine(draft, 'Health', 'note');
        draft = setLineOverride(draft, 'Health.row.total-hp', { hidden: true });
        draft = setLocaleOverride(draft, 'Health.Overview', 'New');
        draft = setTermOverride(draft, 'Health.Total', { text: 'New' });
        expect(resetCard(draft, 'Health')).toEqual(
            setCardOverride(emptyDraft(), 'Melee', { title: 'Punch' }),
        );
    });

    it('hides a row with its breakdown in view mode while keeping it restorable in edit mode', () => {
        const model = buildTooltip(warlock, 'Health');
        const ids = lineIdsFor('Health', model.lines);
        const totalIndex = model.lines.findIndex(
            (line) => line.kind === 'row' && line.label === 'Total HP',
        );
        const totalId = ids[totalIndex]!;
        const draft = setLineOverride(emptyDraft(), totalId, { hidden: true });

        const view = applyDraftToModel(model, draft, false);
        expect(
            view.model.lines.some((line) => line.kind === 'row' && line.label === 'Total HP'),
        ).toBe(false);

        const edit = applyDraftToModel(model, draft, true);
        const shown = edit.model.lines.filter(
            (line) => line.kind === 'row' && line.label === 'Total HP',
        );
        expect(shown).toHaveLength(1);
        expect(edit.lineMeta.find((meta) => meta?.id === totalId)?.hidden).toBe(true);

        const cleared = resetLineOverride(draft, totalId);
        expect(layoutEquals(cleared, emptyLayout())).toBe(true);
    });

    it('moves a line to where it is dropped and clears the order when it is moved back', () => {
        const model = buildTooltip(warlock, 'Health');
        const apply = (draft = emptyDraft()) => applyDraftToModel(model, draft, true);
        const { naturalOrder } = apply();
        const id = naturalOrder[1]!;
        const moved = moveLine(emptyDraft(), apply(), id, 4);
        expect(apply(moved).logicalOrder.indexOf(id)).toBe(4);
        expect(moveLine(moved, apply(moved), id, 1).order.Health).toBeUndefined();
        // The first heading stays first, whatever is dropped above it.
        expect(apply(moveLine(moved, apply(moved), id, 0)).logicalOrder[0]).toBe(naturalOrder[0]);
        expect(moveLine(moved, apply(moved), naturalOrder[0]!, 3)).toBe(moved);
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
        const tokens = (id: string) => insertableValues(id).map(({ token }) => token);
        expect(tokens('Health.BaseStatTooltip')).toContain('{{FlinchResistance}}{{Percent}}');
        expect(tokens('ChargeBasedScaling')).toContain('{{ChargeCount|ChargeList}}');
        expect(tokens('Movement.Overview')).toEqual([]);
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
                'Melee.row.chunk-energy-gain': { unit: 'percentDelta', decimals: 1 },
            },
        });
        const cooldown = melee.lines.find(
            (line) => line.kind === 'row' && line.label === 'Passive Cooldown',
        );
        const chunk = melee.lines.find(
            (line) => line.kind === 'row' && line.label === 'Chunk Energy Gain',
        );
        expect(cooldown?.kind === 'row' && cooldown.cells[0]?.text).toMatch(/^\d+\.\ds$/);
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
        draft = setPhraseOverride(draft, 'tag.cap', 'cap');
        draft = setPhraseOverride(draft, 'step.stat', '{stat} at {value}');
        draft = setLegendMetaOverride(draft, { title: 'Key' });
        draft = setLegendEntryOverride(draft, 'none', { text: 'No change', hidden: true });
        draft = moveLegendEntry(draft, 'override', 0);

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
        const grenadeModel = buildTooltip(warlock, 'Grenade', { phrases: draft.phrases! });
        const cooldown = grenadeModel.lines.find((line) => line.kind === 'row');
        expect(cooldown?.steps?.map(({ source }) => source)).toContain('Grenade at 150');

        // Custom lines appear on the applied model and can be removed cleanly
        const applied = applyDraftToModel(healthModel, draft, true);
        expect(
            applied.model.lines.some(
                (line) => line.kind === 'row' && line.label === 'Custom Metric' && line.strong,
            ),
        ).toBe(true);

        draft = removeCustomLine(draft, 'Health', customRow.id);
        expect(draft.customLines!.Health!.some((item) => item.id === customRow.id)).toBe(false);

        draft = resetPhraseOverride(draft, 'tag.cap');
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
