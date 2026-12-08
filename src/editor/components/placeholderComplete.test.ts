import { describe, expect, it } from 'vitest';
import { insertPlaceholder, placeholderMatches, placeholderQuery } from './placeholderComplete';

describe('placeholder autocomplete', () => {
    it('finds the open placeholder before the caret', () => {
        expect(placeholderQuery('Recharge {{Cool', 15)).toEqual({ start: 9, query: 'Cool' });
        expect(placeholderQuery('Recharge {{', 11)).toEqual({ start: 9, query: '' });
        expect(placeholderQuery('Recharge {{Cooldown}} s', 23)).toBeUndefined();
        expect(placeholderQuery('a { b', 5)).toBeUndefined();
    });

    it('ranks prefix matches before substring matches', () => {
        expect(
            placeholderMatches(['BaseCooldown', 'Cooldown', 'ChunkEnergyScalar'], 'cool'),
        ).toEqual(['Cooldown', 'BaseCooldown']);
        expect(placeholderMatches(['A', 'B'], '')).toEqual(['A', 'B']);
    });

    it('inserts a complete placeholder and moves the caret after it', () => {
        expect(insertPlaceholder('Recharge {{Cool s', 9, 15, 'Cooldown')).toEqual({
            text: 'Recharge {{Cooldown}} s',
            caret: 21,
        });
        // Completing inside an existing placeholder reuses its closing braces.
        expect(insertPlaceholder('x {{Co}} y', 2, 6, 'Cooldown')).toEqual({
            text: 'x {{Cooldown}} y',
            caret: 14,
        });
    });
});
