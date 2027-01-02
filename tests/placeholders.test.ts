import { describe, expect, it } from 'vitest';
import { statRegistry, validatePlaceholders, type LocaleData } from '../src/core';
import {
    labelParts,
    optionFor,
    parseTemplate,
    placeholderOptions,
    searchOptions,
} from '../src/core/placeholders';
import { replaceRange, typedQuery } from '../src/editor/components/templateText';
import english from '../locale/en.json';

const spec = (name: string) => statRegistry.find((entry) => entry.name === name)!;

describe('placeholder options', () => {
    it('inserts a value together with its unit', () => {
        const options = placeholderOptions('Health.BaseStatTooltip', spec('Health'));
        expect(optionFor(options, 'FlinchResistance')).toEqual({
            key: 'FlinchResistance',
            label: 'Flinch resistance',
            token: '{{FlinchResistance}}{{Percent}}',
        });
        expect(labelParts('Health (HP)')).toEqual({ name: 'Health', unit: 'HP' });
    });

    it('tells a scalar from its square', () => {
        const options = placeholderOptions('Super.BaseStatTooltip', spec('Super'));
        const label = (token: string) => optionFor(options, 'EnergyGainScalar', token)?.label;
        expect(label('{{EnergyGainScalar|ScalarPercent}}')).toBe('PvE energy gain scalar');
        expect(label('{{EnergyGainScalar|SquaredPercent}}')).toBe('PvE energy gain from damage');
    });

    it('offers only what validates, for every string', () => {
        for (const stat of statRegistry)
            for (const key of Object.keys((english as LocaleData)[stat.name] as LocaleData)) {
                const id = stat.name + '.' + key;
                for (const { token } of placeholderOptions(id, stat))
                    expect(
                        validatePlaceholders(
                            token,
                            stat.fields.map((field) => field.key),
                            id,
                        ),
                        id + ' ' + token,
                    ).toEqual([]);
            }
    });

    it('recognises every value the English strings already use, without changing them', () => {
        for (const stat of statRegistry)
            for (const [key, text] of Object.entries(
                (english as LocaleData)[stat.name] as Record<string, unknown>,
            )) {
                if (typeof text !== 'string') continue;
                const segments = parseTemplate(text);
                expect(segments.map((segment) => segment.text).join('')).toBe(text);
                const options = placeholderOptions(stat.name + '.' + key, stat);
                for (const segment of segments)
                    if (segment.kind === 'token')
                        expect(optionFor(options, segment.key), segment.text).toBeDefined();
            }
    });

    it('finds a value by any of its words', () => {
        const options = placeholderOptions('Health.BaseStatTooltip', spec('Health'));
        expect(searchOptions(options, 'orb heal').map(({ key }) => key)).toEqual([
            'OrbOfPowerHealthRestore',
        ]);
        expect(searchOptions(options, 'nothing like it')).toEqual([]);
    });
});

describe('typing in a template', () => {
    it('searches from the brace to the caret and replaces exactly that', () => {
        const text = 'Gives {flin more';
        const query = typedQuery(text, 11)!;
        expect(query).toEqual({ text: 'flin', range: { start: 6, end: 11 } });
        expect(replaceRange(text, query.range, '{{X}}')).toEqual({
            text: 'Gives {{X}} more',
            caret: 11,
        });
        expect(typedQuery('Gives {{X}} more', 16)).toBeUndefined();
    });
});
