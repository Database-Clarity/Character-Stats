import { describe, expect, it } from 'vitest';
import { HASH_MAX_DIGITS, parseHashToken } from './HashInput';

describe('parseHashToken', () => {
    it.each([
        ['', ''],
        ['12345', '12345'],
        ['  123 456 ', undefined],
        ['-123', undefined],
        ['+123', undefined],
        ['1e+21', undefined],
        ['0x1234', undefined],
        ['12x3', undefined],
        ['12\n34', undefined],
        ['１２３', undefined],
        ['0007', '0007'],
        ['4294967295', '4294967295'],
        ['4294967296', undefined],
        ['12345678901', undefined],
    ])('validates the entire token %j', (raw, expected) => {
        expect(parseHashToken(raw)).toBe(expected);
    });

    it('allows the 10 digits of the largest uint32 hash', () => {
        expect(HASH_MAX_DIGITS).toBe('4294967295'.length);
    });
});
