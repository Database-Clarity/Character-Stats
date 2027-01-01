import { isSubclassHash, subclassHashes } from '../core/subclasses';
import {
    loadoutCooldown,
    movementSourceAppliesToHeldWeapon,
    movementSourceHasEffect,
    variableEffects,
    type ActivityMode,
    type LoadoutOptions,
    type MovementJumpHeightInput,
} from '../core/calc';
import type {
    Ability,
    HeldWeaponAmmoType,
    MovementSourceEntry,
    Override,
    RuleMatch,
    SuperAbility,
    SuperOverride,
    VariableEffect,
} from '../core/entities';
import { abilities, abilityStats, movement, stats, type AbilityStat, type Stat } from './data';
import { iconFor, type Icon } from './icons';

export const guardians = ['Hunter', 'Titan', 'Warlock'] as const;
export type Guardian = (typeof guardians)[number];
export const elements = ['Arc', 'Solar', 'Void', 'Stasis', 'Strand', 'Prismatic'] as const;
export type Element = (typeof elements)[number];
export type ActiveSource = MovementJumpHeightInput['sources'][number];
/** Every tooltip shows both activities, so nothing in a loadout picks one. */
export const activities = ['PVE', 'PVP'] as const satisfies readonly ActivityMode[];

export interface Loadout {
    guardian: Guardian;
    element: Element;
    /** The six armor stats, 0–200. Mobility is derived from the class and movement sources. */
    points: Record<Stat, number>;
    /** Equipped ability hash per ability stat. */
    equipped: Record<AbilityStat, number>;
    /** Equipped aspect and Exotic override hashes. Class and subclass overrides are implied. */
    overrides: number[];
    /** Equipped passive movement sources and Exotic armor. Weapon perks come from `weapons`. */
    movement: ActiveSource[];
    /** Equipped weapon item hashes, one per slot at most, in slot order. */
    weapons: number[];
    /** The readied weapon: one of `weapons`, or null when none is equipped. */
    held: number | null;
}

/** "Healing Rift - Solar" and "Bastion - Void Aspect" share a name with their other variants. */
export const displayName = (name: string) => name.replace(/ - .*$/, '');

/** Splits "Sublime Transit (Per Audacia 4-Piece)" into the perk name and what carries it. */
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

export function loadoutOptions(loadout: Loadout, activity: ActivityMode): LoadoutOptions {
    return {
        activity,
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

/** Equipped overrides with a rule for this stat's equipped ability in one activity. */
export function appliedOverrides(
    loadout: Loadout,
    stat: AbilityStat,
    activity: ActivityMode,
): (Override | SuperOverride)[] {
    const applied = loadoutCooldown(
        stats[stat].source,
        selectedAbility(loadout, stat),
        loadout.points[stat],
        loadoutOptions(loadout, activity),
    ).appliedOverrides;
    return equippedOverrides(loadout, stat).filter(({ Hash }) => applied.includes(Hash));
}

/** Whether an override reaches this stat's equipped ability in PvE or in PvP. */
export const overrideApplies = (
    loadout: Loadout,
    stat: AbilityStat,
    override: Override | SuperOverride,
) =>
    activities.some((activity) =>
        appliedOverrides(loadout, stat, activity).some(({ Hash }) => Hash === override.Hash),
    );

const classHashes = new Set(movement.Classes.map(({ ClassHash }) => ClassHash));
// These overrides match every ability or abilities shared between classes, so they need an owner.
// Without an element, every subclass of the class can use them.
const overrideOwners: Record<string, [Guardian, Element?]> = {
    'Unbreakable - Prismatic Aspect': ['Titan', 'Prismatic'],
    'Unbreakable - Void Aspect': ['Titan', 'Void'],
    'Touch of Thunder - Arc Aspect': ['Titan', 'Arc'],
    Armamentarium: ['Titan'],
    'Spirit of the Armamentarium - Exotic Class Item Perk': ['Titan', 'Prismatic'],
    "Widow's Silk - Strand Aspect": ['Hunter', 'Strand'],
    "Shinobu's Vow": ['Hunter'],
    'The Sixth Coyote': ['Hunter'],
    'Spirit of the Coyote - Exotic Class Item Perk': ['Hunter', 'Prismatic'],
    'Bleak Watcher - Stasis Aspect': ['Warlock', 'Stasis'],
    'Chaos Accelerant - Void Aspect': ['Warlock', 'Void'],
    'Claws of Ahamkara': ['Warlock'],
    'Spirit of the Claw - Exotic Class Item Perk': ['Warlock', 'Prismatic'],
    'Eye of Another World': ['Warlock'],
    'Nothing Manacles': ['Warlock'],
    'Osmiomancy Gloves': ['Warlock'],
    'Starfire Protocol': ['Warlock'],
};

export interface EquippableOverride {
    /** Every stat with rules for this item. Eye of Another World has some in three. */
    stats: AbilityStat[];
    override: Override | SuperOverride;
}

/** Aspects and Exotics that can change an ability this class and subclass can equip. */
export function equippableOverrides(guardian: Guardian, element: Element): EquippableOverride[] {
    const subclassHash = subclassHashes[guardian][element];
    const supers = eligibleAbilities('Super', guardian, element);
    const reaches = (match: RuleMatch, ability: Ability | SuperAbility) =>
        (match.Ability === undefined || match.Ability === ability.Hash) &&
        (match.Subclass === undefined || match.Subclass === subclassHash) &&
        (match.Super === undefined || supers.some(({ Hash }) => Hash === match.Super));
    const offered = new Map<number, EquippableOverride>();
    for (const stat of abilityStats) {
        const options = eligibleAbilities(stat, guardian, element);
        for (const override of stats[stat].source.Overrides ?? []) {
            const { Hash, Name, Rules } = override;
            if (classHashes.has(Hash) || isSubclassHash(Hash)) continue;
            const [owner = guardian, subclass = element] = overrideOwners[Name] ?? [];
            if (owner !== guardian || subclass !== element) continue;
            if (!Rules.some(({ Match }) => options.some((ability) => reaches(Match, ability))))
                continue;
            const known = offered.get(Hash);
            if (known) known.stats.push(stat);
            else offered.set(Hash, { stats: [stat], override });
        }
    }
    return [...offered.values()];
}

const movementOwners: Record<string, Guardian> = {
    'St0mp-EE5': 'Hunter',
    'Lucky Pants': 'Hunter',
    'Radiant Dance Machines': 'Hunter',
    Dunemarchers: 'Titan',
    Peacekeepers: 'Titan',
    'Transversive Steps': 'Warlock',
};

/** A movement perk on the weapon itself: it asks for nothing but that weapon being readied. */
const isWeaponPerk = (source: MovementSourceEntry) =>
    source.Activation === 'WhileHeld' &&
    !source.HeldWeaponCategories?.length &&
    source.HeldAmmoType === undefined;

const passiveFirst = (sources: MovementSourceEntry[]) => [
    ...sources.filter(({ Activation }) => Activation === 'Always'),
    ...sources.filter(({ Activation }) => Activation === 'WhileHeld'),
];

/**
 * Movement sources this class and subclass can toggle. Sources every class can use come
 * first, then the class's Exotic armor, then the Void fragment, so a class or subclass change
 * only swaps the end of the list. Weapon perks are not here: a weapon brings its own.
 */
export function equippableMovement(guardian: Guardian, element: Element): MovementSourceEntry[] {
    const fragment = ({ Name }: MovementSourceEntry) => Name === 'Echo of Dilation';
    const worn = movement.Sources.filter((source) => !isWeaponPerk(source));
    const shared = worn.filter(
        (source) => !fragment(source) && movementOwners[source.Name] === undefined,
    );
    const own = worn.filter(({ Name }) => movementOwners[Name] === guardian);
    return [
        ...passiveFirst(shared),
        ...passiveFirst(own),
        ...(element === 'Void' ? worn.filter(fragment) : []),
    ];
}

/** A character wears one Exotic armor piece; every other source stacks freely. */
export function toggleMovement(
    active: ActiveSource[],
    hash: number,
    enabled: boolean,
): ActiveSource[] {
    if (!enabled) return active.filter((source) => source.hash !== hash);
    const slot = (key: number) => {
        const source = movement.Sources.find(({ Hash }) => Hash === key)!;
        return movementOwners[source.Name] ? 'armor' : source.Hash;
    };
    const required = movement.Sources.find(({ Hash }) => Hash === hash)?.RequiredPieces;
    return [
        ...active.filter((source) => slot(source.hash) !== slot(hash)),
        { hash, ...(required === undefined ? {} : { equippedPieces: required }) },
    ];
}

const allOverrides = abilityStats.flatMap((stat) => stats[stat].source.Overrides ?? []);
const overrideFor = (hash: number) => allOverrides.find(({ Hash }) => Hash === hash);
// Exotic armor lists its older versions and its intrinsic plug. Aspects have neither.
const isExoticArmor = (hash: number) => overrideFor(hash)?.AlsoMatches !== undefined;
// An Exotic class item is one armor piece with two of these perks.
const isClassItemPerk = (hash: number) =>
    overrideFor(hash)?.Name.endsWith(' - Exotic Class Item Perk') ?? false;
const isMovementExotic = (hash: number) => {
    const source = movement.Sources.find(({ Hash }) => Hash === hash);
    return source !== undefined && movementOwners[source.Name] !== undefined;
};

/** Equips an aspect or Exotic. Exotic armor takes over from any other Exotic armor piece. */
export function equipOverride(loadout: Loadout, hash: number, enabled: boolean): Loadout {
    const others = loadout.overrides.filter((other) => other !== hash);
    if (!enabled) return { ...loadout, overrides: others };
    if (!isExoticArmor(hash) && !isClassItemPerk(hash))
        return { ...loadout, overrides: [...others, hash] };
    return {
        ...loadout,
        overrides: [
            ...others.filter(
                (other) =>
                    !isExoticArmor(other) && !(isClassItemPerk(other) && !isClassItemPerk(hash)),
            ),
            hash,
        ],
        movement: loadout.movement.filter((source) => !isMovementExotic(source.hash)),
    };
}

/** Equips a movement source, with the same limit of one Exotic armor piece. */
export function equipMovement(loadout: Loadout, hash: number, enabled: boolean): Loadout {
    return {
        ...loadout,
        overrides:
            enabled && isMovementExotic(hash)
                ? loadout.overrides.filter(
                      (other) => !isExoticArmor(other) && !isClassItemPerk(other),
                  )
                : loadout.overrides,
        movement: toggleMovement(loadout.movement, hash, enabled),
    };
}

export const weaponSlots = ['Kinetic', 'Energy', 'Power'] as const;
export type WeaponSlot = (typeof weaponSlots)[number];

/** A weapon as a partner app reads it from the Manifest, plus the movement perk it carries. */
export interface Weapon {
    /** `DestinyInventoryItemDefinition` hash. */
    hash: number;
    name: string;
    slot: WeaponSlot;
    /** The Weapon entry and the weapon-type entry of the item's `itemCategoryHashes`. */
    itemCategoryHashes: number[];
    /** The item's `equippingBlock.ammoType`. */
    ammoType: HeldWeaponAmmoType;
    /** The movement source this weapon's own perk activates while the weapon is readied. */
    movementSourceHash?: number;
    icon: Icon;
}

// Item categories (`DestinyItemCategoryDefinition`): every weapon has the first one, then one for
// its type. Exotics ask for these in `HeldWeaponCategories`, and `VariableEffects` names them.
const WEAPON = 1;
const HAND_CANNON = 6;
const SCOUT_RIFLE = 8;
const FUSION_RIFLE = 9;
const SHOTGUN = 11;
const MACHINE_GUN = 12;
const ROCKET_LAUNCHER = 13;
const LINEAR_FUSION_RIFLE = 1504945536;
const SUBMACHINE_GUN = 3954685534;
const weaponTypes: Record<number, string> = {
    [HAND_CANNON]: 'Hand Cannon',
    [SCOUT_RIFLE]: 'Scout Rifle',
    [SHOTGUN]: 'Shotgun',
    [MACHINE_GUN]: 'Machine Gun',
    [ROCKET_LAUNCHER]: 'Rocket Launcher',
    [LINEAR_FUSION_RIFLE]: 'Linear Fusion Rifle',
    [FUSION_RIFLE]: 'Fusion Rifle',
    [SUBMACHINE_GUN]: 'Submachine Gun',
};

// Movement sources that are a weapon's own perk.
const MIDA_MULTI_TOOL = 1331482397;
const LIGHTWEIGHT_FRAME = 1458010786;
const MIDA_SYNERGY = 2213377102;
const MIDA_SYNERGY_MACRO_TOOL = 1888623310;
const SLEEPER_SIMULANT = 4036115577;
const ONE_THOUSAND_VOICES = 2069224589;

const weaponData: Omit<Weapon, 'icon'>[] = [
    {
        hash: 1331482397,
        name: 'MIDA Multi-Tool',
        slot: 'Kinetic',
        itemCategoryHashes: [WEAPON, SCOUT_RIFLE],
        ammoType: 'Primary',
        movementSourceHash: MIDA_MULTI_TOOL,
    },
    {
        hash: 882778888,
        name: 'Rose',
        slot: 'Kinetic',
        itemCategoryHashes: [WEAPON, HAND_CANNON],
        ammoType: 'Primary',
        movementSourceHash: LIGHTWEIGHT_FRAME,
    },
    {
        hash: 3026836571,
        name: 'Multimach CCX',
        slot: 'Kinetic',
        itemCategoryHashes: [WEAPON, SUBMACHINE_GUN],
        ammoType: 'Primary',
        movementSourceHash: LIGHTWEIGHT_FRAME,
    },
    // No movement perk: it tries Lucky Pants and Radiant Dance Machines on their own.
    {
        hash: 347366834,
        name: 'Ace of Spades',
        slot: 'Kinetic',
        itemCategoryHashes: [WEAPON, HAND_CANNON],
        ammoType: 'Primary',
    },
    {
        hash: 3946054154,
        name: 'MIDA Mini-Tool',
        slot: 'Energy',
        itemCategoryHashes: [WEAPON, SUBMACHINE_GUN],
        ammoType: 'Primary',
        movementSourceHash: MIDA_SYNERGY,
    },
    {
        hash: 2699423382,
        name: 'MIDA Macro-Tool',
        slot: 'Energy',
        itemCategoryHashes: [WEAPON, SHOTGUN],
        ammoType: 'Special',
        movementSourceHash: MIDA_SYNERGY_MACRO_TOOL,
    },
    // The heavy weapons show the flags for what the calculators leave out.
    {
        hash: SLEEPER_SIMULANT,
        name: 'Sleeper Simulant',
        slot: 'Power',
        itemCategoryHashes: [WEAPON, LINEAR_FUSION_RIFLE],
        ammoType: 'Heavy',
        movementSourceHash: SLEEPER_SIMULANT,
    },
    {
        hash: ONE_THOUSAND_VOICES,
        name: 'One Thousand Voices',
        slot: 'Power',
        itemCategoryHashes: [WEAPON, FUSION_RIFLE],
        ammoType: 'Heavy',
        movementSourceHash: ONE_THOUSAND_VOICES,
    },
    {
        hash: 3325463374,
        name: 'Thunderlord',
        slot: 'Power',
        itemCategoryHashes: [WEAPON, MACHINE_GUN],
        ammoType: 'Heavy',
    },
    {
        hash: 1363886209,
        name: 'Gjallarhorn',
        slot: 'Power',
        itemCategoryHashes: [WEAPON, ROCKET_LAUNCHER],
        ammoType: 'Heavy',
    },
];

/**
 * A few real weapons, enough to try every held-weapon rule in the movement data: each weapon
 * perk, both MIDA pairings, the Exotic armor that asks for a weapon type or an ammo type, and
 * every weapon the data flags for a movement change of no fixed size.
 * They are listed in slot order, which is also the order `Loadout.weapons` keeps.
 */
export const weapons: Weapon[] = weaponData.map((weapon) => ({
    ...weapon,
    icon: iconFor(weapon.hash)!,
}));

const findWeapon = (hash: number) => weapons.find((weapon) => weapon.hash === hash);

export const weaponType = ({ itemCategoryHashes }: Weapon) =>
    itemCategoryHashes.map((hash) => weaponTypes[hash]).find(Boolean) ?? 'Weapon';

export const equippedWeapons = (loadout: Loadout) =>
    weapons.filter(({ hash }) => loadout.weapons.includes(hash));

export const heldWeapon = (loadout: Loadout) =>
    loadout.held === null ? undefined : findWeapon(loadout.held);

/**
 * Equips or unequips a weapon. A slot holds one weapon, and while any weapon is equipped one of
 * them is readied: a new weapon takes over from the one it replaces, or from none.
 */
export function toggleWeapon(loadout: Loadout, hash: number, enabled: boolean): Loadout {
    const slot = findWeapon(hash)?.slot;
    const kept = loadout.weapons.filter(
        (other) => other !== hash && !(enabled && findWeapon(other)?.slot === slot),
    );
    const equipped = weapons
        .map((weapon) => weapon.hash)
        .filter((other) => kept.includes(other) || (enabled && other === hash));
    const held =
        loadout.held !== null && equipped.includes(loadout.held)
            ? loadout.held
            : enabled
              ? hash
              : (equipped[0] ?? null);
    return { ...loadout, weapons: equipped, held };
}

/** Readies a weapon, equipping it first if it is not: one click, never a disabled control. */
export const holdWeapon = (loadout: Loadout, hash: number): Loadout => ({
    ...toggleWeapon(loadout, hash, true),
    held: hash,
});

/** What a WhileHeld Exotic needs readied, in words: "Submachine Gun" or "Primary weapon". */
export function heldRequirement(source: MovementSourceEntry): string | undefined {
    const types = (source.HeldWeaponCategories ?? []).map((hash) => weaponTypes[hash] ?? 'weapon');
    if (!types.length && source.HeldAmmoType === undefined) return undefined;
    return [source.HeldAmmoType, types.join(' or ') || 'weapon'].filter(Boolean).join(' ');
}

/** One item behind a movement source, with its icon when this page has one. */
export interface SourceItem {
    name: string;
    icon: Icon | undefined;
}

export interface ResolvedSource {
    entry: MovementSourceEntry;
    /** What the core movement calculators take for this source. */
    input: ActiveSource;
    /** The source changes Mobility or a speed right now. */
    active: boolean;
    /** The item that carries the source, then every item it needs alongside: a combo has two. */
    items: SourceItem[];
    /** The perk's own name, when it is not the name of the item that carries it. */
    perk?: string;
    /** What an equipped source is waiting for before it does anything. */
    needs?: string;
}

const weaponItem = ({ name, icon }: Weapon): SourceItem => ({ name, icon });

/** Names a `BoostRequiresAll` hash: the weapon here with that hash, or the source with it. */
const requiredItem = (hash: number): SourceItem => {
    const weapon = findWeapon(hash);
    if (weapon) return weaponItem(weapon);
    const source = movement.Sources.find(({ Hash }) => Hash === hash);
    return { name: source ? sourceName(source.Name).name : 'another item', icon: iconFor(hash) };
};

const andList = (names: string[]) => names.join(' and ');

/** The readied weapon's own perk, boosted on its own when everything it pairs with is equipped. */
function weaponPerk(loadout: Loadout, weapon: Weapon): ResolvedSource | undefined {
    const entry = movement.Sources.find(({ Hash }) => Hash === weapon.movementSourceHash);
    if (!entry) return undefined;
    const required = entry.BoostRequiresAll ?? [];
    const missing = required.filter((hash) => !loadout.weapons.includes(hash));
    const boosted = required.length > 0 && missing.length === 0;
    const active = movementSourceHasEffect(entry, { boosted });
    const perk = sourceName(entry.Name).name;
    const needs = missing.length
        ? 'Needs ' + andList(missing.map((hash) => requiredItem(hash).name))
        : 'No effect';
    return {
        entry,
        input: { hash: entry.Hash, ...(boosted ? { boosted } : {}) },
        active,
        items: [weaponItem(weapon), ...(boosted ? required.map(requiredItem) : [])],
        ...(perk === weapon.name ? {} : { perk }),
        ...(active ? {} : { needs }),
    };
}

/**
 * Every equipped movement source and whether it is active, in the order the deck lists them:
 * passive sources and Exotic armor, then the readied weapon's own perk. This is the step a
 * partner app does before calling the movement calculators, and nothing in it is set by hand.
 * Exotic armor that asks for a weapon type or an ammo type checks the readied weapon, a paired
 * perk checks the equipped weapons for its partner, and a stowed weapon's perk does nothing.
 */
export function resolveMovement(loadout: Loadout): ResolvedSource[] {
    const held = heldWeapon(loadout);
    const resolved = equippableMovement(loadout.guardian, loadout.element).flatMap(
        (entry): ResolvedSource[] => {
            const input = loadout.movement.find(({ hash }) => hash === entry.Hash);
            if (!input) return [];
            const { name, item } = sourceName(entry.Name);
            const requirement = heldRequirement(entry);
            const pieces = entry.RequiredPieces;
            const needs =
                pieces !== undefined && (input.equippedPieces ?? 0) < pieces
                    ? 'Needs ' + pieces + ' pieces'
                    : !movementSourceAppliesToHeldWeapon(entry, held)
                      ? 'Needs a held ' + requirement
                      : movementSourceHasEffect(
                              entry,
                              input.stacks === undefined ? {} : { stacks: input.stacks },
                          )
                        ? undefined
                        : 'No effect';
            const self = { name, icon: iconFor(entry.PerkHash ?? entry.Hash) };
            return [
                {
                    entry,
                    input,
                    active: needs === undefined,
                    // The readied weapon is half of the combo only when the source asked for it.
                    items: requirement && held && !needs ? [self, weaponItem(held)] : [self],
                    ...(item ? { perk: item } : {}),
                    ...(needs ? { needs } : {}),
                },
            ];
        },
    );
    const perk = held && weaponPerk(loadout, held);
    return perk ? [...resolved, perk] : resolved;
}

/** What the readied weapon also does to movement that the calculated values do not include. */
export const movementFlags = (loadout: Loadout): VariableEffect[] => {
    const held = heldWeapon(loadout);
    const flags = held ? variableEffects(movement, { ...held, hashes: [held.hash] }) : [];
    // The weapon's own flag first, then the one about aiming that every weapon has.
    return flags.sort((a, b) => Number(a.When === 'Aiming') - Number(b.When === 'Aiming'));
};

/** The sources to pass to `movementSpeed` and `movementJumpHeight` for this loadout. */
export const movementSources = (loadout: Loadout): ActiveSource[] =>
    resolveMovement(loadout).flatMap(({ active, input }) => (active ? [input] : []));

/**
 * How a weapon's perk depends on another equipped weapon, for the deck: who its partner is,
 * whether that partner is equipped, and whether the perk does anything without it.
 */
export function weaponPairing(loadout: Loadout, weapon: Weapon) {
    const entry = movement.Sources.find(({ Hash }) => Hash === weapon.movementSourceHash);
    const required = entry?.BoostRequiresAll ?? [];
    if (!entry || !required.length) return undefined;
    return {
        partner: andList(required.map((hash) => requiredItem(hash).name)),
        paired: required.every((hash) => loadout.weapons.includes(hash)),
        inert: !movementSourceHasEffect(entry),
    };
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

/**
 * Switches class or subclass, keeping every ability, override, and source that still fits.
 * Weapons are not tied to a class, so they stay.
 */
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
    movement?: { name: string; stacks?: number }[];
    /** Weapon names. The first one is readied. */
    weapons?: string[];
}

function preset(
    guardian: Guardian,
    element: Element,
    points: Loadout['points'],
    options: PresetOptions,
): Loadout {
    const available = equippableOverrides(guardian, element);
    const unarmed: Loadout = {
        guardian,
        element,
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
        weapons: [],
        held: null,
    };
    return (options.weapons ?? []).reduce(
        (loadout, name) =>
            toggleWeapon(loadout, weapons.find((weapon) => weapon.name === name)!.hash, true),
        unarmed,
    );
}

export const presets: { name: string; loadout: Loadout }[] = [
    {
        // A timed Super, the Warlock grenade bonus, and a shotgun that needs its partner.
        name: 'Solar Warlock · Well',
        loadout: preset(
            'Warlock',
            'Solar',
            { Health: 100, Melee: 55, Grenade: 150, Super: 160, Class: 70, Weapons: 85 },
            {
                abilities: { Super: 'Well of Radiance', Grenade: 'Fusion Grenade' },
                movement: [{ name: 'Transversive Steps' }],
                weapons: ['MIDA Multi-Tool', 'MIDA Macro-Tool'],
            },
        ),
    },
    {
        // Prismatic PvP penalties, an Exotic that changes PvE alone, and a Lightweight weapon.
        name: 'Prismatic Hunter · Nighthawk',
        loadout: preset(
            'Hunter',
            'Prismatic',
            { Health: 100, Melee: 70, Grenade: 60, Super: 80, Class: 130, Weapons: 150 },
            {
                abilities: {
                    Melee: 'Withering Blade',
                    Grenade: 'Grapple',
                    Super: 'Golden Gun: Marksman',
                    // Threaded Specter lengthens this dodge, so the preset shows a real penalty.
                    Class: "Gambler's Dodge",
                },
                overrides: ['Threaded Specter - Prismatic', 'Celestial Nighthawk'],
                weapons: ['Rose', 'MIDA Mini-Tool'],
            },
        ),
    },
    {
        // A dodge with its own PvP cooldown, and Exotic legs that need a Primary weapon readied.
        name: 'Solar Hunter · Dance Machines',
        loadout: preset(
            'Hunter',
            'Solar',
            { Health: 70, Melee: 100, Grenade: 95, Super: 120, Class: 110, Weapons: 60 },
            {
                abilities: {
                    Melee: 'Knife Trick',
                    Grenade: 'Healing Grenade',
                    Super: 'Golden Gun: Deadshot',
                    Class: "Acrobat's Dodge",
                },
                movement: [{ name: 'Radiant Dance Machines' }],
                weapons: ['Ace of Spades', 'MIDA Mini-Tool'],
            },
        ),
    },
    {
        // A PvP-only cooldown penalty, and two combos at once: Exotic legs with a Submachine Gun
        // that is itself paired with MIDA Multi-Tool.
        name: 'Void Titan · Bastion',
        loadout: preset(
            'Titan',
            'Void',
            { Health: 130, Melee: 60, Grenade: 70, Super: 170, Class: 100, Weapons: 90 },
            {
                abilities: {
                    Melee: 'Shield Throw',
                    Grenade: 'Suppressor Grenade',
                    Super: 'Ward of Dawn',
                    Class: 'Towering Barricade',
                },
                overrides: ['Bastion - Void Aspect'],
                movement: [{ name: 'Peacekeepers' }],
                weapons: ['MIDA Mini-Tool', 'MIDA Multi-Tool'],
            },
        ),
    },
    {
        // A melee that recharges faster per stored charge, and an armor set bonus.
        name: 'Prismatic Titan · 3 charges',
        loadout: preset(
            'Titan',
            'Prismatic',
            { Health: 90, Melee: 160, Grenade: 70, Super: 105, Class: 120, Weapons: 45 },
            {
                abilities: {
                    Melee: 'Frenzied Blade',
                    Grenade: 'Shackle Grenade',
                    Super: 'Bladefury',
                    Class: 'Thruster',
                },
                movement: [{ name: 'Sublime Transit (Per Audacia 4-Piece)' }],
                weapons: ['Multimach CCX'],
            },
        ),
    },
];
