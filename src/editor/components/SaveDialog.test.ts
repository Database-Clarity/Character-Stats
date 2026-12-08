import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { overrideSpec } from '../../core';
import { LocalDevDataSource } from '../data';
import { EditorProvider } from '../state/store';
import { ConflictValues, SaveDialog } from './SaveDialog';

describe('save conflict values', () => {
    it('offers only Keep newer edit when a conflict has already been edited', () => {
        const file = 'locale/en.json';
        const originals = { [file]: '{"Text":"remote"}' };
        const html = renderToStaticMarkup(
            createElement(EditorProvider, {
                source: new LocalDevDataSource(),
                loaded: { head: 'local', files: originals },
                snapshot: {
                    id: 'snapshot',
                    timestamp: 1,
                    head: 'local',
                    originals,
                    values: { [file]: { Text: 'newer edit' } },
                    drafts: {},
                    itemDrafts: {},
                    changeCount: 1,
                    conflicts: [
                        {
                            id: 'conflict',
                            file,
                            path: ['Text'],
                            base: 'base',
                            ours: 'working',
                            theirs: 'remote',
                        },
                    ],
                },
                children: createElement(SaveDialog, { onClose: () => {} }),
            }),
        );
        expect(html).toContain('Keep newer edit');
        // The only radios are the two of the Save method segmented control.
        expect(html.match(/type="radio"/g)).toHaveLength(2);
        expect(html).not.toContain('Apply choices');
    });

    it('shows long locale differences beyond the truncated prefix', () => {
        const prefix = 'Same words '.repeat(12);
        const html = renderToStaticMarkup(
            createElement(ConflictValues, {
                base: prefix + 'original',
                working: prefix + 'working',
                remote: prefix + 'remote',
            }),
        );
        expect(html).toContain('character 133');
        expect(html).toContain('<ins>&quot;working&quot;</ins>');
        expect(html).toContain('<ins>&quot;remote&quot;</ins>');
        expect(html).toContain('Show full Base, Working, and Remote values');
        expect(html).toContain(prefix + 'original');
    });

    it('displays order conflicts as moves of the same rules', () => {
        const spec = overrideSpec.fields.find((field) => field.key === 'Rules')!;
        const a = { Match: {}, Scalar: { pve: 1 } };
        const b = { Match: { Ability: 123 }, Scalar: { pve: 2 } };
        const html = renderToStaticMarkup(
            createElement(ConflictValues, {
                base: [a, b],
                working: [b, a],
                remote: [a, b],
                spec,
            }),
        );
        expect(html).toContain('Rule 1 position');
        expect(html).toContain('<del>1</del> → <ins>2</ins>');
    });
    it('identifies changed indices late in a curve', () => {
        const values = Array.from({ length: 60 }, () => 1);
        const curve = (lastValue: number) => ({ Values: [...values, lastValue] });
        const html = renderToStaticMarkup(
            createElement(ConflictValues, {
                base: curve(1),
                working: curve(2),
                remote: curve(3),
            }),
        );
        expect(html).toContain('Index 60');
        expect(html).toContain('<del>1</del> → <ins>2</ins>');
        expect(html).toContain('<del>1</del> → <ins>3</ins>');
    });
});
