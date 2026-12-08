import { describe, expect, it } from 'vitest';
import { abilityStats, movement } from './data';
import {
    activeOverrides,
    configureLoadout,
    elements,
    eligibleAbilities,
    eligibleOverrides,
    guardians,
    presets,
    reconcileOverrides,
    selectedAbility,
    selectMovement,
} from './loadout';

describe('reference loadout', () => {
    it('can equip all four abilities for every class and subclass', () => {
        for (const guardian of guardians) {
            for (const element of elements) {
                const loadout = configureLoadout(presets[0]!.loadout, guardian, element);
                for (const stat of abilityStats) {
                    const choices = eligibleAbilities(stat, guardian, element);
                    expect(choices, guardian + ' ' + element + ' ' + stat).not.toHaveLength(0);
                    const selected = selectedAbility(loadout, stat);
                    expect(choices).toContain(selected);
                    expect(selected.Name.endsWith(' - Prismatic')).toBe(element === 'Prismatic');
                }
            }
        }
    });

    it('enables built-in passives and prunes them when the relevant class or ability changes', () => {
        const solar = presets[0]!.loadout;
        const prismatic = presets[2]!.loadout;
        expect(activeOverrides(solar, 'Grenade').map(({ Name }) => Name)).toEqual(['Warlock']);
        expect(eligibleOverrides(solar, 'Grenade').map(({ Name }) => Name)).not.toContain(
            'Unbreakable - Void Aspect',
        );
        expect(activeOverrides(prismatic, 'Melee').map(({ Name }) => Name)).toEqual([
            'Prismatic Titan - Subclass',
        ]);
        const changed = reconcileOverrides(
            {
                ...prismatic,
                equipped: { ...prismatic.equipped, Melee: 'Hammer Strike - Prismatic' },
            },
            prismatic,
        );
        expect(activeOverrides(changed, 'Melee')).toEqual([]);
        const titan = configureLoadout(solar, 'Titan', 'Void');
        expect(eligibleOverrides(titan, 'Grenade').map(({ Name }) => Name)).toEqual([
            'Unbreakable - Void Aspect',
        ]);
        expect(activeOverrides(titan, 'Grenade')).toEqual([]);
    });

    it('selects one readied weapon effect and clears class- or subclass-incompatible movement sources', () => {
        const find = (name: string) => movement.Sources.find(({ Name }) => Name === name)!.Hash;
        const hunter = presets[1]!.loadout;
        const lightweight = find('Lightweight Frame');
        const mida = find('MIDA Synergy');
        const active = selectMovement(
            selectMovement(hunter.movement, lightweight, true),
            mida,
            true,
        );
        expect(active.map(({ hash }) => hash)).toEqual([find('Echo of Dilation'), mida]);
        const arc = configureLoadout({ ...hunter, movement: active }, 'Warlock', 'Arc');
        expect(arc.movement).toEqual([{ hash: mida }]);
        expect(selectMovement(arc.movement, mida, false)).toEqual([]);
    });
});
