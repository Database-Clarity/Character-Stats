import { describe, expect, it } from 'vitest';
import { compareLoadouts, movementNote, overrideNote, weaponNote } from './changes';
import { movement } from './data';
import {
    elements,
    equippableMovement,
    equippableOverrides,
    guardians,
    configureLoadout,
    presets,
    weapons,
} from './loadout';

const warlock = presets[0]!.loadout;
const source = (name: string) => movement.Sources.find(({ Name }) => Name.startsWith(name))!;
const override = (name: string) =>
    equippableOverrides('Warlock', 'Solar').find(({ override: { Name } }) => Name === name)!
        .override.Hash;
const weapon = (name: string) => weapons.find((entry) => entry.name === name)!;

describe('what an item in the loadout does', () => {
    it('lists nothing when nothing changes', () => {
        expect(compareLoadouts(warlock, warlock)).toEqual([]);
    });

    it('shows every value an override changes, before and after it, equipped or not', () => {
        const note = overrideNote(warlock, override('Starfire Protocol'));
        expect(note).toMatchObject({
            name: 'Starfire Protocol',
            text: ['Works with Fusion Grenade.'],
            sections: [
                {
                    title: 'Grenade',
                    columns: ['PvE', 'PvP'],
                    rows: [
                        {
                            label: 'Passive Cooldown',
                            cells: [
                                { before: '34.8s', after: '32.5s' },
                                { before: '43.5s', after: '40.6s' },
                            ],
                        },
                        { label: 'Maximum Charges', cells: [{ after: '2' }, { after: '2' }] },
                    ],
                },
            ],
        });
        expect(note.idle).toBeUndefined();
    });

    it('says what a source needs before it does anything', () => {
        const loadout = configureLoadout(warlock, 'Titan', 'Void');
        const note = movementNote(loadout, source('Peacekeepers'));
        expect(note.idle).toMatch(/^Needs a held /);
        expect(note.sections).toEqual([]);
    });

    it('measures a weapon against what is in the hand now', () => {
        const note = weaponNote({ ...warlock, weapons: [], held: null }, weapon('Thunderlord'));
        const speed = note.sections.find(({ title }) => title === 'Speed (m/s)')!;
        expect(speed.columns).toEqual(['Standing', 'Crouched']);
        expect(speed.rows.map(({ label }) => label)).toContain('Forward');
    });

    it('has a note for everything every class can equip', () => {
        for (const guardian of guardians)
            for (const element of elements) {
                const loadout = configureLoadout(warlock, guardian, element);
                const notes = [
                    ...equippableOverrides(guardian, element).map((entry) =>
                        overrideNote(loadout, entry.override.Hash),
                    ),
                    ...equippableMovement(guardian, element).map((entry) =>
                        movementNote(loadout, entry),
                    ),
                    ...weapons.map((entry) => weaponNote(loadout, entry)),
                ];
                for (const note of notes) {
                    expect(note.name).toBeTruthy();
                    expect(note.text.join(''), note.name).toBeTruthy();
                    expect(JSON.stringify(note), note.name).not.toMatch(/undefined|NaN|\{\{/);
                }
            }
    });
});
