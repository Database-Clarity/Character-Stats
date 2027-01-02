import { movementWeapon } from '../core/calc';
import type { MovementSourceEntry } from '../core/entities';
import { resolveLocale } from '../core/locale';
import { locale, movement, statIds, type StatId } from './data';
import { iconFor, type Icon } from './icons';
import type { Line } from './lines';
import {
    displayName,
    eligibleAbilities,
    equipMovement,
    equipOverride,
    equippedOverrides,
    heldWeaponInput,
    holdWeapon,
    resolveMovement,
    selectedAbility,
    sourceName,
    toggleWeapon,
    weaponPairing,
    type Loadout,
    type Weapon,
} from './loadout';
import { mobilityTotals } from './mobility';
import { buildTooltip, type TooltipOptions } from './tooltip';

/** One value a choice changes, without the item and with it. A value it adds has no `before`. */
export interface Change {
    label: string;
    cells: readonly ({ before?: string; after: string } | null)[];
}

export interface ChangeSection {
    title: string;
    columns: readonly string[];
    rows: Change[];
}

/** What an item in the loadout does, shown when it is hovered. */
export interface ItemNote {
    name: string;
    icon: Icon | undefined;
    /** What the item does in general. */
    text: string[];
    /** Why it does nothing right now. */
    idle?: string;
    /** Every tooltip value it changes for this loadout. */
    sections: ChangeSection[];
}

export type NoteOptions = Pick<TooltipOptions, 'baseLocale' | 'localeOverrides'>;

interface Value {
    title: string;
    columns: readonly string[];
    label: string;
    texts: readonly (string | null)[];
}

/** A tooltip's values in order, each under its heading. */
function valuesOf(lines: readonly Line[]): Value[] {
    let title = '';
    let columns: readonly string[] = [];
    const values: Value[] = [];
    for (const line of lines) {
        if (line.kind === 'head') ({ label: title, columns } = line);
        if (line.kind === 'row')
            values.push({
                title,
                columns: line.cells.length > 1 ? columns : [],
                label: line.label,
                texts: line.cells.map((cell) => cell?.text ?? null),
            });
    }
    return values;
}

/** Everything that differs between two loadouts, in the tooltips' own names and order. */
export function compareLoadouts(
    without: Loadout,
    withItem: Loadout,
    affected: readonly StatId[] = statIds,
    options: NoteOptions = {},
): ChangeSection[] {
    return affected.flatMap((stat) => {
        const totals = [mobilityTotals(without), mobilityTotals(withItem)];
        // Both sides list PvE and PvP the same way, or their rows would not line up.
        const splitMobility = totals.some(({ PVE, PVP }) => PVE !== PVP);
        const values = (loadout: Loadout) =>
            valuesOf(buildTooltip(loadout, stat, { ...options, splitMobility }).lines);
        const before = values(without);
        const sections: ChangeSection[] = [];
        for (const value of values(withItem)) {
            const old = before.find(
                ({ title, label }) => title === value.title && label === value.label,
            );
            const cells = value.texts.map((after, index) => {
                const from = old?.texts[index];
                if (after === null || after === from) return null;
                return from ? { before: from, after } : { after };
            });
            if (!cells.some(Boolean)) continue;
            const title = stat === 'Mobility' ? value.title : stat;
            let section = sections.find((entry) => entry.title === title);
            if (!section) {
                section = {
                    title,
                    columns: stat === 'Mobility' ? value.columns : ['PvE', 'PvP'],
                    rows: [],
                };
                sections.push(section);
            }
            section.rows.push({ label: value.label, cells });
        }
        // Changes that are the same in PvE and PvP need no columns for the two.
        return sections.map((section) =>
            section.columns[0] === 'PvE' && section.rows.every(({ cells }) => sameCells(cells))
                ? {
                      ...section,
                      columns: [],
                      rows: section.rows.map((row) => ({ ...row, cells: row.cells.slice(0, 1) })),
                  }
                : section,
        );
    });
}

const sameCells = ([first, second]: Change['cells']) =>
    second === undefined || (first?.before === second?.before && first?.after === second?.after);

const text = (localeId: string, { baseLocale = locale, localeOverrides }: NoteOptions) =>
    localeOverrides?.[localeId] ?? resolveLocale(baseLocale, localeId) ?? '';

const list = (names: readonly string[]) =>
    names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);

/** An Aspect, Exotic or class item perk: which abilities it works with and what it does to them. */
export function overrideNote(loadout: Loadout, hash: number, options: NoteOptions = {}): ItemNote {
    const equipped = loadout.overrides.includes(hash);
    const withItem = equipped ? loadout : equipOverride(loadout, hash, true);
    const without = equipped ? equipOverride(loadout, hash, false) : loadout;
    const entries = (['Melee', 'Grenade', 'Super', 'Class'] as const).flatMap((stat) => {
        const override = equippedOverrides(withItem, stat).find(({ Hash }) => Hash === hash);
        return override ? [{ stat, override }] : [];
    });
    const works = entries.map(({ stat, override }) => {
        const all = eligibleAbilities(stat, loadout.guardian, loadout.element);
        const named = all.filter(({ Hash }) =>
            override.Rules.some(
                ({ Match }) => Match.Ability === undefined || Match.Ability === Hash,
            ),
        );
        return {
            stat,
            selected: named.includes(selectedAbility(loadout, stat)),
            text:
                named.length === all.length
                    ? stat === 'Super'
                        ? 'every Super'
                        : `every ${stat} Ability`
                    : list(named.map(({ Name }) => displayName(Name))),
        };
    });
    const sections = compareLoadouts(
        without,
        withItem,
        works.map(({ stat }) => stat),
        options,
    );
    const chosen = list(works.map(({ stat }) => displayName(selectedAbility(loadout, stat).Name)));
    return {
        name: displayName(entries[0]?.override.Name ?? ''),
        icon: iconFor(hash),
        text: works.some(({ text: names }) => names)
            ? ['Works with ' + list(works.map(({ text: names }) => names).filter(Boolean)) + '.']
            : [],
        ...(sections.length ? {} : { idle: 'Changes nothing with ' + chosen + '.' }),
        sections,
    };
}

/** Armor, a mod, a Fragment or a set that changes movement. */
export function movementNote(
    loadout: Loadout,
    source: MovementSourceEntry,
    options: NoteOptions = {},
): ItemNote {
    const equipped = loadout.movement.some(({ hash }) => hash === source.Hash);
    const withItem = equipped ? loadout : equipMovement(loadout, source.Hash, true);
    const without = equipped ? equipMovement(loadout, source.Hash, false) : loadout;
    const needs = resolveMovement(withItem).find(({ entry }) => entry === source)?.needs;
    const sections = compareLoadouts(without, withItem, ['Mobility'], options);
    return {
        name: sourceName(source.Name).name,
        icon: iconFor(source.PerkHash ?? source.Hash),
        text: [text('Movement.Sources.' + source.Hash + '.Description', options)],
        ...(needs
            ? { idle: needs + '.' }
            : sections.length
              ? {}
              : { idle: 'Changes nothing for this loadout.' }),
        sections,
    };
}

/** A weapon in the hand: the movement perk on it, and what its type does to walking. */
export function weaponNote(loadout: Loadout, weapon: Weapon, options: NoteOptions = {}): ItemNote {
    const withItem = holdWeapon(toggleWeapon(loadout, weapon.hash, true), weapon.hash);
    const without =
        loadout.held === weapon.hash ? toggleWeapon(loadout, weapon.hash, false) : loadout;
    const input = heldWeaponInput(withItem);
    const slow =
        input &&
        movementWeapon(movement, input)?.Effects.some(({ Type }) => Type === 'WalkSpeedPenalty');
    const pairing = weaponPairing(withItem, weapon);
    const sections = compareLoadouts(without, withItem, ['Mobility'], options);
    return {
        name: weapon.name,
        icon: iconFor(weapon.hash),
        text: weapon.movementSourceHash
            ? [text('Movement.Sources.' + weapon.movementSourceHash + '.Description', options)]
            : slow
              ? [text('Movement.WalkSpeedPenalty', options)]
              : ['Changes your movement only while aiming.'],
        ...(pairing?.inert ? { idle: 'Needs ' + pairing.partner + '.' } : {}),
        sections,
    };
}
