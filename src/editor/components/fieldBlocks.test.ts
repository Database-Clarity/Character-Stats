import { describe, expect, it } from 'vitest';
import { movementRulesSpec, statRegistry, type FieldSpec } from '../../core';
import {
    fieldBlocks,
    isSheetField,
    outlineCaptioned,
    outlineSection,
    sectionRuns,
} from './fieldBlocks';

const field = (
    key: string,
    kind: FieldSpec['kind'],
    extra: Partial<FieldSpec> = {},
): FieldSpec => ({
    key,
    kind,
    description: '',
    ...extra,
});
const keys = (blocks: FieldSpec[][]) => blocks.map((block) => block.map((f) => f.key));

describe('values sheet fields', () => {
    it('accepts top-level number, integer and enum fields', () => {
        expect(isSheetField(field('a', 'number'))).toBe(true);
        expect(isSheetField(field('b', 'int'))).toBe(true);
        expect(isSheetField(field('c', 'enum'))).toBe(true);
    });

    it('rejects curves, arrays, text and grouped scalars', () => {
        expect(isSheetField(field('a', 'curve'))).toBe(false);
        expect(isSheetField(field('b', 'numberArray'))).toBe(false);
        expect(isSheetField(field('c', 'localeRef'))).toBe(false);
        expect(isSheetField(field('d', 'number', { group: 'Advanced' }))).toBe(false);
    });
});

describe('field blocks', () => {
    it('joins each run of consecutive scalars into one block, in registry order', () => {
        const fields = [
            field('Curve1', 'curve'),
            field('A', 'number'),
            field('B', 'int'),
            field('C', 'enum'),
            field('Curve2', 'curve'),
            field('D', 'number'),
            field('E', 'number'),
        ];
        expect(keys(fieldBlocks(fields))).toEqual([
            ['Curve1'],
            ['A', 'B', 'C'],
            ['Curve2'],
            ['D', 'E'],
        ]);
    });

    it('keeps a lone scalar as a block of one', () => {
        expect(keys(fieldBlocks([field('Curve', 'curve'), field('A', 'number')]))).toEqual([
            ['Curve'],
            ['A'],
        ]);
    });

    it('never puts grouped fields in a sheet, and a grouped field splits a run', () => {
        const fields = [
            field('A', 'number'),
            field('G', 'number', { group: 'Advanced' }),
            field('B', 'number'),
            field('C', 'number'),
        ];
        expect(keys(fieldBlocks(fields))).toEqual([['A'], ['G'], ['B', 'C']]);
    });

    it('returns one block per field when nothing is a sheet field, and none for no fields', () => {
        expect(keys(fieldBlocks([field('X', 'curve'), field('Y', 'curve')]))).toEqual([
            ['X'],
            ['Y'],
        ]);
        expect(fieldBlocks([])).toEqual([]);
    });

    it('keeps every registry field exactly once', () => {
        for (const fields of [movementRulesSpec.fields, ...statRegistry.map((s) => s.fields)])
            expect(fieldBlocks(fields).flat()).toEqual(fields);
    });
});

describe('outline section captions', () => {
    it('counts runs of equal consecutive sections', () => {
        expect(sectionRuns([])).toBe(0);
        expect(sectionRuns(['a', 'a', 'a'])).toBe(1);
        expect(sectionRuns(['a', 'a', 'b'])).toBe(2);
        expect(sectionRuns(['a', 'a', 'b', 'a'])).toBe(3);
    });

    it('captions only a page that reads as exactly two blocks', () => {
        expect(outlineCaptioned(['Curves', 'Curves'])).toBe(false);
        expect(outlineCaptioned(['Curves', 'Values', 'Values'])).toBe(true);
        expect(outlineCaptioned(['Curves', 'Values', 'Curves'])).toBe(false);
        expect(outlineCaptioned([])).toBe(false);
    });

    it('files curves under Curves and everything else under Values', () => {
        expect(outlineSection(field('a', 'curve'))).toBe('Curves');
        expect(outlineSection(field('b', 'number'))).toBe('Values');
        expect(outlineSection(field('c', 'enum'))).toBe('Values');
    });

    it('leaves an all-curve stat uncaptioned', () => {
        const curvesOnly = statRegistry.find((spec) =>
            spec.fields.every((f) => f.kind === 'curve'),
        );
        if (curvesOnly) expect(outlineCaptioned(curvesOnly.fields.map(outlineSection))).toBe(false);
    });
});
