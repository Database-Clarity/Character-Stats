import { subclassHashes } from '../core/subclasses';
import { matchesRule, type ActivityMode, type MovementJumpHeightInput } from '../core/calc';
import type { Ability, SuperAbility } from '../core/entities';
import { abilities, abilityStats, movement, stats, type AbilityStat, type Stat } from './data';

export const guardians = ['Hunter', 'Titan', 'Warlock'] as const;
export type Guardian = (typeof guardians)[number];
export const elements = ['Arc', 'Solar', 'Void', 'Stasis', 'Strand', 'Prismatic'] as const;
export type Element = (typeof elements)[number];
type Equipped = MovementJumpHeightInput['sources'][number];

export interface Loadout {
    guardian: Guardian;
    element: Element;
    activity: ActivityMode;
    points: Record<Stat, number>;
    equipped: Record<AbilityStat, string>;
    overrides: number[];
    movement: Equipped[];
}

// The data describes ability effects; the sandbox supplies a curated list of eligible loadouts.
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

export function ruleContext(loadout: Loadout) {
    return {
        subclassHash: subclassHashes[loadout.guardian][loadout.element],
        superHash: selectedAbility(loadout, 'Super').Hash,
    };
}

// Each pair contains the powered melees and Supers for that element, in default selection order.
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

export function eligibleAbilities(
    stat: AbilityStat,
    guardian: Guardian,
    element: Element,
): (Ability | SuperAbility)[] {
    if (stat === 'Class') {
        const families = {
            Hunter: ["Gambler's Dodge", "Marksman's Dodge", "Acrobat's Dodge"],
            Titan: ['Rally Barricade', 'Towering Barricade', 'Thruster'],
            Warlock: ['Healing Rift', 'Empowering Rift', 'Phoenix Dive'],
        };
        const exclusive = { "Acrobat's Dodge": 'Solar', Thruster: 'Arc', 'Phoenix Dive': 'Solar' };
        return families[guardian].flatMap((name) =>
            abilities.Class.filter(
                (ability) =>
                    ability.Name === `${name} - ${element}` ||
                    (ability.Name === name &&
                        exclusive[name as keyof typeof exclusive] === element),
            ),
        );
    }

    const [melee, superNames] = subclassAbilities[guardian][element];
    const grenade = element === 'Prismatic' ? grenades.Prismatic[guardian] : grenades[element];
    const names = { Grenade: grenade, Melee: melee, Super: superNames }[stat].split('|');
    return names.flatMap((name) =>
        abilities[stat].filter(
            (ability) => ability.Name === (element === 'Prismatic' ? name + ' - Prismatic' : name),
        ),
    );
}

export function selectedAbility(loadout: Loadout, stat: AbilityStat): Ability | SuperAbility {
    return abilities[stat].find((ability) => ability.Name === loadout.equipped[stat])!;
}

export function eligibleOverrides(loadout: Loadout, stat: AbilityStat) {
    const { guardian, element } = loadout;
    const ability = selectedAbility(loadout, stat);
    const context = ruleContext(loadout);
    return (stats[stat].source.Overrides ?? []).filter((override) => {
        if (!override.Rules.some(({ Match }) => matchesRule(Match, ability, context))) return false;
        switch (override.Name) {
            case 'Warlock':
                return guardian === 'Warlock';
            case 'Unbreakable - Prismatic Aspect':
                return guardian === 'Titan' && element === 'Prismatic';
            case 'Unbreakable - Void Aspect':
                return guardian === 'Titan' && element === 'Void';
            case 'Bleak Watcher - Stasis Aspect':
                return guardian === 'Warlock' && element === 'Stasis';
            default:
                return true;
        }
    });
}

export function activeOverrides(loadout: Loadout, stat: AbilityStat) {
    return eligibleOverrides(loadout, stat).filter(
        ({ Hash, AlsoMatches }) =>
            loadout.overrides.includes(Hash) ||
            AlsoMatches?.some((hash) => loadout.overrides.includes(hash)),
    );
}

const movementOwners: Record<string, Guardian> = {
    'Hydraulic Boosters (St0mp-EE5)': 'Hunter',
    'Illegally Modded Holster (Lucky Pants)': 'Hunter',
    'The Dance (Radiant Dance Machines)': 'Hunter',
    'Linear Actuators (Dunemarchers)': 'Titan',
    'Mecha Holster (Peacekeepers)': 'Titan',
    'Strange Protractor (Transversive Steps)': 'Warlock',
};

export function eligibleMovement(guardian: Guardian, element: Element) {
    return movement.Sources.filter(({ Name }) => {
        if (Name === 'Echo of Dilation') return element === 'Void';
        return movementOwners[Name] === undefined || movementOwners[Name] === guardian;
    });
}

export function selectMovement(active: Equipped[], hash: number, enabled: boolean): Equipped[] {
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

export function configureLoadout(loadout: Loadout, guardian: Guardian, element: Element): Loadout {
    const eligible = eligibleMovement(guardian, element);
    const next = {
        ...loadout,
        guardian,
        element,
        equipped: equipFor(guardian, element, loadout.equipped),
        movement: loadout.movement.filter(({ hash }) => eligible.some(({ Hash }) => Hash === hash)),
    };
    return reconcileOverrides(next, loadout);
}

function equipFor(
    guardian: Guardian,
    element: Element,
    preferred: Partial<Loadout['equipped']>,
): Loadout['equipped'] {
    return Object.fromEntries(
        abilityStats.map((stat) => {
            const options = eligibleAbilities(stat, guardian, element);
            return [
                stat,
                options.find(({ Name }) => Name === preferred[stat])?.Name ?? options[0]!.Name,
            ];
        }),
    ) as Loadout['equipped'];
}

export function reconcileOverrides(next: Loadout, previous?: Loadout): Loadout {
    const prior = previous ? abilityStats.flatMap((stat) => eligibleOverrides(previous, stat)) : [];
    const overrides = abilityStats
        .flatMap((stat) => eligibleOverrides(next, stat))
        .filter(
            ({ Hash, Name, AlsoMatches }) =>
                next.overrides.includes(Hash) ||
                AlsoMatches?.some((hash) => next.overrides.includes(hash)) ||
                (!prior.some((entry) => entry.Hash === Hash) &&
                    (Name === 'Warlock' || Name.endsWith(' - Subclass'))),
        )
        .map(({ Hash }) => Hash);
    return { ...next, overrides: [...new Set(overrides)] };
}

function preset(
    guardian: Guardian,
    element: Element,
    activity: ActivityMode,
    points: Loadout['points'],
    equipped: Partial<Loadout['equipped']>,
    sources: { name: string; stacks?: number }[] = [],
): Loadout {
    return reconcileOverrides({
        guardian,
        element,
        activity,
        points,
        equipped: equipFor(guardian, element, equipped),
        overrides: [],
        movement: sources.map(({ name, ...options }) => ({
            hash: movement.Sources.find(({ Name }) => Name === name)!.Hash,
            ...options,
        })),
    });
}

export const presets = [
    {
        name: 'Solar Warlock PvE',
        loadout: preset(
            'Warlock',
            'Solar',
            'PVE',
            { Health: 100, Melee: 55, Grenade: 150, Super: 120, Class: 70, Weapons: 85 },
            { Grenade: 'Fusion Grenade' },
        ),
    },
    {
        name: 'Void Hunter PvP',
        loadout: preset(
            'Hunter',
            'Void',
            'PVP',
            { Health: 100, Melee: 45, Grenade: 80, Super: 70, Class: 120, Weapons: 140 },
            { Grenade: 'Vortex Grenade' },
            [{ name: 'Echo of Dilation' }],
        ),
    },
    {
        name: 'Prismatic Titan',
        loadout: preset(
            'Titan',
            'Prismatic',
            'PVE',
            { Health: 90, Melee: 150, Grenade: 70, Super: 105, Class: 120, Weapons: 45 },
            { Grenade: 'Pulse Grenade - Prismatic', Class: 'Thruster - Prismatic' },
        ),
    },
    {
        name: 'Max Mobility Strand Hunter',
        loadout: preset(
            'Hunter',
            'Strand',
            'PVE',
            { Health: 90, Melee: 100, Grenade: 125, Super: 55, Class: 100, Weapons: 95 },
            {},
            [{ name: 'Enhanced Athletics' }, { name: 'Lightweight Frame' }],
        ),
    },
];
