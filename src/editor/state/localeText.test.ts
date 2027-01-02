import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { movementSpec, resolveLocale, statRegistry, type LocaleData } from '../../core';
import type { DataSource } from '../data';
import { createEditorState, deriveEditorState, editorReducer } from './store';
import { entryLocaleTextIds, localeEntryLabel, updateLocaleText } from './localeText';

const files = Object.fromEntries(
    [
        'sources/movement.json',
        'locale/en.json',
        ...readdirSync('sources/stats')
            .filter((name) => name.endsWith('.json'))
            .map((name) => `sources/stats/${name}`),
    ].map((path) => [path, readFileSync(path, 'utf8')]),
);
const source: DataSource = {
    label: 'Test data',
    readOnly: true,
    async load() {
        return { files, head: 'original' };
    },
};
const initial = () => createEditorState({ source, loaded: { files, head: 'original' } });

describe('entry-associated locale text', () => {
    it('updates the shared locale tree and persists it as a dirty locale file', () => {
        const state = initial(),
            locale = state.values['locale/en.json'] as LocaleData,
            id = 'Movement.Classes.671679327.Description',
            updated = updateLocaleText(locale, id, 'Edited from the entry tab');
        expect(resolveLocale(locale, id)).not.toBe('Edited from the entry tab');
        const changed = editorReducer(state, {
            type: 'set',
            file: 'locale/en.json',
            value: updated,
        });
        expect(deriveEditorState(changed).dirty).toContain('locale/en.json');
        expect(deriveEditorState(changed).serialized['locale/en.json']).toContain(
            'Edited from the entry tab',
        );
    });

    it('lists a shared text on every entry that names it', () => {
        const locale = { Super: { EnhancedDurationTooltip: 'Lasts longer' } };
        const spec = statRegistry.find(({ name }) => name === 'Super')!.collections.Abilities!;
        const ids = (entry: Record<string, unknown>) =>
            entryLocaleTextIds(locale, 'Super', 'Abilities', spec, entry);
        const EnhancedDurationTooltip = 'Super.EnhancedDurationTooltip';
        expect(ids({ Hash: 1, EnhancedDurationTooltip })).toEqual([EnhancedDurationTooltip]);
        expect(ids({ Hash: 2 })).toEqual([]);
        expect(ids({ Hash: 3, EnhancedDurationTooltip: 'Super.Missing' })).toEqual([]);
    });

    it('lists only hash-associated entry text and leaves unrelated text labels unchanged', () => {
        const locale = {
            Movement: {
                Classes: {
                    '671679327': { Description: 'Hunter text' },
                },
                Overview: 'General text',
            },
        };
        const entitySpec = movementSpec.collections.Classes!;
        expect(
            entryLocaleTextIds(locale, 'Movement', 'Classes', entitySpec, { ClassHash: 671679327 }),
        ).toEqual(['Movement.Classes.671679327.Description']);
        expect(
            entryLocaleTextIds(locale, 'Movement', 'Classes', entitySpec, { Name: 'Hunter' }),
        ).toEqual([]);
        expect(
            entryLocaleTextIds(
                {
                    Movement: {
                        Sources: {
                            '12': { Description: 'Source text' },
                        },
                    },
                },
                'Movement',
                'Sources',
                movementSpec.collections.Sources!,
                { Hash: 12 },
            ),
        ).toEqual(['Movement.Sources.12.Description']);
        expect(
            localeEntryLabel(
                'Movement.Classes.671679327.Description',
                'Movement',
                movementSpec.collections,
                { Classes: [{ ClassHash: 671679327, Name: 'Hunter' }] },
            ),
        ).toBe('Hunter · Description');
        expect(
            localeEntryLabel(
                'Movement.Sources.12.Description',
                'Movement',
                movementSpec.collections,
                { Sources: [{ Hash: 12, Name: 'Machine Gun' }] },
            ),
        ).toBe('Machine Gun · Description');
        expect(
            localeEntryLabel('Movement.Overview', 'Movement', movementSpec.collections, {}),
        ).toBe('Overview');
        expect(localeEntryLabel('Grenade.BaseStatTooltip', 'Grenade', {}, {})).toBe(
            'Base stat tooltip',
        );
        expect(localeEntryLabel('ChargeBasedScaling', 'Grenade', {}, {})).toBe(
            'Charge based scaling',
        );
    });
});

it('restores absent keys and preserves explicitly empty locale values', () => {
    const saved = { Grenade: { Nested: {}, Existing: '' } };
    const working = { Grenade: { Nested: { Added: '' }, Existing: 'edited' } };
    const restored = updateLocaleText(working, 'Grenade.Nested.Added', undefined, saved);
    expect(restored).toEqual({ Grenade: { Nested: {}, Existing: 'edited' } });
    expect(updateLocaleText(restored, 'Grenade.Existing', '', saved)).toEqual(saved);
});
