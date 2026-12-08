import { describe, expect, it } from 'vitest';
import { cleanNumber, formatDecimal, formatMovementSpeed, trimDecimal } from '../src/core';

describe('display number formatting', () => {
    it('rounds decimal halves up even when the binary value sits just below them', () => {
        // 7.225 and 7.315 are stored as 7.22499… and 7.31499…; toFixed would print 7.22 and 7.31.
        expect((7.225).toFixed(2)).toBe('7.22');
        expect(formatMovementSpeed(7.225)).toBe('7.23');
        expect(formatMovementSpeed(7.315)).toBe('7.32');
        expect(formatMovementSpeed(9)).toBe('9.00');
        expect(formatMovementSpeed(2.8050000000000006)).toBe('2.81');
        expect(formatDecimal(11.25, 1)).toBe('11.3');
        expect(formatDecimal(0.75, 1)).toBe('0.8');
        expect(formatDecimal(4.883, 2)).toBe('4.88');
        expect(formatDecimal(0, 1)).toBe('0.0');
    });

    it('trims trailing zeros and floating-point noise', () => {
        expect(trimDecimal(0.9000001, 3)).toBe('0.9');
        expect(trimDecimal(1.6666666667, 3)).toBe('1.667');
        expect(trimDecimal(2, 3)).toBe('2');
        expect(cleanNumber(0.9900000000000001)).toBe(0.99);
        expect(cleanNumber(0.5811200000000001)).toBe(0.58112);
        expect(cleanNumber(55.05925925925926)).toBe(55.0593);
        expect(cleanNumber(455)).toBe(455);
    });
});
