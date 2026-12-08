import { isSubclassHash, subclassHashes } from '../core/subclasses';
import {
    loadoutCooldown,
    type ActivityMode,
    type LoadoutOptions,
    type MovementJumpHeightInput,
} from '../core/calc';
import type {
    Ability,
    MovementSourceEntry,
    Override,
    RuleMatch,
    SuperAbility,
    SuperOverride,
} from '../core/entities';
import { abilities, abilityStats, movement, stats, type AbilityStat, type Stat } from './data';

export const guardians = ['Hunter', 'Titan', 'Warlock'] as const;
export type Guardian = (typeof guardians)[number];
export const elements = ['Arc', 'Solar', 'Void', 'Stasis', 'Strand', 'Prismatic'] as const;
export type Element = (typeof elements)[number];
export type ActiveSource = MovementJumpHeightInput['sources'][number];

export interface Loadout {
    guardian: Guardian;
    element: Element;
    activity: ActivityMode;
    /** The six armor stats, 0–200. Mobility is derived from the class and movement sources. */
    points: Record<Stat, number>;
    /** Equipped ability hash per ability stat. */
    equipped: Record<AbilityStat, number>;
    /** Equipped aspect and Exotic override hashes. Class and subclass overrides are implied. */
    overrides: number[];
    movement: ActiveSource[];
}

/** "Healing Rift - Solar" and "Bastion - Void Aspect" share a name with their other variants. */
export const displayName = (name: string) => name.replace(/ - .*$/, '');

/** Splits "Hydraulic Boosters (St0mp-EE5)" into the perk name and the item that carries it. */
export function sourceName(name: string): { name: string; item?: string } {
    const match = /^(.*) \((.*)\)$/.exec(name);
    return match ? { name: match[1]!, item: match[2]! } : { name };
}

// The data describes what abilities do, not who can equip them. These lists supply eligibility.
const grenades = {
    Arc: 'Arcbolt Grenade|Flashbang Grenade|Flux Grenade|Lightning Grenade|Pulse Grenade|Skip Grenade|Storm Grenade',
    Solar: 'Firebolt Grenade|Fusion Grenade|Healing Grenade|Incendiary Grenade|Solar Grenade|Swarm Grenade|Thermite Grenade|Tripmine Grenade',
    Void: 'Axion Bolt|Magnetic Grenade|Scatter Grenade|Suppressor Grenade|Void Spike|Void Wall|Vortex Grenade',
    Stasis: 'Coldsnap Grenade|Duskfield Grenade|Glacier Grenade|Shatter Grenade',
    Strand: 'Grapple|Shackle Grenade|Slicewire Grenade|Threadling Grenade',
    Prismatic: {
        Hunter: 'Arcbolt Grenade|Duskfield Grenade|Grapple|Magnetic Grenade|Swarm Grenade',
        Titan: 'Glacier Grenade|Pulse Grenade|Shackle Grenade|Suppressor Grenade|Thermite Grenade',
        Warlock: 'Coldsnap Grenade|Healing Grenade|Storm Grenade|Threadling Grenade|Vortex Grenade',
    },
};

// Each pair lists the powered melees and Supers for that subclass, in default selection order.
const subclassAbilities: Record<Guardian, Record<Element, [string, string]>> = {
    Hunter: {
        Arc: ['Combination Blow|Disorienting Blow', "Gathering Storm|Arc Staff|Storm's Edge"],
        Solar: [
            'Knife Trick|Lightweight Knife|Proximity Explosive Knife|Weighted Throwing Knife',
            'Blade Barrage|Golden Gun: Deadshot|Golden Gun: Marksman',
        ],
        Void: [
            'Snare Bomb|Phantom Surge',
            'Shadowshot: Deadfall|Shadowshot: Moebius Quiver|Spectral Blades',
        ],
        Stasis: ['Withering Blade', 'Silence and Squall'],
        Strand: ['Threaded Spike', 'Silkstrike'],
        Prismatic: [
            'Combination Blow|Knife Trick|Snare Bomb|Threaded Spike|Withering Blade',
            "Golden Gun: Marksman|Shadowshot: Deadfall|Silence and Squall|Silkstrike|Storm's Edge",
        ],
    },
    Titan: {
        Arc: ['Thunderclap|Ballistic Slam|Seismic Strike', 'Thundercrash|Fists of Havoc'],
        Solar: ['Throwing Hammer|Hammer Strike', 'Hammer of Sol|Burning Maul'],
        Void: ['Shield Throw|Shield Bash', 'Twilight Arsenal|Sentinel Shield|Ward of Dawn'],
        Stasis: ['Shiver Strike', 'Glacial Quake'],
        Strand: ['Frenzied Blade', 'Bladefury'],
        Prismatic: [
            'Frenzied Blade|Hammer Strike|Shield Throw|Shiver Strike|Thunderclap',
            'Twilight Arsenal|Bladefury|Glacial Quake|Hammer of Sol|Thundercrash',
        ],
    },
    Warlock: {
        Arc: ['Chain Lightning|Ball Lightning', 'Chaos Reach|Stormtrance'],
        Solar: ['Incinerator Snap|Celestial Fire', 'Well of Radiance|Daybreak|Song of Flame'],
        Void: ['Pocket Singularity', 'Nova Bomb: Cataclysm|Nova Bomb: Vortex|Nova Warp'],
        Stasis: ['Penumbral Blast', "Winter's Wrath"],
        Strand: ['Arcane Needle', 'Needlestorm'],
        Prismatic: [
            'Arcane Needle|Chain Lightning|Incinerator Snap|Penumbral Blast|Pocket Singularity',
            "Song of Flame|Needlestorm|Nova Bomb: Cataclysm|Stormtrance|Winter's Wrath",
        ],
    },
};

const classAbilities: Record<Guardian, string[]> = {
    Hunter: ["Gambler's Dodge", "Marksman's Dodge", "Acrobat's Dodge"],
    Titan: ['Rally Barricade', 'Towering Barricade', 'Thruster'],
    Warlock: ['Healing Rift', 'Empowering Rift', 'Phoenix Dive'],
};
// Outside Prismatic, these class abilities belong to a single subclass.
const singleSubclass: Record<string, Element> = {
    "Acrobat's Dodge": 'Solar',
    Thruster: 'Arc',
    'Phoenix Dive': 'Solar',
};

export function eligibleAbilities(
    stat: AbilityStat,
    guardian: Guardian,
    element: Element,
): (Ability | SuperAbility)[] {
    if (stat === 'Class') {
        return classAbilities[guardian].flatMap((name) =>
            abilities.Class.filter(
                ({ Name }) =>
                    Name === name + ' - ' + element ||
                    (Name === name && singleSubclass[name] === element),
            ),
        );
    }
    const [melee, superNames] = subclassAbilities[guardian][element];
    const grenade = element === 'Prismatic' ? grenades.Prismatic[guardian] : grenades[element];
    const names = { Grenade: grenade, Melee: melee, Super: superNames }[stat].split('|');
    const suffix = element === 'Prismatic' ? ' - Prismatic' : '';
    return names.flatMap((name) => abilities[stat].filter(({ Name }) => Name === name + suffix));
}

export function selectedAbility(loadout: Loadout, stat: AbilityStat): Ability | SuperAbility {
    return abilities[stat].find(({ Hash }) => Hash === loadout.equipped[stat])!;
}

export const classHash = (guardian: Guardian) =>
    movement.Classes.find(({ Name }) => Name === guardian)!.ClassHash;

export function ruleContext(loadout: Loadout) {
    return {
        subclassHash: subclassHashes[loadout.guardian][loadout.element],
        superHash: loadout.equipped.Super,
    };
}

/**
 * Everything a partner app would pass as its equipped hashes: class, subclass, abilities, and the
 * equipped aspects and Exotics. Overrides keyed by a class or subclass hash activate on their own.
 */
export function equippedHashes(loadout: Loadout): number[] {
    return [
        classHash(loadout.guardian),
        subclassHashes[loadout.guardian][loadout.element],
        ...abilityStats.map((stat) => loadout.equipped[stat]),
        ...loadout.overrides,
    ];
}

export function loadoutOptions(loadout: Loadout): LoadoutOptions {
    return {
        activity: loadout.activity,
        activeOverrides: equippedHashes(loadout),
        ...ruleContext(loadout),
    };
}

/** This stat's overrides whose hash or alias is equipped, in source order. */
export function equippedOverrides(
    loadout: Loadout,
    stat: AbilityStat,
): (Override | SuperOverride)[] {
    const equipped = new Set(equippedHashes(loadout));
    return (stats[stat].source.Overrides ?? []).filter(
        ({ Hash, AlsoMatches }) =>
            equipped.has(Hash) || AlsoMatches?.some((hash) => equipped.has(hash)),
    );
}

/** Equipped overrides that change this stat's equipped ability in the current activity. */
export function appliedOverrides(
    loadout: Loadout,
    stat: AbilityStat,
): (Override | SuperOverride)[] {
    const applied = loadoutCooldown(
        stats[stat].source,
        selectedAbility(loadout, stat),
        loadout.points[stat],
        loadoutOptions(loadout),
    ).appliedOverrides;
    return equippedOverrides(loadout, stat).filter(({ Hash }) => applied.includes(Hash));
}

const classHashes = new Set(movement.Classes.map(({ ClassHash }) => ClassHash));
// These overrides match every ability or abilities shared between classes, so they need an owner.
const overrideOwners: Record<string, [Guardian, Element]> = {
    'Unbreakable - Prismatic Aspect': ['Titan', 'Prismatic'],
    'Unbreakable - Void Aspect': ['Titan', 'Void'],
    'Bleak Watcher - Stasis Aspect': ['Warlock', 'Stasis'],
};

/** Aspects and Exotics that can change an ability this class and subclass can equip. */
export function equippableOverrides(guardian: Guardian, element: Element) {
    const subclassHash = subclassHashes[guardian][element];
    const supers = eligibleAbilities('Super', guardian, element);
    const reaches = (match: RuleMatch, ability: Ability | SuperAbility) =>
        (match.Ability === undefined || match.Ability === ability.Hash) &&
        (match.Subclass === undefined || match.Subclass === subclassHash) &&
        (match.Super === undefined || supers.some(({ Hash }) => Hash === match.Super));
    return abilityStats.flatMap((stat) => {
        const options = eligibleAbilities(stat, guardian, element);
        return (stats[stat].source.Overrides ?? [])
            .filter(({ Hash, Name, Rules }) => {
                if (classHashes.has(Hash) || isSubclassHash(Hash)) return false;
                const owner = overrideOwners[Name];
                if (owner && (owner[0] !== guardian || owner[1] !== element)) return false;
                return Rules.some(({ Match }) =>
                    options.some((ability) => reaches(Match, ability)),
                );
            })
            .map((override) => ({ stat, override }));
    });
}

const movementOwners: Record<string, Guardian> = {
    'Hydraulic Boosters (St0mp-EE5)': 'Hunter',
    'Illegally Modded Holster (Lucky Pants)': 'Hunter',
    'The Dance (Radiant Dance Machines)': 'Hunter',
    'Linear Actuators (Dunemarchers)': 'Titan',
    'Mecha Holster (Peacekeepers)': 'Titan',
    'Strange Protractor (Transversive Steps)': 'Warlock',
};

const passiveFirst = (sources: MovementSourceEntry[]) => [
    ...sources.filter(({ Activation }) => Activation === 'Always'),
    ...sources.filter(({ Activation }) => Activation === 'WhileHeld'),
];

/**
 * Movement sources this class and subclass can equip. Sources every Guardian can use come
 * first, then the class's Exotics, then the Void fragment, so a class or subclass change
 * only swaps the end of the list.
 */
export function equippableMovement(guardian: Guardian, element: Element): MovementSourceEntry[] {
    const fragment = ({ Name }: MovementSourceEntry) => Name === 'Echo of Dilation';
    const shared = movement.Sources.filter(
        (source) => !fragment(source) && movementOwners[source.Name] === undefined,
    );
    const own = movement.Sources.filter(({ Name }) => movementOwners[Name] === guardian);
    return [
        ...passiveFirst(shared),
        ...passiveFirst(own),
        ...(element === 'Void' ? movement.Sources.filter(fragment) : []),
    ];
}

/**
 * Cells the deck's Modifiers grid fills for this class and subclass: its overrides (or one line
 * saying it has none), the movement caption, then its movement sources.
 */
export const modifierCells = (guardian: Guardian, element: Element) =>
    Math.max(1, equippableOverrides(guardian, element).length) +
    1 +
    equippableMovement(guardian, element).length;

/** The most cells any class and subclass fills. The deck reserves this many, so none jumps. */
export const MODIFIER_CELLS = Math.max(
    ...guardians.flatMap((guardian) => elements.map((element) => modifierCells(guardian, element))),
);

/** A Guardian wears one Exotic armor piece and holds one weapon; other sources stack freely. */
export function toggleMovement(
    active: ActiveSource[],
    hash: number,
    enabled: boolean,
): ActiveSource[] {
    if (!enabled) return active.filter((source) => source.hash !== hash);
    const slot = (key: number) => {
        const source = movement.Sources.find(({ Hash }) => Hash === key)!;
        if (movementOwners[source.Name]) return 'armor';
        return source.Activation === 'WhileHeld' ? 'weapon' : source.Hash;
    };
    const required = movement.Sources.find(({ Hash }) => Hash === hash)?.RequiredPieces;
    return [
        ...active.filter((source) => slot(source.hash) !== slot(hash)),
        { hash, ...(required === undefined ? {} : { equippedPieces: required }) },
    ];
}

function equipFor(
    guardian: Guardian,
    element: Element,
    preferred: Partial<Record<AbilityStat, string>>,
): Loadout['equipped'] {
    return Object.fromEntries(
        abilityStats.map((stat) => {
            const options = eligibleAbilities(stat, guardian, element);
            const match = options.find(({ Name }) => displayName(Name) === preferred[stat]);
            return [stat, (match ?? options[0]!).Hash];
        }),
    ) as Loadout['equipped'];
}

/** Switches class or subclass, keeping every ability, override, and source that still fits. */
export function configureLoadout(loadout: Loadout, guardian: Guardian, element: Element): Loadout {
    const names = Object.fromEntries(
        abilityStats.map((stat) => [stat, displayName(selectedAbility(loadout, stat).Name)]),
    );
    const overrides = equippableOverrides(guardian, element).map(({ override }) => override.Hash);
    const sources = equippableMovement(guardian, element).map(({ Hash }) => Hash);
    return {
        ...loadout,
        guardian,
        element,
        equipped: equipFor(guardian, element, names),
        overrides: loadout.overrides.filter((hash) => overrides.includes(hash)),
        movement: loadout.movement.filter(({ hash }) => sources.includes(hash)),
    };
}

interface PresetOptions {
    abilities: Partial<Record<AbilityStat, string>>;
    overrides?: string[];
    movement?: { name: string; stacks?: number; boosted?: boolean }[];
}

function preset(
    guardian: Guardian,
    element: Element,
    activity: ActivityMode,
    points: Loadout['points'],
    options: PresetOptions,
): Loadout {
    const available = equippableOverrides(guardian, element);
    return {
        guardian,
        element,
        activity,
        points,
        equipped: equipFor(guardian, element, options.abilities),
        overrides: (options.overrides ?? []).map(
            (name) => available.find(({ override }) => override.Name === name)!.override.Hash,
        ),
        movement: (options.movement ?? []).reduce<ActiveSource[]>((active, { name, ...extra }) => {
            const { Hash } = movement.Sources.find((source) => source.Name === name)!;
            return toggleMovement(active, Hash, true).map((source) =>
                source.hash === Hash ? { ...source, ...extra } : source,
            );
        }, []),
    };
}

export const presets: { name: string; loadout: Loadout }[] = [
    {
        name: 'Solar Warlock · Well',
        loadout: preset(
            'Warlock',
            'Solar',
            'PVE',
            { Health: 100, Melee: 55, Grenade: 150, Super: 160, Class: 70, Weapons: 85 },
            {
                abilities: { Super: 'Well of Radiance', Grenade: 'Fusion Grenade' },
                movement: [{ name: 'Strange Protractor (Transversive Steps)' }],
            },
        ),
    },
    {
        name: 'Prismatic Hunter · PvP',
        loadout: preset(
            'Hunter',
            'Prismatic',
            'PVP',
            { Health: 100, Melee: 70, Grenade: 60, Super: 80, Class: 130, Weapons: 150 },
            {
                abilities: {
                    Melee: 'Withering Blade',
                    Grenade: 'Grapple',
                    Super: 'Golden Gun: Marksman',
                    // Threaded Specter lengthens this dodge, so the preset shows a real penalty.
                    Class: "Gambler's Dodge",
                },
                overrides: ['Threaded Specter - Prismatic', 'Hawkeye Hack'],
                movement: [{ name: 'Lightweight Frame' }],
            },
        ),
    },
    {
        name: 'Void Titan · Bastion PvP',
        loadout: preset(
            'Titan',
            'Void',
            'PVP',
            { Health: 130, Melee: 60, Grenade: 70, Super: 170, Class: 100, Weapons: 90 },
            {
                abilities: {
                    Melee: 'Shield Throw',
                    Grenade: 'Suppressor Grenade',
                    Super: 'Ward of Dawn',
                    Class: 'Towering Barricade',
                },
                overrides: ['Bastion - Void Aspect'],
            },
        ),
    },
    {
        name: 'Prismatic Titan · 3 charges',
        loadout: preset(
            'Titan',
            'Prismatic',
            'PVE',
            { Health: 90, Melee: 160, Grenade: 70, Super: 105, Class: 120, Weapons: 45 },
            {
                abilities: {
                    Melee: 'Frenzied Blade',
                    Grenade: 'Shackle Grenade',
                    Super: 'Bladefury',
                    Class: 'Thruster',
                },
                movement: [{ name: 'Sublime Transit (Per Audacia 4-Piece)' }],
            },
        ),
    },
];
