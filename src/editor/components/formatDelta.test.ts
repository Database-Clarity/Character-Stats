import { describe, expect, it } from 'vitest';
import { formatDelta } from './previewData';

describe('formatDelta', () => {
    it('uses the precision of the values it compares', () => {
        expect(formatDelta(-7.125, 3).text).toBe('−7.125');
        expect(formatDelta(0.2805, 2, { unit: 'm/s' }).text).toBe('+0.28 m/s');
        expect(formatDelta(0.375, 2, { max: 0.392, unit: 'm' }).text).toBe('+0.38–0.39 m');
        expect(formatDelta(2, 0, { unit: 'Mobility' }).text).toBe('+2 Mobility');
    });

    it('separates an exact zero from a change that rounds to zero', () => {
        expect(formatDelta(0, 3)).toMatchObject({ direction: 'zero', text: '—' });
        expect(formatDelta(0.0004, 3)).toMatchObject({ direction: 'approx', text: '≈ 0' });
        expect(formatDelta(-0.004, 2, { max: 0.003 })).toMatchObject({
            direction: 'approx',
            text: '≈ 0',
        });
    });

    it('carries direction in the sign and arrow only', () => {
        expect(formatDelta(1.5, 2)).toMatchObject({ direction: 'increase', arrow: '↑' });
        expect(formatDelta(-1.5, 2)).toMatchObject({ direction: 'decrease', arrow: '↓' });
        expect(formatDelta(-0.5, 2, { max: 0.5 })).toMatchObject({
            direction: 'mixed',
            arrow: '↕',
            text: '−0.50 to +0.50',
        });
        expect(formatDelta(-1.5, 2, { baseline: 'the base cooldown' }).accessibleLabel).toBe(
            'Decrease of 1.50 compared with the base cooldown',
        );
    });
});
