import { describe, expect, it } from 'vitest';
import { movementSourceAppliesToHeldWeapon } from '../core/calc';
import { subclassHashes } from '../core/subclasses';
import { abilityStats, movement, stats } from './data';
import { guardianIcons, iconFor } from './icons';
import {
    appliedOverrides,
    classHash,
    configureLoadout,
    displayName,
    elements,
    eligibleAbilities,
    equippableMovement,
    equipMovement,
    equipOverride,
    equippableOverrides,
    equippedHashes,
    equippedWeapons,
    guardians,
    heldRequirement,
    heldWeapon,
    holdWeapon,
    movementSources,
    overrideApplies,
    presets,
    resolveMovement,
    selectedAbility,
    sourceName,
    toggleMovement,
    toggleWeapon,
    weaponPairing,
    weaponSlots,
    weaponType,
    weapons,
    type Loadout,
} from './loadout';

const [warlock, hunter, solarHunter, voidTitan, prismaticTitan] = presets.map(
    ({ loadout }) => loadout,
) as [Loadout, Loadout, Loadout, Loadout, Loadout];
const source = (name: string) => movement.Sources.find(({ Name }) => Name === name)!;
const sourceHash = (name: string) => source(name).Hash;
const weapon = (name: string) => weapons.find((entry) => entry.name === name)!;
const names = (list: { Name: string }[]) => list.map(({ Name }) => Name);
const overrideNames = (...[guardian, element]: Parameters<typeof equippableOverrides>) =>
    equippableOverrides(guardian, element).map(({ override }) => override.Name);

/** A loadout with exactly these weapons equipped, the first one readied. */
const armed = (loadout: Loadout, ...held: string[]) =>
    held.reduceRight((next, name) => holdWeapon(next, weapon(name).hash), {
        ...loadout,
        weapons: [],
        held: null,
    } as Loadout);
/** A loadout wearing exactly these movement sources. */
const wearing = (loadout: Loadout, ...worn: string[]): Loadout => ({
    ...loadout,
    movement: worn.reduce(
        (active, name) => toggleMovement(active, sourceHash(name), true),
        [] as Loadout['movement'],
    ),
});
const resolved = (loadout: Loadout, name: string) =>
    resolveMovement(loadout).find(({ entry }) => entry.Name === name);
const cdn = 'https://www.bungie.net/common/destiny2_content/icons/';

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

    it('has no activity setting: every loadout is read in PvE and in PvP at once', () => {
        for (const { name, loadout } of presets) {
            expect(Object.keys(loadout).sort(), name).toEqual([
                'element',
                'equipped',
                'guardian',
                'held',
                'movement',
                'overrides',
                'points',
                'weapons',
            ]);
        }
        const bastion = equippableOverrides('Titan', 'Void').find(
            ({ override }) => override.Name === 'Bastion - Void Aspect',
        )!.override;
        // Bastion lengthens the barricade in PvP alone. It still counts as applying.
        expect(names(appliedOverrides(voidTitan, 'Class', 'PVP'))).toEqual([bastion.Name]);
        expect(overrideApplies(voidTitan, 'Class', bastion)).toBe(true);
        expect(overrideApplies(voidTitan, 'Melee', bastion)).toBe(false);
    });

    it('builds every preset from real abilities, overrides, sources, and weapons', () => {
        expect(presets.map(({ name }) => name)).toEqual([
            'Solar Warlock · Well',
            'Prismatic Hunter · Nighthawk',
            'Solar Hunter · Dance Machines',
            'Void Titan · Bastion',
            'Prismatic Titan · 3 charges',
        ]);
        expect(
            abilityStats.map((stat) => displayName(selectedAbility(warlock, stat).Name)),
        ).toEqual(['Incinerator Snap', 'Fusion Grenade', 'Well of Radiance', 'Healing Rift']);
        expect(hunter).toMatchObject({ guardian: 'Hunter', element: 'Prismatic' });
        expect(selectedAbility(hunter, 'Class').Name).toBe("Gambler's Dodge - Prismatic");
        for (const activity of ['PVE', 'PVP'] as const) {
            // The Prismatic penalty is a Crucible one.
            expect(names(appliedOverrides(hunter, 'Class', activity))).toEqual([
                ...(activity === 'PVP' ? ['Prismatic Hunter - Subclass'] : []),
                'Threaded Specter - Prismatic',
            ]);
        }
        expect(selectedAbility(solarHunter, 'Class').Name).toBe("Acrobat's Dodge");
        expect(selectedAbility(voidTitan, 'Super').Name).toBe('Ward of Dawn');
        expect(selectedAbility(prismaticTitan, 'Melee')).toMatchObject({
            Name: 'Frenzied Blade - Prismatic',
            ChargeBasedScaling: [expect.any(Number), expect.any(Number), expect.any(Number)],
        });
        expect(prismaticTitan.movement).toEqual([
            { hash: sourceHash('Sublime Transit (Per Audacia 4-Piece)'), equippedPieces: 4 },
        ]);
        // Weapons are listed held first in a preset, and stored in slot order.
        const armory = (loadout: Loadout) => [
            heldWeapon(loadout)?.name,
            ...equippedWeapons(loadout).map(({ name }) => name),
        ];
        expect(armory(warlock)).toEqual(['MIDA Multi-Tool', 'MIDA Multi-Tool', 'MIDA Macro-Tool']);
        expect(armory(hunter)).toEqual(['Rose', 'Rose', 'MIDA Mini-Tool']);
        expect(armory(solarHunter)).toEqual(['Ace of Spades', 'Ace of Spades', 'MIDA Mini-Tool']);
        expect(armory(voidTitan)).toEqual(['MIDA Mini-Tool', 'MIDA Multi-Tool', 'MIDA Mini-Tool']);
        expect(armory(prismaticTitan)).toEqual(['Multimach CCX', 'Multimach CCX']);
        // Between them the presets show a combo of every kind.
        const combos = presets.flatMap(({ loadout }) =>
            resolveMovement(loadout)
                .filter(({ active, items }) => active && items.length > 1)
                .map(({ items }) => items.map(({ name }) => name).join(' + ')),
        );
        expect(combos).toEqual([
            'Radiant Dance Machines + Ace of Spades',
            'Peacekeepers + MIDA Mini-Tool',
            'MIDA Mini-Tool + MIDA Multi-Tool',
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
        expect(names(appliedOverrides(warlock, 'Grenade', 'PVE'))).toEqual(['Warlock']);
        expect(names(appliedOverrides(prismaticTitan, 'Melee', 'PVE'))).toEqual([
            'Prismatic Titan - Subclass',
        ]);
        const hammer = eligibleAbilities('Melee', 'Titan', 'Prismatic').find(({ Name }) =>
            Name.startsWith('Hammer Strike'),
        )!;
        expect(
            appliedOverrides(
                { ...prismaticTitan, equipped: { ...prismaticTitan.equipped, Melee: hammer.Hash } },
                'Melee',
                'PVE',
            ),
        ).toEqual([]);
    });

    it('offers only the aspects and Exotics a class and subclass can use', () => {
        expect(overrideNames('Titan', 'Void')).toEqual([
            'Second Chance',
            'Armamentarium',
            'Unbreakable - Void Aspect',
            'Arbor Warden',
            'Bastion - Void Aspect',
        ]);
        expect(overrideNames('Titan', 'Arc')).toEqual([
            'Armamentarium',
            'Touch of Thunder - Arc Aspect',
            'Arbor Warden',
        ]);
        expect(overrideNames('Warlock', 'Stasis')).toEqual([
            'Claws of Ahamkara',
            'Eye of Another World',
            'Bleak Watcher - Stasis Aspect',
            'Osmiomancy Gloves',
        ]);
        expect(overrideNames('Warlock', 'Void')).toEqual([
            'Claws of Ahamkara',
            'Eye of Another World',
            'Chaos Accelerant - Void Aspect',
            'Nothing Manacles',
        ]);
        expect(overrideNames('Hunter', 'Stasis')).toEqual(['Mask of Bakris', 'The Sixth Coyote']);
        expect(overrideNames('Hunter', 'Prismatic')).toEqual([
            'Omnioculus',
            'Ophidia Spathe',
            'Celestial Nighthawk',
            'Mask of Bakris',
            'Spirit of the Coyote - Exotic Class Item Perk',
            'The Sixth Coyote',
            'Threaded Specter - Prismatic',
        ]);
        expect(overrideNames('Warlock', 'Arc')).toEqual([
            'Claws of Ahamkara',
            'Eye of Another World',
        ]);
        // One Exotic with rules in three stats is one checkbox.
        expect(
            equippableOverrides('Warlock', 'Arc').find(
                ({ override }) => override.Name === 'Eye of Another World',
            )!.stats,
        ).toEqual(['Melee', 'Grenade', 'Class']);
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

    it('drops what a new class or subclass cannot equip, and keeps the weapons', () => {
        const solar = configureLoadout(voidTitan, 'Titan', 'Solar');
        expect(solar.overrides).toEqual([]);
        expect(names(resolveMovement(solar).map(({ entry }) => entry))).toContain('Peacekeepers');
        const voidHunter = wearing(
            configureLoadout(hunter, 'Hunter', 'Void'),
            'Enhanced Athletics',
            'Echo of Dilation',
            'Radiant Dance Machines',
        );
        const moved = configureLoadout(voidHunter, 'Warlock', 'Arc');
        // The fragment is Void and the Exotic is Hunter-only. Weapons are tied to neither.
        expect(moved.movement).toEqual([{ hash: sourceHash('Enhanced Athletics') }]);
        expect(moved.overrides).toEqual([]);
        expect(moved.weapons).toEqual(hunter.weapons);
        expect(moved.held).toBe(hunter.held);
    });

    it('wears one Exotic armor piece across ability and movement Exotics', () => {
        const hashOf = (name: string) =>
            guardians
                .flatMap((guardian) =>
                    elements.flatMap((element) => equippableOverrides(guardian, element)),
                )
                .find(({ override }) => override.Name === name)!.override.Hash;
        const wornOverrides = (loadout: Loadout) =>
            loadout.overrides.map((hash) =>
                ['Bastion - Void Aspect', 'Arbor Warden', 'Armamentarium'].find(
                    (name) => hashOf(name) === hash,
                ),
            );
        // Bastion is an Aspect: it stays. Arbor Warden takes over from Peacekeepers.
        const arbor = equipOverride(voidTitan, hashOf('Arbor Warden'), true);
        expect(wornOverrides(arbor)).toEqual(['Bastion - Void Aspect', 'Arbor Warden']);
        expect(arbor.movement).toEqual([]);
        const armamentarium = equipOverride(arbor, hashOf('Armamentarium'), true);
        expect(wornOverrides(armamentarium)).toEqual(['Bastion - Void Aspect', 'Armamentarium']);
        const peacekeepers = equipMovement(armamentarium, sourceHash('Peacekeepers'), true);
        expect(wornOverrides(peacekeepers)).toEqual(['Bastion - Void Aspect']);
        expect(peacekeepers.movement).toEqual([{ hash: sourceHash('Peacekeepers') }]);
        // Turning something off, or on without being Exotic armor, leaves the rest alone.
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        expect(wornOverrides(equipMovement(arbor, transit, true))).toEqual(wornOverrides(arbor));
        expect(equipOverride(arbor, hashOf('Bastion - Void Aspect'), false).overrides).toEqual([
            hashOf('Arbor Warden'),
        ]);
        // An Exotic class item is one piece that carries two perks.
        const perks = [
            'Spirit of Hoarfrost - Exotic Class Item Perk',
            'Spirit of the Armamentarium - Exotic Class Item Perk',
        ].map(hashOf);
        const classItem = perks.reduce(
            (loadout, hash) => equipOverride(loadout, hash, true),
            equipOverride(prismaticTitan, hashOf('Arbor Warden'), true),
        );
        expect(classItem.overrides).toEqual(perks);
        expect(equipOverride(classItem, hashOf('Arbor Warden'), true).overrides).toEqual([
            hashOf('Arbor Warden'),
        ]);
    });

    it('wears one Exotic armor piece at a time and stacks everything else', () => {
        const athletics = sourceHash('Enhanced Athletics');
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        const stompees = sourceHash('St0mp-EE5');
        const luckyPants = sourceHash('Lucky Pants');
        let active = toggleMovement([], stompees, true);
        active = toggleMovement(active, athletics, true);
        active = toggleMovement(active, transit, true);
        expect(active).toEqual([
            { hash: stompees },
            { hash: athletics },
            { hash: transit, equippedPieces: 4 },
        ]);
        active = toggleMovement(active, luckyPants, true);
        expect(active.map(({ hash }) => hash)).toEqual([athletics, transit, luckyPants]);
        expect(toggleMovement(active, transit, false).map(({ hash }) => hash)).toEqual([
            athletics,
            luckyPants,
        ]);
    });

    it('lists shared movement sources first and leaves weapon perks to the weapons', () => {
        expect(names(equippableMovement('Warlock', 'Arc'))).toEqual([
            'Enhanced Athletics',
            'Sublime Transit (Per Audacia 4-Piece)',
            'Transversive Steps',
        ]);
        expect(names(equippableMovement('Hunter', 'Void'))).toEqual([
            'Enhanced Athletics',
            'Sublime Transit (Per Audacia 4-Piece)',
            'St0mp-EE5',
            'Lucky Pants',
            'Radiant Dance Machines',
            'Echo of Dilation',
        ]);
        expect(names(equippableMovement('Titan', 'Solar'))).toEqual([
            'Enhanced Athletics',
            'Sublime Transit (Per Audacia 4-Piece)',
            'Dunemarchers',
            'Peacekeepers',
        ]);
        // Every source is either worn by some class or carried by one of the weapons.
        const worn = new Set(
            guardians.flatMap((guardian) =>
                elements.flatMap((element) => names(equippableMovement(guardian, element))),
            ),
        );
        const carried = new Set(weapons.map(({ movementSourceHash }) => movementSourceHash));
        for (const { Name, Hash } of movement.Sources) {
            expect(worn.has(Name) !== carried.has(Hash), Name).toBe(true);
        }
        for (const hash of carried) {
            if (hash === undefined) continue;
            const perk = movement.Sources.find(({ Hash }) => Hash === hash)!;
            expect(perk.Activation).toBe('WhileHeld');
            expect(heldRequirement(perk)).toBeUndefined();
        }
    });

    it('splits source names into the perk and the item that carries it', () => {
        expect(sourceName('Sublime Transit (Per Audacia 4-Piece)')).toEqual({
            name: 'Sublime Transit',
            item: 'Per Audacia 4-Piece',
        });
        expect(sourceName('Lightweight Frame')).toEqual({ name: 'Lightweight Frame' });
        expect(sourceName('St0mp-EE5')).toEqual({ name: 'St0mp-EE5' });
        expect(displayName('Golden Gun: Marksman - Prismatic')).toBe('Golden Gun: Marksman');
        expect(displayName('Spirit of Hoarfrost - Exotic Class Item Perk')).toBe(
            'Spirit of Hoarfrost',
        );
    });
});

describe('weapons', () => {
    it('describes ten real weapons the way the Manifest does', () => {
        expect(
            weapons.map(({ name, slot, ammoType, ...rest }) => [
                name,
                slot,
                weaponType(rest as (typeof weapons)[number]),
                ammoType,
            ]),
        ).toEqual([
            ['MIDA Multi-Tool', 'Kinetic', 'Scout Rifle', 'Primary'],
            ['Rose', 'Kinetic', 'Hand Cannon', 'Primary'],
            ['Multimach CCX', 'Kinetic', 'Submachine Gun', 'Primary'],
            ['Ace of Spades', 'Kinetic', 'Hand Cannon', 'Primary'],
            ['MIDA Mini-Tool', 'Energy', 'Submachine Gun', 'Primary'],
            ['MIDA Macro-Tool', 'Energy', 'Shotgun', 'Special'],
            ['Sleeper Simulant', 'Power', 'Linear Fusion Rifle', 'Heavy'],
            ['One Thousand Voices', 'Power', 'Fusion Rifle', 'Heavy'],
            ['Thunderlord', 'Power', 'Machine Gun', 'Heavy'],
            ['Gjallarhorn', 'Power', 'Rocket Launcher', 'Heavy'],
        ]);
        expect(new Set(weapons.map(({ hash }) => hash)).size).toBe(10);
        for (const { name, hash, slot, itemCategoryHashes, icon } of weapons) {
            expect(Number.isInteger(hash) && hash > 0, name).toBe(true);
            expect(weaponSlots).toContain(slot);
            expect(itemCategoryHashes).toHaveLength(2);
            expect(itemCategoryHashes[0]).toBe(1);
            expect(icon.src.startsWith(cdn), name).toBe(true);
            expect(icon).toEqual(iconFor(hash));
        }
        expect(
            weapons.map(({ movementSourceHash }) =>
                movementSourceHash === undefined
                    ? undefined
                    : movement.Sources.find(({ Hash }) => Hash === movementSourceHash)!.Name,
            ),
        ).toEqual([
            'MIDA Multi-Tool',
            'Lightweight Frame',
            'Lightweight Frame',
            undefined,
            'MIDA Synergy',
            'MIDA Synergy (Macro-Tool)',
            'Sleeper Simulant',
            'One Thousand Voices',
            undefined,
            undefined,
        ]);
    });

    it('equips one weapon per slot, several at once, and always readies one of them', () => {
        const unarmed: Loadout = { ...warlock, weapons: [], held: null };
        expect(heldWeapon(unarmed)).toBeUndefined();
        const rose = toggleWeapon(unarmed, weapon('Rose').hash, true);
        expect(rose.held).toBe(weapon('Rose').hash);
        // A second slot adds a weapon without taking the first one out of the hand.
        const both = toggleWeapon(rose, weapon('MIDA Macro-Tool').hash, true);
        expect(equippedWeapons(both).map(({ name }) => name)).toEqual(['Rose', 'MIDA Macro-Tool']);
        expect(heldWeapon(both)?.name).toBe('Rose');
        // The same slot swaps, and the newcomer takes over a hand that was holding the old one.
        const swapped = toggleWeapon(both, weapon('Ace of Spades').hash, true);
        expect(equippedWeapons(swapped).map(({ name }) => name)).toEqual([
            'Ace of Spades',
            'MIDA Macro-Tool',
        ]);
        expect(heldWeapon(swapped)?.name).toBe('Ace of Spades');
        // Storage is in slot order, whatever the order of the clicks.
        const reversed = toggleWeapon(
            toggleWeapon(unarmed, weapon('MIDA Mini-Tool').hash, true),
            weapon('MIDA Multi-Tool').hash,
            true,
        );
        expect(reversed.weapons).toEqual([
            weapon('MIDA Multi-Tool').hash,
            weapon('MIDA Mini-Tool').hash,
        ]);
        expect(heldWeapon(reversed)?.name).toBe('MIDA Mini-Tool');
        // Putting the held weapon away readies the one that is left, then none.
        const stowed = toggleWeapon(swapped, weapon('Ace of Spades').hash, false);
        expect(heldWeapon(stowed)?.name).toBe('MIDA Macro-Tool');
        expect(toggleWeapon(stowed, weapon('MIDA Macro-Tool').hash, false)).toMatchObject({
            weapons: [],
            held: null,
        });
        expect(toggleWeapon(unarmed, weapon('Rose').hash, false)).toEqual(unarmed);
    });

    it('switches the held weapon, equipping it first when it is not', () => {
        const switched = holdWeapon(voidTitan, weapon('MIDA Multi-Tool').hash);
        expect(switched.weapons).toEqual(voidTitan.weapons);
        expect(heldWeapon(switched)?.name).toBe('MIDA Multi-Tool');
        expect(holdWeapon(switched, weapon('MIDA Mini-Tool').hash)).toEqual(voidTitan);
        const picked = holdWeapon(voidTitan, weapon('Rose').hash);
        expect(equippedWeapons(picked).map(({ name }) => name)).toEqual(['Rose', 'MIDA Mini-Tool']);
        expect(heldWeapon(picked)?.name).toBe('Rose');
    });
});

describe('movement source resolution', () => {
    it('counts only the held weapon: a stowed weapon gives nothing', () => {
        const held = armed({ ...warlock, movement: [] }, 'Rose', 'MIDA Mini-Tool');
        expect(resolveMovement(held).map(({ entry }) => entry.Name)).toEqual(['Lightweight Frame']);
        expect(movementSources(held)).toEqual([{ hash: sourceHash('Lightweight Frame') }]);
        const switched = holdWeapon(held, weapon('MIDA Mini-Tool').hash);
        expect(movementSources(switched)).toEqual([{ hash: sourceHash('MIDA Synergy') }]);
        // Ace of Spades has no movement perk, and no weapon means no weapon perk.
        expect(movementSources(armed({ ...warlock, movement: [] }, 'Ace of Spades'))).toEqual([]);
        expect(movementSources({ ...warlock, movement: [], weapons: [], held: null })).toEqual([]);
    });

    it('never counts MIDA Macro-Tool without MIDA Multi-Tool', () => {
        const alone = armed({ ...warlock, movement: [] }, 'MIDA Macro-Tool');
        const perk = resolved(alone, 'MIDA Synergy (Macro-Tool)')!;
        expect(perk).toMatchObject({ active: false, needs: 'Needs MIDA Multi-Tool' });
        expect(perk.items.map(({ name }) => name)).toEqual(['MIDA Macro-Tool']);
        expect(movementSources(alone)).toEqual([]);
        expect(weaponPairing(alone, weapon('MIDA Macro-Tool'))).toEqual({
            partner: 'MIDA Multi-Tool',
            paired: false,
            inert: true,
        });
        // A Kinetic weapon that is not its partner changes nothing.
        const wrong = armed({ ...warlock, movement: [] }, 'MIDA Macro-Tool', 'Rose');
        expect(movementSources(wrong)).toEqual([]);
    });

    it('pairs MIDA Macro-Tool with MIDA Multi-Tool by itself, as one combo of two items', () => {
        const paired = armed({ ...warlock, movement: [] }, 'MIDA Macro-Tool', 'MIDA Multi-Tool');
        const perk = resolved(paired, 'MIDA Synergy (Macro-Tool)')!;
        expect(perk.active).toBe(true);
        expect(perk.needs).toBeUndefined();
        expect(perk.input).toEqual({
            hash: sourceHash('MIDA Synergy (Macro-Tool)'),
            boosted: true,
        });
        expect(perk.items).toEqual([
            { name: 'MIDA Macro-Tool', icon: weapon('MIDA Macro-Tool').icon },
            { name: 'MIDA Multi-Tool', icon: weapon('MIDA Multi-Tool').icon },
        ]);
        expect(perk.perk).toBe('MIDA Synergy');
        expect(weaponPairing(paired, weapon('MIDA Macro-Tool'))).toMatchObject({ paired: true });
        // The preset has both equipped with the scout rifle readied: its own perk, no combo.
        expect(
            resolveMovement(warlock).map(({ entry, items }) => [entry.Name, items.length]),
        ).toEqual([
            ['Transversive Steps', 1],
            ['MIDA Multi-Tool', 1],
        ]);
    });

    it('boosts MIDA Mini-Tool with its partner and leaves it working without', () => {
        const alone = armed({ ...warlock, movement: [] }, 'MIDA Mini-Tool');
        expect(resolved(alone, 'MIDA Synergy')).toMatchObject({
            active: true,
            input: { hash: sourceHash('MIDA Synergy') },
            items: [{ name: 'MIDA Mini-Tool' }],
        });
        expect(weaponPairing(alone, weapon('MIDA Mini-Tool'))).toEqual({
            partner: 'MIDA Multi-Tool',
            paired: false,
            inert: false,
        });
        const paired = armed({ ...warlock, movement: [] }, 'MIDA Mini-Tool', 'MIDA Multi-Tool');
        expect(resolved(paired, 'MIDA Synergy')).toMatchObject({
            active: true,
            input: { boosted: true },
            items: [{ name: 'MIDA Mini-Tool' }, { name: 'MIDA Multi-Tool' }],
        });
        // Weapons with no partner in the data have no pairing to report.
        expect(weaponPairing(paired, weapon('MIDA Multi-Tool'))).toBeUndefined();
        expect(weaponPairing(paired, weapon('Ace of Spades'))).toBeUndefined();
    });

    it('activates Exotic armor from the held weapon it asks for, with both icons', () => {
        const cases = [
            ['Titan', 'Peacekeepers', 'Multimach CCX', 'MIDA Multi-Tool', 'Submachine Gun'],
            ['Hunter', 'Lucky Pants', 'Ace of Spades', 'MIDA Mini-Tool', 'Hand Cannon'],
            ['Hunter', 'Radiant Dance Machines', 'Rose', 'MIDA Macro-Tool', 'Primary weapon'],
        ] as const;
        for (const [guardian, armor, right, wrong, requirement] of cases) {
            const worn = wearing(configureLoadout(warlock, guardian, 'Solar'), armor);
            const entry = source(armor);
            expect(heldRequirement(entry)).toBe(requirement);
            const matched = armed(worn, right, wrong);
            const active = resolved(matched, armor)!;
            expect(active.active, armor).toBe(true);
            expect(active.items).toEqual([
                { name: armor, icon: iconFor(entry.Hash) },
                { name: right, icon: weapon(right).icon },
            ]);
            for (const { icon } of active.items) expect(icon?.src.startsWith(cdn)).toBe(true);
            expect(movementSources(matched)).toContainEqual({ hash: entry.Hash });
            // The same two weapons with the other one in hand: the armor waits.
            const mismatched = holdWeapon(matched, weapon(wrong).hash);
            expect(resolved(mismatched, armor)).toMatchObject({
                active: false,
                needs: 'Needs a held ' + requirement,
                items: [{ name: armor }],
            });
            expect(movementSources(mismatched)).not.toContainEqual({ hash: entry.Hash });
            // With no weapon at all it waits too.
            expect(resolved(armed(worn), armor)).toMatchObject({ active: false });
            // The page's answer is the core helper's answer for the Manifest fields it shows.
            for (const held of weapons) {
                expect(resolved(armed(worn, held.name), armor)!.active).toBe(
                    movementSourceAppliesToHeldWeapon(entry, held),
                );
            }
        }
    });

    it('stacks an armor combo with a weapon combo, in deck order then the weapon', () => {
        expect(
            resolveMovement(voidTitan).map(({ items, perk, input }) => [
                items.map(({ name }) => name).join(' + '),
                perk,
                input.boosted ?? false,
            ]),
        ).toEqual([
            ['Peacekeepers + MIDA Mini-Tool', undefined, false],
            ['MIDA Mini-Tool + MIDA Multi-Tool', 'MIDA Synergy', true],
        ]);
        expect(movementSources(voidTitan)).toEqual([
            { hash: sourceHash('Peacekeepers') },
            { hash: sourceHash('MIDA Synergy'), boosted: true },
        ]);
    });

    it('asks a set bonus for its pieces and shows the set perk, not the armor', () => {
        const transit = source('Sublime Transit (Per Audacia 4-Piece)');
        const full = resolved(prismaticTitan, transit.Name)!;
        expect(full).toMatchObject({ active: true, perk: 'Per Audacia 4-Piece' });
        expect(full.items).toEqual([{ name: 'Sublime Transit', icon: iconFor(transit.PerkHash!) }]);
        expect(full.items[0]!.icon).toBeDefined();
        const short: Loadout = {
            ...prismaticTitan,
            movement: [{ hash: transit.Hash, equippedPieces: 2 }],
        };
        expect(resolved(short, transit.Name)).toMatchObject({
            active: false,
            needs: 'Needs 4 pieces',
        });
    });
});

describe('icons', () => {
    it('has a Manifest icon for every ability a loadout can equip', () => {
        for (const guardian of guardians) {
            for (const element of elements) {
                for (const stat of abilityStats) {
                    for (const { Hash, Name } of eligibleAbilities(stat, guardian, element)) {
                        expect(iconFor(Hash)?.src.startsWith(cdn), Name).toBe(true);
                    }
                }
            }
        }
    });

    it('has an icon for every override, and the class glyph for a class override', () => {
        for (const stat of abilityStats) {
            for (const { Hash, Name } of stats[stat].source.Overrides ?? []) {
                expect(iconFor(Hash), Name).toBeDefined();
            }
        }
        const warlockGrenades = appliedOverrides(warlock, 'Grenade', 'PVE')[0]!;
        expect(warlockGrenades.Hash).toBe(classHash('Warlock'));
        expect(iconFor(warlockGrenades.Hash)).toEqual({ src: guardianIcons.Warlock, mask: true });
        expect(iconFor(classHash('Hunter'))).toEqual({ src: guardianIcons.Hunter, mask: true });
    });

    it('has an icon for every movement source the deck lists', () => {
        for (const guardian of guardians) {
            for (const element of elements) {
                for (const { Hash, PerkHash, Name } of equippableMovement(guardian, element)) {
                    expect(iconFor(PerkHash ?? Hash)?.src.startsWith(cdn), Name).toBe(true);
                }
            }
        }
        expect(iconFor(0)).toBeUndefined();
    });
});
