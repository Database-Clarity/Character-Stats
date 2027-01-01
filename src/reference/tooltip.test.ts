import { describe, expect, it } from 'vitest';
import {
    activityValue,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    movementJumpHeight,
    movementSpeed,
    type ActivityMode,
} from '../core/calc';
import type { Ability, SuperAbility } from '../core/entities';
import { cleanNumber, formatDecimal, formatMovementSpeed, trimDecimal } from '../core/format';
import { resolveLocale } from '../core/locale';
import { subclassHashes } from '../core/subclasses';
import { abilities, abilityStats, fieldValue, locale, movement, statIds, stats } from './data';
import { guardianIcons, iconFor } from './icons';
import {
    classHash,
    configureLoadout,
    displayName,
    eligibleAbilities,
    equipOverride,
    equippableOverrides,
    holdWeapon,
    loadoutOptions,
    movementSources,
    presets,
    selectedAbility,
    toggleMovement,
    weapons,
    type Loadout,
} from './loadout';
import {
    buildTooltip,
    durationNote,
    formatTime,
    mobilityMods,
    neighborColumns,
    showsEnhanced,
    type Line,
    type TooltipModel,
} from './tooltip';

const [warlock, hunter, solarHunter, voidTitan, prismaticTitan] = presets.map(
    ({ loadout }) => loadout,
) as [Loadout, Loadout, Loadout, Loadout, Loadout];
const sourceHash = (name: string) => movement.Sources.find(({ Name }) => Name === name)!.Hash;
const weapon = (name: string) => weapons.find((entry) => entry.name === name)!;
const activities = ['PVE', 'PVP'] as const;
const armorStats = ['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'] as const;
const cdn = 'https://www.bungie.net/common/destiny2_content/icons/';

type Row = Extract<Line, { kind: 'row' }>;
type Mod = Extract<Line, { kind: 'mod' }>;
type Head = Extract<Line, { kind: 'head' }>;
const rows = (model: TooltipModel) =>
    model.lines.filter((line): line is Row => line.kind === 'row');
/** Every row with this label: one when PvE and PvP agree, a PvE row and a PvP row otherwise. */
const findRows = (model: TooltipModel, label: string) => {
    const matches = rows(model).filter((line) => line.label === label);
    if (!matches.length) throw new Error('No row ' + label + ' in ' + model.stat);
    return matches;
};
/** The row for one activity: its tagged row, or the single row that holds in both. */
const findRow = (model: TooltipModel, label: string, activity?: ActivityMode) => {
    const matches = findRows(model, label);
    const tag = activity === 'PVP' ? 'PvP' : 'PvE';
    return matches.find((line) => activity && line.tag === tag) ?? matches[0]!;
};
const current = (model: TooltipModel, label: string, activity?: ActivityMode) =>
    findRow(model, label, activity).cells[1]!;
const cellTexts = (line: Row) => line.cells.map((cell) => cell?.text);
const wideText = (model: TooltipModel, label: string, activity?: ActivityMode) =>
    findRow(model, label, activity).cells[0]!.text;
const mods = (model: TooltipModel) =>
    model.lines.filter((line): line is Mod => line.kind === 'mod');
const heads = (model: TooltipModel) =>
    model.lines.filter((line): line is Head => line.kind === 'head');
const enhancedHead = (model: TooltipModel) =>
    heads(model).find(({ label }) => label === 'Enhanced');
const labels = (model: TooltipModel) => rows(model).map(({ label }) => label);
const texts = (model: TooltipModel) => [
    model.subtitle,
    ...model.summary,
    ...model.lines.flatMap((line) => {
        switch (line.kind) {
            case 'row':
                return [line.label, line.hint, ...line.cells.map((cell) => cell?.text)];
            case 'mod':
                return [line.label, line.note, ...line.effects.map(({ text }) => text)];
            case 'held':
                return [line.label, ...line.options.map(({ name }) => name)];
            case 'note':
                return [line.text];
            case 'head':
                return [line.label, line.hint, ...line.columns];
        }
    }),
];
const withPoints = (loadout: Loadout, points: Partial<Loadout['points']>): Loadout => ({
    ...loadout,
    points: { ...loadout.points, ...points },
});
const withAbility = (loadout: Loadout, stat: (typeof abilityStats)[number], name: string) => {
    const ability = eligibleAbilities(stat, loadout.guardian, loadout.element).find(
        ({ Name }) => displayName(Name) === name,
    )!;
    return { ...loadout, equipped: { ...loadout.equipped, [stat]: ability.Hash } };
};
/** A loadout with exactly these weapons equipped, the first one readied. */
const armed = (loadout: Loadout, ...held: string[]) =>
    held.reduceRight((next, name) => holdWeapon(next, weapon(name).hash), {
        ...loadout,
        weapons: [],
        held: null,
    } as Loadout);
const wearing = (loadout: Loadout, ...worn: string[]): Loadout => ({
    ...loadout,
    movement: worn.reduce(
        (active, name) => toggleMovement(active, sourceHash(name), true),
        [] as Loadout['movement'],
    ),
});

/** Every preset at a spread of stat values, on both sides of 100 and around it. */
function* sweep() {
    for (const { loadout } of presets) {
        for (const points of [0, 25, 50, 75, 90, 91, 100, 101, 125, 150, 175, 200]) {
            const all = Object.fromEntries(
                Object.keys(loadout.points).map((stat) => [stat, points]),
            ) as Loadout['points'];
            yield { ...loadout, points: all };
        }
    }
}

describe('stat tooltip model', () => {
    it('builds all seven tooltips for every preset with finite, resolved text', () => {
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                for (const compare of [true, false]) {
                    const model = buildTooltip(loadout, stat, { compare });
                    expect(model.lines[0]).toMatchObject({ kind: 'head' });
                    for (const text of texts(model)) {
                        expect(text ?? '').not.toMatch(/NaN|undefined|Infinity|\{\{|\}\}/);
                    }
                }
            }
        }
    });

    it('compares ten points either side and drops a neighbor at the stat bounds', () => {
        expect(neighborColumns(150, 200)).toEqual([140, 150, 160]);
        expect(neighborColumns(0, 200)).toEqual([null, 0, 10]);
        expect(neighborColumns(5, 200)).toEqual([0, 5, 15]);
        expect(neighborColumns(200, 200)).toEqual([190, 200, null]);
        const maxed = buildTooltip(withPoints(warlock, { Weapons: 200 }), 'Weapons');
        expect(cellTexts(findRow(maxed, 'Reload Duration'))).toEqual([
            '−10.0%',
            '−10.0%',
            undefined,
        ]);
    });

    it('names the equipped ability under the stat, with its icon', () => {
        for (const { loadout } of presets) {
            for (const stat of abilityStats) {
                const model = buildTooltip(loadout, stat);
                const ability = selectedAbility(loadout, stat);
                expect(model.subtitle).toBe(displayName(ability.Name));
                expect(model.subtitleIcon).toEqual(iconFor(ability.Hash));
                expect(model.subtitleIcon?.src.startsWith(cdn), ability.Name).toBe(true);
                expect(rows(model)[0]).toMatchObject({ label: 'Passive Cooldown', strong: true });
            }
            for (const stat of ['Health', 'Weapons', 'Mobility'] as const) {
                const model = buildTooltip(loadout, stat);
                expect(model.subtitle).toBeUndefined();
                expect(model.subtitleIcon).toBeUndefined();
            }
        }
    });
});

describe('PvE and PvP together', () => {
    it('never dims or hides an activity: one row when they agree, a tagged pair when not', () => {
        let pairs = 0;
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                const model = buildTooltip(loadout, stat);
                model.lines.forEach((line, index) => {
                    expect(line).not.toHaveProperty('muted');
                    if (line.kind !== 'row' || !line.continued) return;
                    pairs++;
                    const above = model.lines[index - 1] as Row;
                    const where = stat + ' ' + line.label;
                    expect(above, where).toMatchObject({ kind: 'row', label: line.label });
                    expect([above.tag, line.tag], where).toEqual(['PvE', 'PvP']);
                    expect(above.continued, where).toBeUndefined();
                    expect(above.layout).toBe(line.layout);
                    // A pair exists only because something reads differently.
                    expect(
                        [cellTexts(above).join(), above.cells.map((cell) => cell?.capped).join()],
                        where,
                    ).not.toEqual(
                        line.hint === undefined
                            ? [cellTexts(line).join(), line.cells.map((c) => c?.capped).join()]
                            : [],
                    );
                });
                // An activity badge is one of the two, and an untagged row is never a half.
                for (const line of rows(model)) {
                    if (line.tag) expect(line.tag).toMatch(/^Pv[EP]$/);
                    else expect(line.continued).toBeUndefined();
                }
            }
        }
        expect(pairs).toBeGreaterThan(100);
    });

    it('builds one model for both activities: the loadout has nothing to switch', () => {
        const model = buildTooltip(warlock, 'Health');
        expect(
            findRows(model, 'Base Health').map(({ tag, cells }) => [tag, cells[0]!.text]),
        ).toEqual([
            ['PvE', '70 HP · 34.12% DR'],
            ['PvP', '100 HP'],
        ]);
        expect(findRows(model, 'Total HP').map(({ tag, cells }) => [tag, cells[1]!.text])).toEqual([
            ['PvE', '200 HP'],
            ['PvP', '230 HP'],
        ]);
        // Values that hold in both activities are said once, with no badge.
        for (const label of [
            'Health from Orbs of Power',
            'ADS Flinch Resistance',
            'Base Shields',
        ]) {
            expect(findRows(model, label)).toHaveLength(1);
            expect(findRow(model, label).tag).toBeUndefined();
        }
    });

    it('shows the cooldown from the core calculator for each activity, in every column', () => {
        for (const { loadout } of presets) {
            for (const stat of ['Melee', 'Grenade', 'Class'] as const) {
                const model = buildTooltip(loadout, stat);
                const ability = selectedAbility(loadout, stat);
                const expected = activities.map((activity) =>
                    model.columns.map((column) => {
                        if (column === null) return null;
                        const { cooldown } = loadoutCooldown(
                            stats[stat].source,
                            ability,
                            column,
                            loadoutOptions(loadout, activity),
                        );
                        return { text: formatTime(cooldown), exact: cleanNumber(cooldown) + 's' };
                    }),
                );
                const [pve, pvp] = expected as [(typeof expected)[0], (typeof expected)[0]];
                // Standard Crucible modes slow every ability, so the two always differ.
                expect(pve.every((cell, index) => cell?.text !== pvp[index]?.text || !cell)).toBe(
                    true,
                );
                expect(findRows(model, 'Passive Cooldown'), stat).toHaveLength(2);
                expect(findRow(model, 'Passive Cooldown', 'PVP').hint).toBe(
                    '×0.8 recharge in Crucible',
                );
                activities.forEach((activity, which) => {
                    const cells = findRow(model, 'Passive Cooldown', activity).cells;
                    expected[which]!.forEach((cell, index) => {
                        if (cell === null) expect(cells[index]).toBeNull();
                        else expect(cells[index]).toMatchObject(cell);
                    });
                });
            }
        }
    });

    it('shows Hunter Mobility as 70 in PvE and 40 in PvP, and splits only what differs', () => {
        const model = buildTooltip(hunter, 'Mobility');
        // Rose's Lightweight Frame adds 20 to each baseline.
        expect(model).toMatchObject({ value: 90, pvpValue: 60, max: 100, hidden: true });
        expect(
            findRows(model, 'Base Mobility').map(({ tag, hint, cells }) => [
                tag,
                hint,
                cells[0]!.text,
            ]),
        ).toEqual([
            ['PvE', 'Hunter', '70'],
            ['PvP', undefined, '40'],
        ]);
        expect(
            findRows(model, 'Effective Mobility').map(({ tag, cells }) => [tag, cells[0]!.text]),
        ).toEqual([
            ['PvE', '90 / 100'],
            ['PvP', '60 / 100'],
        ]);
        for (const direction of ['Forward', 'Backward', 'Sideways'] as const) {
            const input = { classHash: classHash('Hunter'), sources: movementSources(hunter) };
            const speeds = activities.map((activity) =>
                (['Standing', 'Crouched'] as const).map((posture) =>
                    formatMovementSpeed(
                        movementSpeed({ ...input, activity, direction, posture }, movement).speed,
                    ),
                ),
            );
            expect(speeds[0]).not.toEqual(speeds[1]);
            expect(findRows(model, direction).map(cellTexts)).toEqual(speeds);
        }
        // Sprint does not depend on Mobility, so it is one row for both.
        expect(findRows(model, 'Sprint')).toHaveLength(1);
        expect(findRow(model, 'Sprint').tag).toBeUndefined();
        expect(findRows(model, 'Apex Height').map(({ tag }) => tag)).toEqual(['PvE', 'PvP']);

        // A Titan's baseline is the same everywhere: one value and not a single badge.
        const titan = buildTooltip(voidTitan, 'Mobility');
        expect(titan.pvpValue).toBeUndefined();
        expect(rows(titan).filter(({ tag }) => tag)).toEqual([]);
        expect(findRow(titan, 'Base Mobility')).toMatchObject({
            hint: 'Titan',
            cells: [{ text: '0' }],
        });
    });

    it('tags the rows that exist in one activity only, and names PvP targets Players', () => {
        const scoped = new Map<string, Set<string>>();
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                const model = buildTooltip(loadout, stat);
                for (const line of rows(model)) {
                    if (!line.tag) continue;
                    const key = stat + ' ' + line.label;
                    scoped.set(key, (scoped.get(key) ?? new Set()).add(line.tag));
                }
                for (const text of texts(model)) expect(text ?? '').not.toMatch(/Guardian/i);
            }
        }
        const only = (tag: string) =>
            [...scoped].filter(([, tags]) => tags.size === 1 && tags.has(tag)).map(([key]) => key);
        expect(only('PvE').sort()).toEqual([
            'Grenade Grapple Melee vs Bosses',
            'Health Bonus Shields',
            'Weapons Damage vs Bosses & Champions',
            'Weapons Damage vs Minors & Elites',
            'Weapons Large Ammo Brick Chance',
        ]);
        expect(only('PvP')).toEqual(['Weapons Damage vs Players']);
        const weaponsModel = buildTooltip(hunter, 'Weapons');
        expect(findRow(weaponsModel, 'Damage vs Players')).toMatchObject({ tag: 'PvP' });
        expect(current(weaponsModel, 'Damage vs Players')).toEqual({
            text: '+' + formatDecimal(fieldValue('Weapons', 'PVPDamageIncrease', 150), 1) + '%',
            tone: 'gold',
        });
        // The two rows of the boss group sit under its badge.
        const order = labels(weaponsModel);
        expect(order.slice(order.indexOf('Damage vs Bosses & Champions'))).toEqual([
            'Damage vs Bosses & Champions',
            'Primary & Special',
            'Power',
            'Damage vs Players',
            'Large Ammo Brick Chance',
        ]);
        expect(findRow(weaponsModel, 'Primary & Special').indent).toBe(true);
        expect(findRow(weaponsModel, 'Power').indent).toBe(true);
        // Ammo bricks have one size in PvP and Gambit, so the chance does nothing there.
        expect(findRow(weaponsModel, 'Large Ammo Brick Chance')).toMatchObject({
            tag: 'PvE',
            hint: 'not in Gambit',
        });
    });
});

describe('enhanced section', () => {
    it('is worth showing above 100, or when the +10 column reaches 101', () => {
        expect(showsEnhanced(101)).toBe(true);
        expect(showsEnhanced(200, false)).toBe(true);
        expect(showsEnhanced(100)).toBe(true);
        expect(showsEnhanced(91)).toBe(true);
        expect(showsEnhanced(90)).toBe(false);
        expect(showsEnhanced(100, false)).toBe(false);
        expect(showsEnhanced(0)).toBe(false);
    });

    it('is hidden at 100 or below and shown above it, for every armor stat', () => {
        for (const { loadout } of presets) {
            for (const stat of armorStats) {
                const at = (value: number, compare: boolean) =>
                    enhancedHead(
                        buildTooltip(withPoints(loadout, { [stat]: value }), stat, { compare }),
                    );
                for (const value of [0, 50, 90]) {
                    expect(at(value, true), stat + ' ' + value).toBeUndefined();
                    expect(at(value, false), stat + ' ' + value).toBeUndefined();
                }
                // Within ten points of 101 the +10 column previews it, marked as not active.
                for (const value of [91, 100]) {
                    expect(at(value, false), stat + ' ' + value).toBeUndefined();
                    expect(at(value, true), stat + ' ' + value).toMatchObject({
                        hint: '(101–200) · not active yet',
                        tone: 'off',
                    });
                }
                for (const value of [101, 150, 200]) {
                    for (const compare of [true, false]) {
                        expect(at(value, compare), stat + ' ' + value).toMatchObject({
                            hint: '(101–200)',
                            tone: 'gold',
                        });
                    }
                }
            }
        }
        expect(enhancedHead(buildTooltip(hunter, 'Mobility'))).toBeUndefined();
    });

    it('drops every enhanced row with the section, so no row is a column of zeros', () => {
        const enhancedOnly = {
            Health: ['Bonus Shields'],
            Melee: ['Melee Damage Bonus'],
            Grenade: ['Grenade Damage Bonus'],
            Super: ['Super Damage Bonus', 'Super Duration'],
            Class: ['Class Cast Overshield', 'Class Ability Damage Bonus'],
            Weapons: [
                'Damage vs Bosses & Champions',
                'Primary & Special',
                'Power',
                'Damage vs Players',
                'Large Ammo Brick Chance',
            ],
        };
        for (const stat of armorStats) {
            const base = buildTooltip(withPoints(voidTitan, { [stat]: 60 }), stat);
            const enhanced = buildTooltip(withPoints(voidTitan, { [stat]: 140 }), stat);
            for (const label of enhancedOnly[stat]) {
                expect(labels(base), stat).not.toContain(label);
                expect(labels(enhanced), stat).toContain(label);
            }
            // Everything else is in both, in the same order.
            expect(labels(enhanced).filter((label) => !enhancedOnly[stat].includes(label))).toEqual(
                labels(base),
            );
            expect(base.lines.length).toBeLessThan(enhanced.lines.length);
        }
    });

    it('marks enhanced values gold only above 100 and keeps baseline values lit', () => {
        const at = (points: number) =>
            buildTooltip(withPoints(warlock, { Health: points }), 'Health');
        const tones = (model: TooltipModel, label: string) =>
            findRow(model, label).cells.map((cell) => cell?.tone);
        expect(tones(at(100), 'Bonus Shields')).toEqual(['off', 'off', 'gold']);
        expect(tones(at(100), 'Shield Recharge Delay')).toEqual(['on', 'on', 'gold']);
        expect(tones(at(111), 'Bonus Shields')).toEqual(['gold', 'gold', 'gold']);
        expect(tones(at(111), 'Health from Orbs of Power')).toEqual(['on', 'on', 'on']);
        expect(at(100).enhanced).toBe(false);
        expect(at(101).enhanced).toBe(true);
        expect(cellTexts(findRow(at(100), 'Shield Recharge Delay'))).toEqual([
            '5.30s',
            '5.30s',
            formatDecimal(fieldValue('Health', 'ShieldRechargeDelay', 110), 2) + 's',
        ]);
    });
});

describe('Health tooltip', () => {
    it('always shows base shields and shield recharge, whatever the stat', () => {
        for (const points of [0, 60, 100, 140, 200]) {
            for (const compare of [true, false]) {
                const model = buildTooltip(withPoints(warlock, { Health: points }), 'Health', {
                    compare,
                });
                expect(labels(model)).toEqual(
                    expect.arrayContaining([
                        'Base Health',
                        'Base Shields',
                        'Health Regen',
                        'Shield Recharge Delay',
                        'Shield Recharge Rate',
                        'Total HP',
                    ]),
                );
                expect(wideText(model, 'Base Shields')).toBe('130 HP');
                expect(findRow(model, 'Base Shields').tag).toBeUndefined();
                expect(labels(model).includes('Bonus Shields')).toBe(
                    showsEnhanced(points, compare),
                );
            }
        }
    });

    it('puts Base Shields beside Base Health and sums them, with the bonus, into Total HP', () => {
        const model = buildTooltip(voidTitan, 'Health');
        const order = labels(model);
        expect(order.indexOf('Base Shields')).toBe(order.lastIndexOf('Base Health') + 1);
        const bonus = fieldValue('Health', 'PVEBonusShieldHP', voidTitan.points.Health);
        expect(bonus).toBeGreaterThan(0);
        expect(findRow(model, 'Bonus Shields')).toMatchObject({ tag: 'PvE' });
        expect(current(model, 'Bonus Shields')).toMatchObject({
            text: '+' + formatDecimal(bonus, 0) + ' HP',
            tone: 'gold',
        });
        expect(findRow(model, 'Total HP')).toMatchObject({ total: true, hint: 'Health + Shields' });
        expect(current(model, 'Total HP', 'PVE').text).toBe(
            formatDecimal(70 + 130 + bonus, 0) + ' HP',
        );
        expect(current(model, 'Total HP', 'PVP').text).toBe(100 + 130 + ' HP');
        // Shield recharge improves above 100: the heading sits right above those rows.
        const kinds = model.lines.map((line) => ('label' in line ? line.label : line.kind));
        expect(kinds.indexOf('Shield Recharge Delay')).toBe(kinds.indexOf('Enhanced') + 1);
        expect(current(model, 'Shield Recharge Delay').tone).toBe('gold');
        expect(findRow(model, 'Health from Orbs of Power').hint).toBe('over 1.5s');
    });

    it('keeps one precision per field, whatever the stat value', () => {
        // Below 100 every shield delay is 5.3s; it still shows the two decimals it needs above.
        expect(current(buildTooltip(prismaticTitan, 'Health'), 'Shield Recharge Delay').text).toBe(
            '5.30s',
        );
        expect(current(buildTooltip(voidTitan, 'Health'), 'Shield Recharge Delay').text).toBe(
            formatDecimal(fieldValue('Health', 'ShieldRechargeDelay', 130), 2) + 's',
        );
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                for (const { label, cells, layout } of rows(buildTooltip(loadout, stat))) {
                    if (layout !== 'stat') continue;
                    const decimals = new Set(
                        cells.flatMap((cell) =>
                            cell && /\d/.test(cell.text) && !cell.text.includes(':')
                                ? [cell.text.replace(/[^\d.]/g, '').split('.')[1]?.length ?? 0]
                                : [],
                        ),
                    );
                    expect(decimals.size, stat + ' ' + label).toBeLessThanOrEqual(1);
                }
            }
        }
    });

    it('marks neighbors that equal the current value', () => {
        const flat = buildTooltip(warlock, 'Grenade');
        expect(findRow(flat, 'Passive Cooldown').cells.map((cell) => cell?.same)).toEqual([
            true,
            undefined,
            true,
        ]);
        const changing = buildTooltip(warlock, 'Melee');
        expect(findRow(changing, 'Passive Cooldown').cells.some((cell) => cell?.same)).toBe(false);
        // At 100 the next column is enhanced, so it is not the same value.
        const edge = buildTooltip(withPoints(warlock, { Health: 100 }), 'Health');
        expect(findRow(edge, 'Shield Recharge Delay').cells.some((cell) => cell?.same)).toBe(false);
    });
});

/** The Prismatic subclass override wherever nothing but the Crucible penalty applies. */
const prismaticPenalty = {
    kind: 'mod' as const,
    label: 'Prismatic Hunter subclass',
    items: [{ name: 'Prismatic Hunter subclass', icon: iconFor(subclassHashes.Hunter.Prismatic) }],
    effects: [{ text: 'cooldown ×1.25 (+25%)', tag: 'PvP' as const }],
};

describe('ability tooltips', () => {
    it('lists each applied override with its icon, what it changes, and where', () => {
        expect(mods(buildTooltip(warlock, 'Grenade'))).toEqual([
            {
                kind: 'mod',
                label: 'Warlock class',
                // A class has no item icon: the override shows the class glyph.
                items: [
                    { name: 'Warlock class', icon: { src: guardianIcons.Warlock, mask: true } },
                ],
                effects: [{ text: 'cooldown ×0.909 (−9.1%)' }],
            },
        ]);
        const [subclass] = mods(buildTooltip(prismaticTitan, 'Melee'));
        expect(subclass).toMatchObject({
            label: 'Prismatic Titan subclass',
            // The Frenzied Blade penalty in both activities, and the Crucible one on top in PvP.
            effects: [
                { text: 'cooldown ×1.429 (+42.9%)', tag: 'PvE' },
                { text: 'cooldown ×1.786 (+78.6%)', tag: 'PvP' },
            ],
        });
        expect(subclass!.items[0]!.icon).toBeDefined();
        // Bastion lengthens Barricade cooldowns only in PvP. Its chunk override matches Towering
        // Barricade's own 0.5, so it changes nothing else in either activity.
        const bastion = equippableOverrides('Titan', 'Void').find(
            ({ override }) => override.Name === 'Bastion - Void Aspect',
        )!.override.Hash;
        expect(mods(buildTooltip(voidTitan, 'Class'))).toEqual([
            {
                kind: 'mod',
                label: 'Bastion',
                items: [{ name: 'Bastion', icon: iconFor(bastion) }],
                effects: [{ text: 'cooldown ×1.408 (+40.8%)', tag: 'PvP' }],
            },
        ]);
        expect(iconFor(bastion)?.src.startsWith(cdn)).toBe(true);

        const unbreakable = equippableOverrides('Titan', 'Void').find(
            ({ override }) => override.Name === 'Unbreakable - Void Aspect',
        )!.override.Hash;
        const loadout: Loadout = { ...voidTitan, overrides: [unbreakable] };
        const grenade = buildTooltip(loadout, 'Grenade');
        const base = activityValue(selectedAbility(loadout, 'Grenade').BaseCooldown, 'PVE');
        expect(mods(grenade)).toHaveLength(1);
        expect(mods(grenade)[0]).toMatchObject({ label: 'Unbreakable' });
        expect(mods(grenade)[0]!.effects.map(({ text }) => text)).toEqual(
            expect.arrayContaining([
                'base cooldown ' + formatTime(base) + ' → 3:40',
                'chunk energy ×0.5',
            ]),
        );
        expect(findRow(grenade, 'Chunk Energy Return').hint).toBe('×0.5 ability × stat');
    });

    it('leaves an equipped override out when it does not affect the equipped ability', () => {
        // Threaded Specter penalizes Gambler's and Marksman's Dodge, not Acrobat's.
        expect(
            mods(buildTooltip(withAbility(hunter, 'Class', "Acrobat's Dodge"), 'Class')),
        ).toEqual([prismaticPenalty]);
        expect(
            mods(buildTooltip(hunter, 'Class')).map(({ label, effects }) => [label, effects]),
        ).toEqual([
            [prismaticPenalty.label, prismaticPenalty.effects],
            ['Threaded Specter', [{ text: 'cooldown ×1.667 (+66.7%)' }]],
        ]);
    });

    it('explains regeneration bonuses, extra charges, and combined rules', () => {
        const equip = (loadout: Loadout, ...hashes: number[]) =>
            hashes.reduce((next, hash) => equipOverride(next, hash, true), loadout);
        const hashOf = (name: string) =>
            abilityStats
                .flatMap((stat) => stats[stat].source.Overrides ?? [])
                .find(({ Name }) => Name === name)!.Hash;
        const effects = (loadout: Loadout, stat: 'Melee' | 'Grenade' | 'Class', label: string) =>
            mods(buildTooltip(loadout, stat)).find((mod) => mod.label === label)?.effects;

        const starfire = equip(warlock, hashOf('Starfire Protocol'));
        expect(effects(starfire, 'Grenade', 'Starfire Protocol')).toEqual([
            { text: 'max charges +1' },
            { text: '+20% base recharge rate' },
        ]);
        expect(findRow(buildTooltip(starfire, 'Grenade'), 'Passive Cooldown').hint).toBe(
            'each of 2 charges',
        );
        // One Exotic with rules in three stats.
        const eye = equip(warlock, hashOf('Eye of Another World'));
        for (const stat of ['Melee', 'Grenade', 'Class'] as const)
            expect(effects(eye, stat, 'Eye of Another World')).toEqual([
                { text: '+50% base recharge rate × energy gain' },
            ]);
        // A fourth Frenzied Blade charge recharges like the third.
        const wishful = buildTooltip(equip(prismaticTitan, hashOf('Wishful Ignorance')), 'Melee');
        expect(findRow(wishful, '3 charges stored').cells.map((cell) => cell?.text)).toEqual(
            findRow(wishful, '2 charges stored').cells.map((cell) => cell?.text),
        );
        expect(wishful.summary.join(' ')).toContain('With 0|1|2|3 stored charges');
        // Bastion and Arbor Warden together replace what either does alone, in both activities.
        const combined = equip(voidTitan, hashOf('Arbor Warden'));
        expect(effects(combined, 'Class', 'Bastion')).toEqual([
            { text: 'base cooldown 1:10 → 1:40' },
        ]);
    });

    it('multiplies chunk energy by the stat energy gain and adds a row per faster charge', () => {
        const model = buildTooltip(prismaticTitan, 'Melee');
        const points = prismaticTitan.points.Melee;
        const gain = fieldValue('Melee', 'EnergyGainScalar', points);
        expect(current(model, 'External Energy Gain').text).toBe('×' + formatDecimal(gain, 3));
        expect(findRow(model, 'External Energy Gain').hint).toBe('perks, armor mods, fragments');
        // Prismatic melees return less energy per chunk in PvP, so the row is a pair.
        const ability = selectedAbility(prismaticTitan, 'Melee') as Ability;
        const chunks = activities.map((activity) =>
            activityValue(ability.ChunkEnergyScalar, activity),
        );
        expect(chunks[0]).not.toBe(chunks[1]);
        activities.forEach((activity, index) => {
            const line = findRow(model, 'Chunk Energy Return', activity);
            expect(line.hint).toBe('×' + trimDecimal(chunks[index]!, 3) + ' ability × stat');
            const chunk = line.cells[1]!;
            expect(Number((chunk.exact ?? chunk.text).slice(1))).toBe(
                cleanNumber(chunks[index]! * gain),
            );
        });

        const cooldown = loadoutCooldown(
            stats.Melee.source,
            ability,
            points,
            loadoutOptions(prismaticTitan, 'PVE'),
        ).cooldown;
        expect(findRow(model, 'Passive Cooldown').hint).toBe('0 charges stored');
        expect(findRow(model, '1 charge stored')).toMatchObject({ hint: '+35% regen rate' });
        expect(current(model, '1 charge stored').exact).toBe(cleanNumber(cooldown / 1.35) + 's');
        expect(findRow(model, '2 charges stored')).toMatchObject({ hint: '+70% regen rate' });
        expect(current(model, '2 charges stored').exact).toBe(cleanNumber(cooldown / 1.7) + 's');

        // Withering Blade stores two charges that recharge at one rate: the hint says so.
        const withering = buildTooltip(hunter, 'Melee');
        expect(findRow(withering, 'Passive Cooldown').hint).toBe('each of 2 charges');
        expect(labels(withering)).not.toContain('1 charge stored');
        expect(findRow(buildTooltip(warlock, 'Melee'), 'Passive Cooldown').hint).toBeUndefined();
    });

    it('reports Super cooldown once, active regen per column, and the effective regen base', () => {
        const ability = selectedAbility(hunter, 'Super') as SuperAbility;
        const model = buildTooltip(hunter, 'Super');
        for (const activity of activities) {
            // Crucible recharges a Prismatic Super at 0.75 × 0.95 speed.
            const rate = activity === 'PVP' ? 0.75 * 0.95 : 1;
            expect(cellTexts(findRow(model, 'Passive Cooldown', activity))).toEqual([
                undefined,
                formatTime(activityValue(ability.BaseCooldown, activity) / rate),
                undefined,
            ]);
            const regen = findRow(model, 'Active Super Regen', activity);
            model.columns.forEach((column, index) => {
                const value = loadoutActiveRegen(
                    stats.Super.source,
                    ability,
                    column!,
                    loadoutOptions(hunter, activity),
                );
                expect(regen.cells[index]!.exact ?? regen.cells[index]!.text).toBe(
                    '×' + cleanNumber(value),
                );
            });
        }
        expect(findRow(model, 'Passive Cooldown').hint).toBe('not affected by Super stat');
        // In PvE, Celestial Nighthawk replaces Golden Gun's 2.289 with 0.916, and the hint uses it.
        // In PvP the Prismatic Golden Gun already has the 0.824 that Celestial Nighthawk sets.
        expect(findRow(model, 'Active Super Regen', 'PVE').hint).toBe(
            'damage dealt · ×0.916 ability × stat²',
        );
        expect(findRow(model, 'Active Super Regen', 'PVP').hint).toBe('×0.824 ability × stat²');
        const nighthawk = equippableOverrides('Hunter', 'Prismatic').find(
            ({ override }) => override.Name === 'Celestial Nighthawk',
        )!.override.Hash;
        expect(findRow(model, 'Passive Cooldown', 'PVP').hint).toBe('×0.75 recharge in Crucible');
        expect(mods(model)).toEqual([
            {
                ...prismaticPenalty,
                effects: [{ text: 'cooldown ×1.053 (+5.3%)', tag: 'PvP' }],
            },
            {
                kind: 'mod',
                label: 'Celestial Nighthawk',
                items: [{ name: 'Celestial Nighthawk', icon: iconFor(nighthawk) }],
                effects: [{ text: 'ability scalar ×2.289 → ×0.916', tag: 'PvE' }],
            },
            {
                ...prismaticPenalty,
                effects: [{ text: '×0.9 energy gain (−10%)', tag: 'PvP' }],
            },
        ]);
        // The override sits under the value it changes.
        const order = model.lines.map((line) => ('label' in line ? line.label : ''));
        expect(order.indexOf('Celestial Nighthawk')).toBe(
            order.lastIndexOf('Active Super Regen') + 1,
        );
        expect(findRow(model, 'External Energy Gain').hint).toBe('Orbs & perks');
    });

    it('takes the Prismatic penalty off Orb and perk energy in PvP, in the rows and the text', () => {
        const full = (loadout: Loadout): Loadout => ({
            ...loadout,
            points: { ...loadout.points, Super: 100 },
        });
        const gains = (loadout: Loadout) =>
            activities.map(
                (activity) =>
                    findRow(buildTooltip(full(loadout), 'Super'), 'External Energy Gain', activity)
                        .cells[1]!.text,
            );
        expect(gains(hunter)).toEqual(['×0.900', '×1.035']);
        expect(gains(voidTitan)).toEqual(['×0.900', '×1.150']);
        const text = (loadout: Loadout) => buildTooltip(full(loadout), 'Super').summary.join(' ');
        expect(text(hunter)).toContain('90% effectiveness in PvE and 103.5% effectiveness in PvP');
        expect(text(voidTitan)).toContain('90% effectiveness in PvE and 115% effectiveness in PvP');
    });

    it('adds enhanced duration and its note only for timed Supers', () => {
        for (const loadout of [warlock, voidTitan]) {
            const model = buildTooltip(loadout, 'Super');
            const ability = selectedAbility(loadout, 'Super') as SuperAbility;
            expect(findRow(model, 'Super Duration').hint).toBe('base 30s');
            const duration = effectiveSuperDuration(
                stats.Super.source,
                ability,
                loadout.points.Super,
            )!;
            expect(current(model, 'Super Duration')).toMatchObject({
                text: formatDecimal(duration, 1) + 's',
                tone: 'gold',
            });
            expect(model.lines.at(-1)).toEqual({ kind: 'note', text: durationNote(ability) });
            expect(durationNote(ability)).toBe('This is in addition to the Super damage increase.');
        }
        const untimed = buildTooltip(withPoints(hunter, { Super: 150 }), 'Super');
        expect(labels(untimed)).not.toContain('Super Duration');
        expect(untimed.lines.some(({ kind }) => kind === 'note')).toBe(false);
        for (const ability of abilities.Super) {
            expect(durationNote(ability) ?? '', ability.Name).not.toMatch(/\{\{/);
        }
    });

    it('shows the overshield with its damage resistance, and the Grapple boss-melee bonus', () => {
        const model = buildTooltip(prismaticTitan, 'Class');
        const points = prismaticTitan.points.Class;
        expect(findRow(model, 'Class Cast Overshield', 'PVE')).toMatchObject({
            tag: 'PvE',
            hint: '25% DR',
        });
        expect(current(model, 'Class Cast Overshield', 'PVE')).toEqual({
            text: '+' + fieldValue('Class', 'PVEOvershieldHP', points) + ' HP',
            tone: 'gold',
        });
        expect(findRow(model, 'Class Cast Overshield', 'PVP')).toMatchObject({
            tag: 'PvP',
            hint: '0% DR',
            continued: true,
        });
        expect(current(model, 'Class Cast Overshield', 'PVP').text).toBe(
            '+' + fieldValue('Class', 'PVPOvershieldHP', points) + ' HP',
        );
        expect(findRows(model, 'Class Ability Damage Bonus').map(({ tag }) => tag)).toEqual([
            'PvE',
            'PvP',
        ]);

        const grapple = buildTooltip(withPoints(hunter, { Grenade: 100 }), 'Grenade');
        expect(findRow(grapple, 'Grapple Melee vs Bosses')).toMatchObject({
            tag: 'PvE',
        });
        expect(current(grapple, 'Grapple Melee vs Bosses')).toMatchObject({
            text: '+0.0%',
            tone: 'off',
        });
        for (const [points, text] of [
            [150, '+16.3%'],
            [200, '+32.5%'],
        ] as const)
            expect(
                current(
                    buildTooltip(withPoints(hunter, { Grenade: points }), 'Grenade'),
                    'Grapple Melee vs Bosses',
                ),
            ).toMatchObject({ text, tone: 'gold' });
        expect(labels(buildTooltip(warlock, 'Grenade'))).not.toContain('Grapple Melee vs Bosses');
    });
});

describe('Mobility tooltip', () => {
    it('breaks hidden Mobility down by source and matches the movement calculators', () => {
        const loadout: Loadout = {
            ...armed(hunter, 'Rose'),
            movement: [{ hash: sourceHash('Enhanced Athletics'), stacks: 2 }],
        };
        const model = buildTooltip(loadout, 'Mobility');
        const sources = movementSources(loadout);
        expect(sources).toEqual([
            { hash: sourceHash('Enhanced Athletics'), stacks: 2 },
            { hash: sourceHash('Lightweight Frame') },
        ]);
        expect(model).toMatchObject({ value: 100, max: 100, hidden: true, enhanced: false });
        // Both activities reach the cap, so there is one value to show.
        expect(model.pvpValue).toBeUndefined();
        expect(mods(model).map(({ label, note, effects }) => [label, note, effects])).toEqual([
            ['Enhanced Athletics', '×2', [{ text: '+50 Mobility' }]],
            [
                'Rose',
                'Lightweight Frame',
                [{ text: '+20 Mobility' }, { text: '+6.25% fwd/back & sprint' }],
            ],
        ]);
        // 70 + 50 + 20 in PvE and 40 + 50 + 20 in PvP both pass the cap of 100.
        expect(
            findRows(model, 'Effective Mobility').map(({ hint, cells }) => [hint, cells[0]!.text]),
        ).toEqual([
            ['140 before the cap', '100 / 100'],
            ['110 before the cap', '100 / 100'],
        ]);
        // Hunter's 8.6 m/s sprint with a Lightweight weapon exceeds the 9 m/s forward cap.
        expect(findRow(model, 'Sprint').cells).toEqual([
            { text: '9.00', tone: 'on', capped: true },
            { text: 'n/a', tone: 'off' },
        ]);
        const jump = movementJumpHeight(
            { classHash: classHash('Hunter'), activity: 'PVE', sources },
            movement,
        );
        expect(cellTexts(findRow(model, 'Apex Height'))).toEqual([
            formatMovementSpeed(jump.tap),
            formatMovementSpeed(jump.holdMin) + '–' + formatMovementSpeed(jump.holdMax),
        ]);
        expect(heads(model).map(({ label, hint, columns }) => [label, hint, columns])).toEqual([
            ['Provided by Clarity', undefined, []],
            ['Movement Speed', '(m/s)', ['Standing', 'Crouched']],
            ['Ground Jump Apex', '(m)', ['Tap', 'Hold']],
        ]);
    });

    it('rounds every speed like the editor, so 7.225 m/s reads 7.23', () => {
        // Prismatic Hunter in PvP: 6.8 m/s × 1.0625 from Lightweight Frame is exactly 7.225.
        expect(findRow(buildTooltip(hunter, 'Mobility'), 'Forward', 'PVP').cells[0]!.text).toBe(
            '7.23',
        );
        for (const { loadout } of presets) {
            const speeds = buildTooltip(loadout, 'Mobility');
            for (const activity of activities) {
                const input = {
                    classHash: classHash(loadout.guardian),
                    activity,
                    sources: movementSources(loadout),
                };
                for (const direction of ['Forward', 'Backward', 'Sideways'] as const) {
                    const cells = findRow(speeds, direction, activity).cells;
                    (['Standing', 'Crouched'] as const).forEach((posture, index) => {
                        const result = movementSpeed({ ...input, direction, posture }, movement);
                        expect(cells[index]!.text).toBe(formatMovementSpeed(result.speed));
                        expect(cells[index]!.capped ?? false).toBe(result.cappedBy !== undefined);
                    });
                }
            }
        }
    });

    it('never shows MIDA Macro-Tool as a modifier without MIDA Multi-Tool', () => {
        const bare = { ...warlock, movement: [] };
        const alone = armed(bare, 'MIDA Macro-Tool');
        expect(mobilityMods(alone)).toEqual([]);
        const model = buildTooltip(alone, 'Mobility');
        expect(mods(model)).toEqual([]);
        expect(model.value).toBe(0);
        expect(texts(model).join(' ')).not.toMatch(/Macro-Tool|MIDA Synergy/);
        // With the wrong partner in the other slot it is still nothing.
        expect(mobilityMods(armed(bare, 'MIDA Macro-Tool', 'Rose'))).toEqual([]);
    });

    it('shows a paired MIDA Macro-Tool as one combo with both items and both icons', () => {
        const paired = armed({ ...warlock, movement: [] }, 'MIDA Macro-Tool', 'MIDA Multi-Tool');
        expect(mobilityMods(paired)).toEqual([
            {
                kind: 'mod',
                label: 'MIDA Macro-Tool + MIDA Multi-Tool',
                items: [
                    { name: 'MIDA Macro-Tool', icon: weapon('MIDA Macro-Tool').icon },
                    { name: 'MIDA Multi-Tool', icon: weapon('MIDA Multi-Tool').icon },
                ],
                note: 'MIDA Synergy',
                effects: [{ text: '+20 Mobility' }, { text: '+11.02% fwd/back & sprint' }],
            },
        ]);
        for (const { icon } of mobilityMods(paired)[0]!.items) {
            expect(icon?.src.startsWith(cdn)).toBe(true);
        }
        expect(buildTooltip(paired, 'Mobility').value).toBe(20);
        // MIDA Mini-Tool works alone and is stronger as a pair.
        const mini = armed({ ...warlock, movement: [] }, 'MIDA Mini-Tool');
        expect(mobilityMods(mini).map(({ label, effects }) => [label, effects])).toEqual([
            ['MIDA Mini-Tool', [{ text: '+20 Mobility' }, { text: '+6.25% fwd/back & sprint' }]],
        ]);
        expect(
            mobilityMods(holdWeapon(mini, weapon('MIDA Multi-Tool').hash)).map(
                ({ label }) => label,
            ),
        ).toEqual(['MIDA Multi-Tool']);
    });

    it('shows Exotic armor with the held weapon it needs: both names, both icons', () => {
        expect(mobilityMods(voidTitan)).toEqual([
            {
                kind: 'mod',
                label: 'Peacekeepers + MIDA Mini-Tool',
                items: [
                    { name: 'Peacekeepers', icon: iconFor(sourceHash('Peacekeepers')) },
                    { name: 'MIDA Mini-Tool', icon: weapon('MIDA Mini-Tool').icon },
                ],
                effects: [{ text: '+30 Mobility' }, { text: 'Sprint floor 8.50 m/s' }],
            },
            {
                kind: 'mod',
                label: 'MIDA Mini-Tool + MIDA Multi-Tool',
                items: [
                    { name: 'MIDA Mini-Tool', icon: weapon('MIDA Mini-Tool').icon },
                    { name: 'MIDA Multi-Tool', icon: weapon('MIDA Multi-Tool').icon },
                ],
                note: 'MIDA Synergy',
                effects: [{ text: '+20 Mobility' }, { text: '+11.02% fwd/back & sprint' }],
            },
        ]);
        for (const { items } of mobilityMods(voidTitan)) {
            expect(items).toHaveLength(2);
            for (const { icon } of items) expect(icon?.src.startsWith(cdn)).toBe(true);
        }
        expect(mobilityMods(armed(voidTitan, 'Multimach CCX'))[0]).toMatchObject({
            label: 'Peacekeepers + Multimach CCX',
        });
        expect(mobilityMods(solarHunter)).toMatchObject([
            {
                label: 'Radiant Dance Machines + Ace of Spades',
                items: [{ name: 'Radiant Dance Machines' }, { name: 'Ace of Spades' }],
                effects: [
                    { text: '+30 Mobility' },
                    { text: '+4.5% fwd/back & sprint' },
                    { text: '+10% sideways' },
                ],
            },
        ]);
        const lucky = armed(wearing(solarHunter, 'Lucky Pants'), 'Rose');
        expect(mobilityMods(lucky).map(({ label, effects }) => [label, effects])).toEqual([
            // Hunters already sprint at 8.6 m/s, so an 8.5 m/s floor gains them nothing.
            ['Lucky Pants + Rose', [{ text: 'Sprint floor 8.50 m/s (no gain over 8.60)' }]],
            ['Rose', [{ text: '+20 Mobility' }, { text: '+6.25% fwd/back & sprint' }]],
        ]);
        // The wrong weapon in hand: the armor is not a modifier at all.
        const wrong = armed(voidTitan, 'MIDA Multi-Tool', 'MIDA Mini-Tool');
        expect(mobilityMods(wrong).map(({ label }) => label)).toEqual(['MIDA Multi-Tool']);
    });

    it('gives every movement effect its unit, and shows a set perk with its own icon', () => {
        expect(mobilityMods(armed(prismaticTitan))).toEqual([
            {
                kind: 'mod',
                label: 'Sublime Transit',
                items: [{ name: 'Sublime Transit', icon: iconFor(3091068917) }],
                note: 'Per Audacia 4-Piece',
                effects: [{ text: '+15 Mobility' }, { text: 'Sprint floor 8.50 m/s' }],
            },
        ]);
        expect(iconFor(3091068917)).toBeDefined();
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        expect(
            mobilityMods({
                ...armed(prismaticTitan),
                movement: [{ hash: transit, equippedPieces: 3 }],
            }),
        ).toEqual([]);
        expect(mobilityMods(armed(warlock))).toMatchObject([
            {
                label: 'Transversive Steps',
                effects: [{ text: 'Sprint floor 8.50 m/s' }, { text: '+5 m/s crouched' }],
            },
        ]);
        const dilation = wearing(
            configureLoadout(armed(warlock), 'Warlock', 'Void'),
            'Echo of Dilation',
        );
        expect(mobilityMods(dilation)).toMatchObject([
            { label: 'Echo of Dilation', effects: [{ text: '×2 crouched' }] },
        ]);
    });

    it('credits Clarity at the top of every tooltip', () => {
        for (const stat of [...Object.keys(stats), 'Mobility'] as Parameters<
            typeof buildTooltip
        >[1][])
            expect(buildTooltip(voidTitan, stat).lines[0], stat).toMatchObject({
                kind: 'head',
                label: 'Provided by Clarity',
                credit: true,
            });
    });

    it('shows what the held weapon does, as a range where Handling decides', () => {
        const held = (...names: string[]) => armed(voidTitan, ...names);
        const weaponMods = (...names: string[]) =>
            mobilityMods({ ...held(...names), movement: [] }).map(({ label, effects }) => [
                label,
                effects.map(({ text }) => text),
            ]);
        const penalty = (...names: string[]) => {
            const row = rows(buildTooltip(held(...names), 'Mobility')).find(
                ({ label }) => label === 'ADS Speed Penalty',
            );
            return row && [cellTexts(row)[0], row.hint];
        };
        const slower = '−10–20% walk speed, by Handling';
        expect(weaponMods('Thunderlord')).toEqual([['Thunderlord', [slower]]]);
        expect(weaponMods('Gjallarhorn')).toEqual([['Gjallarhorn', [slower]]]);
        // One modifier with both what the perk and what the weapon does.
        expect(weaponMods('Sleeper Simulant')).toEqual([
            ['Sleeper Simulant', ['−16.67% back & sideways while standing', '−20–23% jump height']],
        ]);
        expect(weaponMods('Ace of Spades')).toEqual([]);

        const bare = buildTooltip({ ...held('Thunderlord'), movement: [] }, 'Mobility');
        expect(cellTexts(findRow(bare, 'Forward'))).toEqual(['4.48–5.04', '2.46–2.77']);

        expect(penalty()).toBeUndefined();
        expect(penalty('Ace of Spades')).toEqual(['22.5–27.5%', 'by Handling, before perks']);
        expect(penalty('MIDA Multi-Tool')).toEqual(['25%', 'before perks']);
        // Only the weapon in hand counts.
        expect(penalty('MIDA Multi-Tool', 'Thunderlord')).toEqual(penalty('MIDA Multi-Tool'));
    });

    it('offers the held-weapon switch with two weapons, and switching changes the tooltip', () => {
        const held = (model: TooltipModel) =>
            model.lines.find((line) => line.kind === 'held') as
                Extract<Line, { kind: 'held' }> | undefined;
        const before = buildTooltip(voidTitan, 'Mobility');
        expect(held(before)).toEqual({
            kind: 'held',
            label: 'Held weapon',
            options: [
                {
                    hash: weapon('MIDA Multi-Tool').hash,
                    name: 'MIDA Multi-Tool',
                    icon: weapon('MIDA Multi-Tool').icon,
                    held: false,
                },
                {
                    hash: weapon('MIDA Mini-Tool').hash,
                    name: 'MIDA Mini-Tool',
                    icon: weapon('MIDA Mini-Tool').icon,
                    held: true,
                },
            ],
        });
        expect(before.value).toBe(50);
        // The switch calls holdWeapon with an option's hash.
        const after = buildTooltip(
            holdWeapon(voidTitan, held(before)!.options[0]!.hash),
            'Mobility',
        );
        expect(held(after)!.options.map((option) => option.held)).toEqual([true, false]);
        expect(mods(after).map(({ label }) => label)).toEqual(['MIDA Multi-Tool']);
        expect(after.value).toBe(20);
        expect(current(after, 'Forward')).not.toEqual(current(before, 'Forward'));
        // One weapon, or none, leaves nothing to switch.
        expect(held(buildTooltip(prismaticTitan, 'Mobility'))).toBeUndefined();
        expect(held(buildTooltip(armed(voidTitan), 'Mobility'))).toBeUndefined();
        for (const { loadout } of presets) {
            for (const stat of armorStats) {
                expect(held(buildTooltip(loadout, stat))).toBeUndefined();
            }
        }
    });
});

describe('summary text', () => {
    it('fills every placeholder of every stat for every loadout', () => {
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                const { summary } = buildTooltip(loadout, stat);
                expect(summary.length, stat).toBeGreaterThan(0);
                for (const paragraph of summary) {
                    expect(paragraph, stat).not.toMatch(/\{\{|\}\}|undefined|NaN/);
                    expect(paragraph.trim()).toBe(paragraph);
                    expect(paragraph).not.toBe('');
                }
            }
        }
        // Every equippable ability too, on every subclass.
        for (const loadout of [hunter, voidTitan, prismaticTitan, warlock, solarHunter]) {
            for (const stat of abilityStats) {
                for (const { Name } of eligibleAbilities(stat, loadout.guardian, loadout.element)) {
                    const equipped = withAbility(loadout, stat, displayName(Name));
                    for (const points of [80, 180]) {
                        const model = buildTooltip(withPoints(equipped, { [stat]: points }), stat);
                        expect(model.summary.join(' '), Name).not.toMatch(
                            /\{\{|\}\}|undefined|NaN/,
                        );
                    }
                }
            }
        }
    });

    it('uses the base text through 100 and the enhanced text above it', () => {
        const base = buildTooltip(withPoints(warlock, { Weapons: 100 }), 'Weapons').summary;
        const enhanced = buildTooltip(withPoints(warlock, { Weapons: 150 }), 'Weapons').summary;
        expect(base.some((paragraph) => paragraph.startsWith('Enhanced:'))).toBe(false);
        expect(enhanced.filter((paragraph) => paragraph.startsWith('Enhanced:'))).toHaveLength(1);
        expect(enhanced.join(' ')).toContain('increased damage against Players');
        expect(base[0]).toBe(
            "Your weapons' Reload and Handling animation durations are reduced by 10% and 10%, " +
                'respectively.',
        );
        // The same numbers as the lines above the text.
        const model = buildTooltip(warlock, 'Health');
        expect(model.summary[0]).toContain(
            'restore ' + current(model, 'Health from Orbs of Power').text + ' over 1.5 seconds',
        );
        expect(model.summary.join(' ')).toContain('Your Shields have 130 HP');
    });

    it('names the PvE and the PvP cooldown', () => {
        for (const [loadout, stat] of [
            [warlock, 'Melee'],
            [voidTitan, 'Class'],
        ] as const) {
            const [pve, pvp] = activities.map((activity) =>
                trimDecimal(
                    loadoutCooldown(
                        stats[stat].source,
                        selectedAbility(loadout, stat),
                        loadout.points[stat],
                        loadoutOptions(loadout, activity),
                    ).cooldown,
                    1,
                ),
            );
            expect(pve).not.toBe(pvp);
            expect(buildTooltip(loadout, stat).summary[0]).toContain(
                'has a ' + pve + 's (PvE) / ' + pvp + 's (PvP) passive cooldown',
            );
        }
    });

    it('adds the charge text only when stored charges change the recharge rate', () => {
        const frenzied = buildTooltip(prismaticTitan, 'Melee').summary;
        expect(frenzied).toContain(
            'With 0|1|2 stored charges, Frenzied Blade recharges 0%|35%|70% faster than at 0 ' +
                'stored charges.',
        );
        const template = resolveLocale(locale, 'ChargeBasedScaling')!.split('{{')[0]!;
        for (const loadout of [warlock, hunter, voidTitan]) {
            expect(buildTooltip(loadout, 'Melee').summary.join(' ')).not.toContain(template);
        }
    });

    it('adds the duration text for an enhanced timed Super', () => {
        for (const loadout of [warlock, voidTitan]) {
            const ability = selectedAbility(loadout, 'Super') as SuperAbility;
            const duration = effectiveSuperDuration(
                stats.Super.source,
                ability,
                loadout.points.Super,
            )!;
            const { summary } = buildTooltip(loadout, 'Super');
            const text = summary.find((paragraph) => paragraph.includes("'s duration by"))!;
            expect(text).toContain('Enhanced Super stat increases ' + displayName(ability.Name));
            expect(text).toContain('from 30s to ' + trimDecimal(duration, 2) + 's.');
            // At 100 or below there is no duration bonus to describe.
            const base = buildTooltip(withPoints(loadout, { Super: 100 }), 'Super').summary;
            expect(base.join(' ')).not.toContain('duration by');
        }
        expect(
            buildTooltip(withPoints(hunter, { Super: 150 }), 'Super').summary.join(' '),
        ).not.toContain('duration by');
    });

    it('describes Mobility with the overview, the class, and each active source', () => {
        const text = (id: string) => resolveLocale(locale, 'Movement.' + id)!;
        expect(buildTooltip(voidTitan, 'Mobility').summary).toEqual([
            text('Overview'),
            text('Classes.' + classHash('Titan') + '.Description'),
            text('Sources.' + sourceHash('Peacekeepers') + '.Description'),
            text('Sources.' + sourceHash('MIDA Synergy') + '.Description'),
        ]);
        // A source that is waiting for its weapon is not described as if it were active.
        const waiting = buildTooltip(armed(voidTitan, 'MIDA Multi-Tool'), 'Mobility').summary;
        expect(waiting).toEqual([
            text('Overview'),
            text('Classes.' + classHash('Titan') + '.Description'),
            text('Sources.' + sourceHash('MIDA Multi-Tool') + '.Description'),
        ]);
        expect(buildTooltip(armed({ ...warlock, movement: [] }), 'Mobility').summary).toEqual([
            text('Overview'),
            text('Classes.' + classHash('Warlock') + '.Description'),
        ]);
    });
});
