import { describe, expect, it } from 'vitest';
import { subclassHashes } from '../core/subclasses';
import { abilityStats, movement, stats } from './data';
import {
    MODIFIER_CELLS,
    appliedOverrides,
    classHash,
    configureLoadout,
    displayName,
    elements,
    eligibleAbilities,
    equippableMovement,
    equippableOverrides,
    equippedHashes,
    guardians,
    modifierCells,
    presets,
    selectedAbility,
    sourceName,
    toggleMovement,
    type Loadout,
} from './loadout';

const [warlock, hunter, voidTitan, prismaticTitan] = presets.map(({ loadout }) => loadout) as [
    Loadout,
    Loadout,
    Loadout,
    Loadout,
];
const sourceHash = (name: string) => movement.Sources.find(({ Name }) => Name === name)!.Hash;
const names = (list: { Name: string }[]) => list.map(({ Name }) => Name);
const overrideNames = (...[guardian, element]: Parameters<typeof equippableOverrides>) =>
    equippableOverrides(guardian, element).map(({ override }) => override.Name);

describe('reference loadout', () => {
    it('can equip all four abilities for every class and subclass', () => {
        for (const guardian of guardians) {
            for (const element of elements) {
                const loadout = configureLoadout(warlock, guardian, element);
                for (const stat of abilityStats) {
                    const choices = eligibleAbilities(stat, guardian, element);
                    expect(choices, guardian + ' ' + element + ' ' + stat).not.toHaveLength(0);
                    const selected = selectedAbility(loadout, stat);
                    expect(choices).toContain(selected);
                    expect(selected.Name.endsWith(' - Prismatic')).toBe(element === 'Prismatic');
                    // Selects list abilities by display name, so it must identify one choice.
                    const shown = choices.map(({ Name }) => displayName(Name));
                    expect(new Set(shown).size).toBe(shown.length);
                }
            }
        }
    });

    it('keeps the same abilities by name when only the subclass changes', () => {
        const solar = configureLoadout(warlock, 'Warlock', 'Solar');
        const rift = selectedAbility(solar, 'Class');
        expect(rift.Name).toBe('Healing Rift - Solar');
        const empowering = eligibleAbilities('Class', 'Warlock', 'Solar').find(({ Name }) =>
            Name.startsWith('Empowering'),
        )!;
        const next = configureLoadout(
            { ...solar, equipped: { ...solar.equipped, Class: empowering.Hash } },
            'Warlock',
            'Void',
        );
        expect(selectedAbility(next, 'Class').Name).toBe('Empowering Rift - Void');
        // Well of Radiance has no Void counterpart, so the first Void Super takes its place.
        expect(selectedAbility(next, 'Super')).toBe(
            eligibleAbilities('Super', 'Warlock', 'Void')[0],
        );
    });

    it('builds every preset from real abilities, overrides, and movement sources', () => {
        expect(presets.map(({ name }) => name)).toHaveLength(4);
        expect(
            abilityStats.map((stat) => displayName(selectedAbility(warlock, stat).Name)),
        ).toEqual(['Incinerator Snap', 'Fusion Grenade', 'Well of Radiance', 'Healing Rift']);
        expect(hunter).toMatchObject({ guardian: 'Hunter', element: 'Prismatic', activity: 'PVP' });
        expect(selectedAbility(hunter, 'Class').Name).toBe("Gambler's Dodge - Prismatic");
        expect(names(appliedOverrides(hunter, 'Class'))).toEqual(['Threaded Specter - Prismatic']);
        expect(hunter.movement).toEqual([{ hash: sourceHash('Lightweight Frame') }]);
        expect(selectedAbility(voidTitan, 'Super').Name).toBe('Ward of Dawn');
        expect(names(appliedOverrides(voidTitan, 'Class'))).toEqual(['Bastion - Void Aspect']);
        expect(selectedAbility(prismaticTitan, 'Melee')).toMatchObject({
            Name: 'Frenzied Blade - Prismatic',
            ChargeBasedScaling: [expect.any(Number), expect.any(Number), expect.any(Number)],
        });
        expect(prismaticTitan.movement).toEqual([
            { hash: sourceHash('Sublime Transit (Per Audacia 4-Piece)'), equippedPieces: 4 },
        ]);
    });

    it('passes class, subclass, abilities, and equipped overrides as one hash list', () => {
        expect(equippedHashes(voidTitan)).toEqual([
            classHash('Titan'),
            subclassHashes.Titan.Void,
            ...abilityStats.map((stat) => voidTitan.equipped[stat]),
            ...voidTitan.overrides,
        ]);
        // The class and subclass hashes alone activate the overrides keyed by them.
        expect(names(appliedOverrides(warlock, 'Grenade'))).toEqual(['Warlock']);
        expect(names(appliedOverrides(prismaticTitan, 'Melee'))).toEqual([
            'Prismatic Titan - Subclass',
        ]);
        const hammer = eligibleAbilities('Melee', 'Titan', 'Prismatic').find(({ Name }) =>
            Name.startsWith('Hammer Strike'),
        )!;
        expect(
            appliedOverrides(
                { ...prismaticTitan, equipped: { ...prismaticTitan.equipped, Melee: hammer.Hash } },
                'Melee',
            ),
        ).toEqual([]);
    });

    it('offers only the aspects and Exotics a class and subclass can use', () => {
        expect(overrideNames('Titan', 'Void')).toEqual([
            'Unbreakable - Void Aspect',
            'Barri-nade',
            'Bastion - Void Aspect',
        ]);
        expect(overrideNames('Warlock', 'Stasis')).toEqual(['Bleak Watcher - Stasis Aspect']);
        expect(overrideNames('Hunter', 'Stasis')).toEqual(['Light Shift']);
        expect(overrideNames('Hunter', 'Prismatic')).toEqual([
            'Hawkeye Hack',
            'Light Shift',
            'Threaded Specter - Prismatic',
        ]);
        expect(overrideNames('Warlock', 'Arc')).toEqual([]);
        for (const guardian of guardians) {
            for (const element of elements) {
                const offered = equippableOverrides(guardian, element);
                for (const { override } of offered) {
                    expect(override.Hash).not.toBe(classHash(guardian));
                    expect(override.Hash).not.toBe(subclassHashes[guardian][element]);
                }
            }
        }
        const everyOverride = abilityStats.flatMap((stat) => stats[stat].source.Overrides ?? []);
        const offeredSomewhere = new Set(
            guardians.flatMap((guardian) =>
                elements.flatMap((element) => overrideNames(guardian, element)),
            ),
        );
        expect(
            names(everyOverride).filter(
                (name) => !offeredSomewhere.has(name) && !/^Warlock$| - Subclass$/.test(name),
            ),
        ).toEqual([]);
    });

    it('drops overrides and movement sources that the new class or subclass cannot equip', () => {
        const solar = configureLoadout(voidTitan, 'Titan', 'Solar');
        expect(solar.overrides).toEqual([]);
        const dilation = toggleMovement(hunter.movement, sourceHash('Echo of Dilation'), true);
        const dance = toggleMovement(
            dilation,
            sourceHash('The Dance (Radiant Dance Machines)'),
            true,
        );
        const moved = configureLoadout({ ...hunter, movement: dance }, 'Warlock', 'Arc');
        // Only the Lightweight weapon survives: the fragment is Void and the Exotic is Hunter-only.
        expect(moved.movement).toEqual([{ hash: sourceHash('Lightweight Frame') }]);
        expect(moved.overrides).toEqual([]);
    });

    it('holds one weapon and wears one Exotic armor piece at a time', () => {
        const lightweight = sourceHash('Lightweight Frame');
        const mida = sourceHash('MIDA Synergy');
        const athletics = sourceHash('Enhanced Athletics');
        const stompees = sourceHash('Hydraulic Boosters (St0mp-EE5)');
        const luckyPants = sourceHash('Illegally Modded Holster (Lucky Pants)');
        let active = toggleMovement([], lightweight, true);
        active = toggleMovement(active, athletics, true);
        active = toggleMovement(active, mida, true);
        expect(active.map(({ hash }) => hash)).toEqual([athletics, mida]);
        active = toggleMovement(toggleMovement(active, stompees, true), luckyPants, true);
        expect(active.map(({ hash }) => hash)).toEqual([athletics, mida, luckyPants]);
        expect(toggleMovement(active, mida, false).map(({ hash }) => hash)).toEqual([
            athletics,
            luckyPants,
        ]);
    });

    it('lists shared movement sources first, in one order, and fits the deck grid', () => {
        const shared = names(equippableMovement('Warlock', 'Arc')).slice(0, 8);
        expect(shared.slice(0, 2)).toEqual([
            'Enhanced Athletics',
            'Sublime Transit (Per Audacia 4-Piece)',
        ]);
        for (const guardian of guardians) {
            for (const element of elements) {
                const sources = equippableMovement(guardian, element);
                expect(names(sources).slice(0, 8)).toEqual(shared);
                expect(new Set(sources).size).toBe(sources.length);
                expect(names(sources).includes('Echo of Dilation')).toBe(element === 'Void');
            }
        }
        expect(names(equippableMovement('Warlock', 'Solar'))).toContain(
            'Strange Protractor (Transversive Steps)',
        );
        expect(names(equippableMovement('Titan', 'Solar'))).not.toContain(
            'Strange Protractor (Transversive Steps)',
        );
    });

    it('fits every subclass in the Modifiers grid the deck reserves', () => {
        // Desktop lays the grid out as three columns of six rows; phones stack MODIFIER_CELLS
        // rows. One more override or movement source past 18 cells would grow the deck on a
        // subclass switch, which this test catches first.
        expect(MODIFIER_CELLS).toBeLessThanOrEqual(3 * 6);
        for (const guardian of guardians) {
            for (const element of elements) {
                const cells = modifierCells(guardian, element);
                expect(cells).toBe(
                    Math.max(1, equippableOverrides(guardian, element).length) +
                        1 +
                        equippableMovement(guardian, element).length,
                );
                expect(cells, guardian + ' ' + element).toBeLessThanOrEqual(MODIFIER_CELLS);
            }
        }
        expect(modifierCells('Hunter', 'Void')).toBe(1 + 1 + 12);
        expect(MODIFIER_CELLS).toBe(
            Math.max(...guardians.flatMap((g) => elements.map((e) => modifierCells(g, e)))),
        );
    });

    it('splits source names into the perk and the item that carries it', () => {
        expect(sourceName('Hydraulic Boosters (St0mp-EE5)')).toEqual({
            name: 'Hydraulic Boosters',
            item: 'St0mp-EE5',
        });
        expect(sourceName('Lightweight Frame')).toEqual({ name: 'Lightweight Frame' });
        expect(displayName('Golden Gun: Marksman - Prismatic')).toBe('Golden Gun: Marksman');
        expect(displayName('Spirit of Hoarfrost - Exotic Class Item Perk')).toBe(
            'Spirit of Hoarfrost',
        );
    });
});
