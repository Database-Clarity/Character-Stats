import { describe, expect, it } from 'vitest';
import { structuredDiff } from './structuredDiff';

describe('curve format changes', () => {
    const segmented = {
        Domain: [100, 102],
        Segments: [
            {
                Type: 'Linear',
                Points: [
                    [100, 2],
                    [102, 4],
                ],
            },
        ],
    };
    it('matches values at the same stat when the stored formats differ', () => {
        expect(structuredDiff(segmented, { Values: [2, 6, 4] })?.changes).toContainEqual({
            label: 'Stat 101',
            before: 3,
            after: 6,
        });
        expect(structuredDiff(segmented, { Values: [2, 3, 4] })?.formatChange).toContain(
            'Samples unchanged',
        );
    });
});
