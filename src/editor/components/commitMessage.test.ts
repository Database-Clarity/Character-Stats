import { describe, expect, it } from 'vitest';
import { commitMessage } from './commitMessage';

describe('commitMessage', () => {
    it('names the stat and its entities', () => {
        expect(commitMessage([{ stat: 'Class', item: 'Barri-nade' }])).toBe(
            'Update Class: Barri-nade',
        );
        expect(
            commitMessage([
                { stat: 'Class', item: 'Barri-nade' },
                { stat: 'Class', item: 'Barri-nade' },
                { stat: 'Class', item: 'Glacial Guard' },
                { stat: 'Class', item: 'Bastion' },
                { stat: 'Class', item: 'Light Shift' },
            ]),
        ).toBe('Update Class: Barri-nade, Glacial Guard, Bastion and 1 more');
        expect(commitMessage([{ stat: 'Grenade' }])).toBe('Update Grenade');
    });

    it('summarises several stats by count, never by value', () => {
        expect(
            commitMessage([
                { stat: 'Class', item: 'Barri-nade' },
                { stat: 'Grenade' },
                { stat: 'Grenade', item: 'Flux Grenade' },
            ]),
        ).toBe('Update Class (1 item) and Grenade (1 item)');
        expect(
            commitMessage(['Health', 'Melee', 'Grenade', 'Super'].map((stat) => ({ stat }))),
        ).toBe('Update Health, Melee, Grenade and Super');
        expect(commitMessage([])).toBe('');
    });
});
