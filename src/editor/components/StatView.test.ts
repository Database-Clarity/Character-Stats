import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocalDevDataSource } from '../data';
import { statRegistry } from '../../core';
import { EditorProvider, useEditor } from '../state/store';
import { StatView } from './StatView';

const file = 'sources/stats/grenade.json';
const spec = statRegistry.find((item) => item.name === 'Grenade')!;

function FieldsIssue() {
    const { issues } = useEditor();
    return createElement(
        'p',
        null,
        issues.find((issue) => issue.path === 'stats[0].Fields')?.message,
    );
}

describe('malformed stat fields', () => {
    it.each([undefined, null, [], 42])(
        'renders editable fields and text with saved and working Fields %j',
        (Fields) => {
            const loaded = {
                head: 'test',
                files: {
                    [file]: JSON.stringify({
                        Name: spec.name,
                        Hash: spec.hash,
                        Fields,
                        Abilities: [
                            {
                                Hash: 1,
                                Name: 'Source ability',
                                BaseCooldown: { pve: 30 },
                                ChunkEnergyScalar: { pve: 1 },
                            },
                        ],
                    }),
                    'locale/en.json': JSON.stringify({
                        Grenade: {
                            BaseStatTooltip: 'Preview of {{AbilityName}} and {{CooldownScalars}}.',
                        },
                    }),
                },
            };
            const source = new LocalDevDataSource();
            function render(tab: string) {
                return renderToStaticMarkup(
                    createElement(EditorProvider, {
                        source,
                        loaded,
                        children: createElement(
                            Fragment,
                            null,
                            createElement(FieldsIssue),
                            createElement(StatView, {
                                spec,
                                file,
                                request: null,
                                selection: { stat: spec.name, tab, itemKey: null },
                                onNavigate: () => {},
                            }),
                        ),
                    }),
                );
            }
            expect(render('Fields')).toContain('Create curve');
            expect(render('Fields')).toContain('Expected object');
            expect(render('Text')).toContain('Live preview');
            expect(render('Text')).toContain('Expected object');
            expect(render('Text')).toContain(
                'Preview of Source ability and <span class="preview-unresolved">{{CooldownScalars}}</span>.',
            );
        },
    );
});
