import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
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
        expect(html).not.toContain('type="radio"');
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
