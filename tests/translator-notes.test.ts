import { describe, expect, it } from 'vitest';
import type { LocaleData, SourceSet } from '../src/core';
import { loadSources } from '../src/cli/io';
import {
    mergeContext,
    NOTE_START,
    planContexts,
    translatorNotes,
} from '../src/cli/translator-notes';
import english from '../locale/en.json';

const locale = english as LocaleData;
const notes = translatorNotes(locale, (await loadSources()) as SourceSet);

describe('translator notes', () => {
    it('cover every English string with a place and a fully worked-out example', () => {
        const count = (value: LocaleData): number =>
            Object.values(value).reduce<number>(
                (total, entry) =>
                    total + (typeof entry === 'string' ? 1 : count(entry as LocaleData)),
                0,
            );
        expect(Object.keys(notes)).toHaveLength(count(locale));
        for (const [id, note] of Object.entries(notes)) {
            expect(note, id).toMatch(/^Where: /);
            const [, sample = ''] = /Example[^\n]*:\n([\s\S]*?)\n\nPlaceholders/.exec(note) ?? [];
            expect(sample, id).not.toMatch(/\{\{|undefined|NaN/);
            // What a placeholder reads as is never the placeholder itself.
            expect(note, id).not.toMatch(/ = \{\{/);
        }
    });

    it('explain what a placeholder reads as', () => {
        expect(notes['Health.BaseStatTooltip']).toContain(
            '• {{FlinchResistance}}{{Percent}} = 7% (Flinch resistance while aiming)',
        );
        expect(notes['Super.SuperAbilities.2274196887.EnhancedDurationTooltip']).toMatch(
            /Example at 150 with (Well of Radiance|Ward of Dawn):/,
        );
        expect(notes['Movement.Sources.53126580.Description']).toContain('What Peacekeepers does');
    });

    it('keep what people wrote, and only change what is out of date', () => {
        const merged = mergeContext('Ask Alex about this one.', 'Note');
        expect(merged).toBe('Ask Alex about this one.\n\n' + NOTE_START + '\nNote');
        expect(mergeContext(merged, 'New')).toBe(merged.replace('\nNote', '\nNew'));

        const small = { A: { One: 'First' }, B: 'Same', C: 'Same' };
        const wanted = { 'A.One': 'n1', B: 'n2', C: 'n3' };
        const plan = planContexts(
            [
                { id: 1, text: 'First', identifier: 'A -> One', context: '' },
                { id: 2, text: 'Same', identifier: 'b', context: mergeContext('', 'n2') },
                { id: 3, text: 'Same', identifier: 'x' },
            ],
            wanted,
            small,
        );
        expect(plan.updates).toEqual([{ id: 1, context: NOTE_START + '\nn1' }]);
        expect(plan.missing).toEqual(['C']);
    });
});
