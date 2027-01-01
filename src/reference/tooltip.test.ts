import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
    calculateChunkEnergy,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    loadoutSuperEnergyGain,
    movementJumpHeight,
    movementSpeed,
    type ActivityMode,
} from '../core/calc';
import type { Ability, SuperAbility } from '../core/entities';
import { formatMovementSpeed, trimDecimal } from '../core/format';
import { resolveLocale } from '../core/locale';
import { abilityStats, fieldValue, locale, movement, statIds, stats } from './data';
import { iconFor } from './icons';
import type { Cell, Step } from './lines';
import {
    classHash,
    configureLoadout,
    displayName,
    eligibleAbilities,
    equipOverride,
    equippableOverrides,
    equippedOverrides,
    holdWeapon,
    loadoutOptions,
    movementSources,
    presets,
    ruleContext,
    selectedAbility,
    toggleMovement,
    weapons,
    type Loadout,
} from './loadout';
import { mobilityMods } from './mobility';
import { StatTooltipCard } from './StatTooltipCard';
import { explanationKeys } from './terms';
import { buildTooltip, CREDIT, showsEnhanced, type Line, type TooltipModel } from './tooltip';

const [warlock, hunter, solarHunter, voidTitan, prismaticTitan] = presets.map(
    ({ loadout }) => loadout,
) as [Loadout, Loadout, Loadout, Loadout, Loadout];
const sourceHash = (name: string) => movement.Sources.find(({ Name }) => Name === name)!.Hash;
const weapon = (name: string) => weapons.find((entry) => entry.name === name)!;
const activities = ['PVE', 'PVP'] as const;
const cdn = 'https://www.bungie.net/common/destiny2_content/icons/';
const armorStats = ['Health', 'Melee', 'Grenade', 'Super', 'Class', 'Weapons'] as const;

type Row = Extract<Line, { kind: 'row' }>;
type Mod = Extract<Line, { kind: 'mod' }>;
type Head = Extract<Line, { kind: 'head' }>;
const rows = (model: TooltipModel) =>
    model.lines.filter((line): line is Row => line.kind === 'row');
const findRow = (model: TooltipModel, label: string) => {
    const match = rows(model).find((line) => line.label === label);
    if (!match) throw new Error('No row ' + label + ' in ' + model.stat);
    return match;
};
const cellTexts = (line: Pick<Row, 'cells'>) => line.cells.map((cell) => cell?.text);
const pve = (model: TooltipModel, label: string) => findRow(model, label).cells[0]!.text;
const mods = (model: TooltipModel) =>
    model.lines.filter((line): line is Mod => line.kind === 'mod');
const heads = (model: TooltipModel) =>
    model.lines.filter((line): line is Head => line.kind === 'head');
const enhancedHead = (model: TooltipModel) =>
    heads(model).find(({ label }) => label === 'Enhanced');
const labels = (model: TooltipModel) => rows(model).map(({ label }) => label);
/** A breakdown as text: who, which field, and the PvE and PvP amounts. */
const receipt = (steps: readonly Step[] = []) =>
    steps.map(({ source, field, cells }) => [source, field, ...cellTexts({ cells })]);
/** The active movement sources, with each effect as the page reads: its name, then its amount. */
const movers = (loadout: Loadout) =>
    mobilityMods(loadout).map(({ explain: _, effects, ...mod }) => ({
        ...mod,
        effects: effects.map(({ name, value }) => name + ' ' + value),
    }));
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

/** A displayed amount as a number, unrounded when the cell carries the exact value. */
function amount({ text, exact }: Cell) {
    const raw = (exact ?? text).replace('−', '-').replace(/^max |HP|s$|%$/g, '');
    const value = raw.includes(':')
        ? Number(raw.split(':')[0]) * 60 + Number(raw.split(':')[1])
        : Number(raw.replace(/[^0-9.-]/g, ''));
    return text.endsWith('²') ? value ** 2 : value;
}

/** Works a breakdown out the way a reader would: from the first line down. */
function workOut(steps: readonly Step[], column: number): number {
    return steps.reduce((total, { field, cells }, index) => {
        const cell = cells[column];
        if (!cell || cell.replaced) return total;
        const value = amount(cell);
        if (!index || field.endsWith(' Override')) return value;
        if (cell.text.startsWith('max')) return Math.min(total, value);
        if (field === 'Sprint Boost') return Math.max(total, value);
        if (cell.text.startsWith('×')) return total * value;
        if (cell.text.startsWith('÷')) return total / value;
        if (/^[+−].*%$/.test(cell.text)) return total * (1 + value / 100);
        if (/^[+−]/.test(cell.text)) return total + value;
        return value;
    }, 0);
}

/** Every preset and every ability it can equip, alone and with each override it can equip. */
function* overrideSweep() {
    for (const { loadout } of presets) {
        for (const points of [0, 55, 100, 160]) {
            const all = Object.fromEntries(
                Object.keys(loadout.points).map((stat) => [stat, points]),
            ) as Loadout['points'];
            const overrides = equippableOverrides(loadout.guardian, loadout.element);
            const options = abilityStats.map((stat) =>
                eligibleAbilities(stat, loadout.guardian, loadout.element),
            );
            for (let index = 0; index < Math.max(...options.map(({ length }) => length)); index++) {
                const equipped = Object.fromEntries(
                    abilityStats.map((stat, slot) => [
                        stat,
                        options[slot]![index % options[slot]!.length]!.Hash,
                    ]),
                ) as Loadout['equipped'];
                // The stat values around the curves' ends need only one set of abilities.
                if (index && (points === 0 || points === 100)) continue;
                const bare = { ...loadout, points: all, equipped, overrides: [] };
                yield bare;
                for (const { override } of overrides)
                    yield equipOverride(bare, override.Hash, true);
            }
        }
    }
}

describe('stat tooltip model', () => {
    it('builds all seven tooltips with finite, resolved text in both activity columns', () => {
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                const model = buildTooltip(loadout, stat, { compare: true });
                // The raw templates, for editing, keep their placeholders.
                expect(JSON.stringify({ ...model, summaryEntries: [] }), stat).not.toMatch(
                    /NaN|Infinity|undefined|\{\{/,
                );
                for (const line of rows(model)) {
                    expect(line.cells, line.label).toHaveLength(2);
                    expect(line.cells.some(Boolean), line.label).toBe(true);
                }
            }
        }
    });

    it('names the equipped ability under the stat, with its icon', () => {
        const model = buildTooltip(warlock, 'Grenade');
        expect(model.subtitle).toBe('Fusion Grenade');
        expect(model.subtitleIcon).toEqual(iconFor(selectedAbility(warlock, 'Grenade').Hash));
        expect(buildTooltip(warlock, 'Health').subtitle).toBeUndefined();
    });

    it('explains every row, step and source, in words and with its place in the data', () => {
        const used = new Set<string>();
        for (const loadout of overrideSweep()) {
            for (const stat of statIds) {
                for (const line of buildTooltip(loadout, stat).lines) {
                    if (line.kind !== 'row' && line.kind !== 'mod') continue;
                    expect(line.explain?.text, line.label).toBeTruthy();
                    used.add(line.explain!.text);
                    if (line.kind !== 'row' || line.changedBy || stat === 'Mobility') continue;
                    for (const step of line.steps ?? []) {
                        expect(step.explain?.text, step.field).toBeTruthy();
                        expect(step.explain?.data?.length, step.field).toBeGreaterThan(0);
                        used.add(step.explain!.text);
                    }
                }
            }
        }
        expect(used.size).toBeGreaterThan(40);
        expect(explanationKeys.length).toBeGreaterThan(40);
    });

    it('reaches every movement rule text from the Mobility tooltip', () => {
        const model = buildTooltip(armed(hunter, 'Thunderlord'), 'Mobility');
        const ids = new Set(
            model.lines.flatMap((line) =>
                line.kind === 'row' || line.kind === 'mod' ? [line.explain?.localeId] : [],
            ),
        );
        for (const [key, text] of Object.entries(locale.Movement)) {
            if (typeof text !== 'string' || key === 'Overview') continue;
            expect([...ids], key).toContain('Movement.' + key);
        }
    });

    it('credits Clarity, then shows the text, before any number, on every card', () => {
        for (const stat of statIds) {
            const model = buildTooltip(voidTitan, stat);
            const html = renderToStaticMarkup(createElement(StatTooltipCard, { model }));
            const credit = html.indexOf(CREDIT);
            const text = html.indexOf('tip-text');
            expect(credit, stat).toBeGreaterThan(0);
            expect(text, stat).toBeGreaterThan(credit);
            expect(html.indexOf('tip-body'), stat).toBeGreaterThan(text);
        }
    });
});

describe('breakdowns', () => {
    it('add up to the core calculators for every preset, override, and activity', () => {
        let checked = 0;
        for (const loadout of overrideSweep()) {
            for (const stat of ['Melee', 'Grenade', 'Class', 'Super'] as const) {
                const points = loadout.points[stat];
                const model = buildTooltip(loadout, stat);
                const ability = selectedAbility(loadout, stat);
                const check = (label: string, expected: (activity: ActivityMode) => number) => {
                    const { steps } = findRow(model, label);
                    activities.forEach((activity, column) => {
                        const value = expected(activity);
                        const context = [stat, ability.Name, points, label, activity].join(' ');
                        expect(workOut(steps!, column) / value, context).toBeCloseTo(1, 4);
                        checked += 1;
                    });
                };
                const options = (activity: ActivityMode) => loadoutOptions(loadout, activity);
                check(
                    'Passive Cooldown',
                    (activity) =>
                        loadoutCooldown(stats[stat].source, ability, points, options(activity))
                            .cooldown,
                );
                if (stat === 'Super') {
                    const { source } = stats.Super;
                    const own = ability as SuperAbility;
                    check('Super Energy from Damage Dealt', (activity) =>
                        loadoutActiveRegen(source, own, points, options(activity)),
                    );
                    check('Super Energy from Orbs, Perks and Mods', (activity) =>
                        loadoutSuperEnergyGain(source, own, points, options(activity)),
                    );
                    if (points > 100 && own.BaseDuration)
                        check('Super Duration', () => effectiveSuperDuration(source, own, points)!);
                } else {
                    check(
                        'Chunk Energy Gain',
                        (activity) =>
                            calculateChunkEnergy(
                                ability as Ability,
                                equippedOverrides(loadout, stat),
                                activity,
                                ruleContext(loadout),
                            ) * fieldValue(stat, 'EnergyGainScalar', points),
                    );
                }
            }
        }
        expect(checked).toBeGreaterThan(1000);
    });

    it('add up to the movement calculators, caps included', () => {
        const loadouts = [
            ...presets.map(({ loadout }) => loadout),
            armed(hunter),
            wearing(configureLoadout(armed(warlock), 'Warlock', 'Void'), 'Echo of Dilation'),
            wearing(armed(solarHunter, 'Rose'), 'Lucky Pants'),
        ];
        for (const loadout of loadouts) {
            const model = buildTooltip(loadout, 'Mobility');
            const held = weapons.find(({ hash }) => hash === loadout.held);
            for (const activity of activities) {
                const column = activity === 'PVE' ? 0 : 1;
                const input = {
                    classHash: classHash(loadout.guardian),
                    activity,
                    sources: movementSources(loadout),
                };
                const check = (label: string, lane: object) => {
                    const line = findRow(model, label);
                    const result = movementSpeed(
                        { ...input, direction: 'Forward', posture: 'Standing', ...lane },
                        movement,
                    );
                    const context = [loadout.guardian, held?.name, label, activity].join(' ');
                    expect(line.cells[column]!.text, context).toBe(
                        formatMovementSpeed(result.speed),
                    );
                    expect(line.cells[column]!.capped ?? false, context).toBe(
                        result.cappedBy !== undefined,
                    );
                    expect(
                        Math.abs(workOut(line.steps!, column) - result.speed),
                        context,
                    ).toBeLessThan(0.02);
                };
                for (const direction of ['Forward', 'Backward', 'Sideways'] as const) {
                    check(direction, { direction });
                    check('Crouched ' + direction, { direction, posture: 'Crouched' });
                }
                check('Sprint', { sprint: true });
                const mobility = findRow(model, 'Effective Mobility');
                expect(Math.min(100, workOut(mobility.steps!, column))).toBe(
                    movementJumpHeight(input, movement).mobility,
                );
            }
        }
    });

    it('name the ability, the stat and every override, with the data field each one uses', () => {
        const name = 'Starfire Protocol';
        const hash = equippableOverrides('Warlock', 'Solar').find(
            ({ override }) => override.Name === name,
        )!.override.Hash;
        const model = buildTooltip(equipOverride(warlock, hash, true), 'Grenade');
        const steps = findRow(model, 'Passive Cooldown').steps!;
        expect(steps.map(({ source, field, override }) => [source, field, override])).toEqual([
            ['Fusion Grenade', 'Base Cooldown', undefined],
            ['Warlock class', 'Cooldown Scalar', true],
            ['150 Grenade', 'Cooldown Scalar', undefined],
            [name, 'Flat Regeneration Bonus +0.2', true],
            ['Crucible', 'PvP Cooldown Scalar', undefined],
        ]);
        expect(receipt(findRow(model, 'Maximum Charges').steps)).toEqual([
            ['Fusion Grenade', 'Own Charges', '1', '1'],
            [name, 'Extra Charges', '+1', '+1'],
        ]);
        expect(receipt(findRow(model, 'Chunk Energy Gain').steps)).toEqual([
            ['Fusion Grenade', 'Chunk Energy Scalar', '×1', '×1'],
            ['150 Grenade', 'Energy Gain Scalar', '×0.9', '×0.9'],
        ]);
        // Without it, its lines are gone.
        expect(JSON.stringify(buildTooltip(warlock, 'Grenade').lines)).not.toContain(name);
    });

    it('cross out a value only when a highlighted line below replaces it with another one', () => {
        let replaced = 0;
        for (const loadout of overrideSweep()) {
            for (const stat of abilityStats) {
                for (const { steps = [] } of rows(buildTooltip(loadout, stat))) {
                    steps.forEach((step, index) =>
                        step.cells.forEach((cell, column) => {
                            if (!cell?.replaced) return;
                            replaced += 1;
                            expect(
                                steps
                                    .slice(index + 1)
                                    .some(
                                        (later) =>
                                            later.override &&
                                            later.field.endsWith('Override') &&
                                            later.cells[column],
                                    ),
                            ).toBe(true);
                        }),
                    );
                }
            }
        }
        expect(replaced).toBeGreaterThan(0);
        // Bastion sets the Chunk Energy Scalar the barricade already has, so it changes nothing.
        const chunk = findRow(buildTooltip(voidTitan, 'Class'), 'Chunk Energy Gain');
        expect(chunk.steps!.map(({ source }) => source)).toEqual([
            'Towering Barricade',
            '100 Class',
        ]);
    });

    it('leave a replacement out of the activity where it sets the same value', () => {
        // Celestial Nighthawk changes Golden Gun's energy from damage in PvE alone.
        const line = findRow(buildTooltip(hunter, 'Super'), 'Super Energy from Damage Dealt');
        const [own, nighthawk] = line.steps!;
        expect(own!.cells.map((cell) => cell?.replaced ?? false)).toEqual([true, false]);
        expect(nighthawk).toMatchObject({ source: 'Celestial Nighthawk', override: true });
        expect(nighthawk!.cells[1]).toBeNull();
    });

    it('leave a change out of the activity it does not reach', () => {
        const step = findRow(buildTooltip(voidTitan, 'Class'), 'Passive Cooldown').steps!.find(
            ({ source }) => source === 'Bastion',
        )!;
        expect(step.cells[0]).toBeNull();
        expect(step.cells[1]?.text).toMatch(/^×1\.4/);
    });

    it('show the charge rates of an ability that recharges faster with charges stored', () => {
        const model = buildTooltip(prismaticTitan, 'Melee');
        const first = amount(findRow(model, 'Passive Cooldown').cells[0]!);
        const ability = selectedAbility(prismaticTitan, 'Melee') as Ability;
        [1, 2].forEach((stored) => {
            const line = findRow(model, 'Passive Cooldown with ' + stored + ' stored');
            expect(amount(line.cells[0]!)).toBeCloseTo(
                first / ability.ChargeBasedScaling![stored]!,
                3,
            );
        });
        expect(labels(buildTooltip(warlock, 'Melee')).join()).not.toContain('stored');
    });
});

describe('compare', () => {
    it('is off by default, and adds the values ten points either side when they differ', () => {
        for (const stat of statIds)
            for (const line of rows(buildTooltip(warlock, stat)))
                expect(line.compare, line.label).toBeUndefined();
        const line = findRow(buildTooltip(warlock, 'Melee', { compare: true }), 'Passive Cooldown');
        expect(line.compare!.map(({ label }) => label)).toEqual(['At 45 Melee', 'At 65 Melee']);
        const near = buildTooltip(withPoints(warlock, { Melee: 65 }), 'Melee');
        expect(cellTexts(line.compare![1]!)).toEqual(cellTexts(findRow(near, 'Passive Cooldown')));
        // A Super's cooldown does not depend on the stat, so there is nothing to compare.
        expect(
            findRow(buildTooltip(warlock, 'Super', { compare: true }), 'Passive Cooldown').compare,
        ).toBeUndefined();
    });

    it('stops at 0 and 200', () => {
        for (const [points, label] of [
            [0, 'At 10 Melee'],
            [200, 'At 190 Melee'],
        ] as const) {
            const loadout = withPoints(warlock, { Melee: points });
            const near = rows(buildTooltip(loadout, 'Melee', { compare: true })).flatMap(
                ({ compare = [] }) => compare.map((entry) => entry.label),
            );
            expect(new Set(near)).toEqual(new Set([label]));
        }
    });
});

describe('enhanced section', () => {
    it('shows above 100, or when Compare reaches 101', () => {
        expect(showsEnhanced(100)).toBe(false);
        expect(showsEnhanced(101)).toBe(true);
        expect(showsEnhanced(90, true)).toBe(false);
        expect(showsEnhanced(91, true)).toBe(true);
        for (const stat of armorStats) {
            const at = (value: number, compare = false) =>
                enhancedHead(
                    buildTooltip(withPoints(warlock, { [stat]: value }), stat, { compare }),
                );
            expect(at(100), stat).toBeUndefined();
            expect(at(101)?.tone, stat).toBe('gold');
            expect(at(100, true)?.tone, stat).toBe('off');
        }
    });

    it('marks enhanced values gold only above 100', () => {
        const cell = (points: number) =>
            findRow(
                buildTooltip(withPoints(warlock, { Grenade: points }), 'Grenade', {
                    compare: true,
                }),
                'Grenade Damage Increase',
            ).cells[0]!;
        expect(cell(100).tone).toBe('off');
        expect(cell(150)).toMatchObject({ tone: 'gold', text: '+32.5%' });
    });
});

describe('Health, Class and Grenade rows', () => {
    it('adds the Shields to Health, with the PvE bonus above 100', () => {
        const total = findRow(buildTooltip(voidTitan, 'Health'), 'Total HP');
        expect(cellTexts(total)).toEqual(['210 HP', '230 HP']);
        expect(receipt(total.steps).map(([source, , ...cells]) => [source, ...cells])).toEqual([
            ['Health', '70 HP', '100 HP'],
            ['Base Shield', '+130 HP', '+130 HP'],
            ['Bonus Shield', '+10 HP', undefined],
        ]);
    });

    it('keeps one precision per field, whatever the stat value', () => {
        for (const points of [0, 100, 101, 137, 200]) {
            const model = buildTooltip(withPoints(warlock, { Health: points }), 'Health');
            expect(pve(model, 'Shield Recharge Delay')).toMatch(/^\d\.\d\ds$/);
        }
    });

    it('shows the overshield with its damage resistance, and the Grapple boss bonus', () => {
        const model = buildTooltip(withPoints(hunter, { Grenade: 150 }), 'Class');
        expect(labels(model)).toEqual(
            expect.arrayContaining(['Overshield', 'Overshield Damage Resistance']),
        );
        const boss = 'Grapple Melee Boss Damage Increase';
        const grapple = buildTooltip(withPoints(hunter, { Grenade: 150 }), 'Grenade');
        expect(labels(grapple).some((label) => label.includes('Grapple'))).toBe(true);
        expect(labels(buildTooltip(warlock, 'Grenade'))).not.toContain(boss);
    });
});

describe('Mobility tooltip', () => {
    it('shows Hunter Mobility as 70 in PvE and 40 in PvP, and caps it at 100', () => {
        const bare = buildTooltip({ ...armed(hunter), movement: [] }, 'Mobility');
        expect(bare).toMatchObject({ value: 70, pvpValue: 40, max: 100, hidden: true });
        const loadout: Loadout = {
            ...armed(hunter, 'Rose'),
            movement: [{ hash: sourceHash('Enhanced Athletics'), stacks: 2 }],
        };
        const model = buildTooltip(loadout, 'Mobility');
        expect(model.value).toBe(100);
        expect(model.pvpValue).toBeUndefined();
        const line = findRow(model, 'Effective Mobility');
        expect(line.cells.map((cell) => [cell!.text, cell!.capped])).toEqual([
            ['100', true],
            ['100', true],
        ]);
        expect(receipt(line.steps)).toEqual([
            ['Hunter class', 'Base Mobility', '70', '40'],
            ['Enhanced Athletics', 'Mobility', '+50', '+50'],
            ['Rose', 'Mobility', '+20', '+20'],
        ]);
    });

    it('never shows MIDA Macro-Tool as a modifier without MIDA Multi-Tool', () => {
        const bare = { ...warlock, movement: [] };
        const alone = armed(bare, 'MIDA Macro-Tool');
        expect(movers(alone)).toEqual([]);
        const model = buildTooltip(alone, 'Mobility');
        expect(mods(model)).toEqual([]);
        expect(model.value).toBe(0);
        expect(findRow(model, 'Forward').changedBy).toBeUndefined();
        // With the wrong partner in the other slot it is still nothing.
        expect(movers(armed(bare, 'MIDA Macro-Tool', 'Rose'))).toEqual([]);
    });

    it('shows a paired MIDA Macro-Tool as one combo with both items and both icons', () => {
        const paired = armed({ ...warlock, movement: [] }, 'MIDA Macro-Tool', 'MIDA Multi-Tool');
        expect(movers(paired)).toEqual([
            {
                kind: 'mod',
                label: 'MIDA Macro-Tool + MIDA Multi-Tool',
                items: [
                    { name: 'MIDA Macro-Tool', icon: weapon('MIDA Macro-Tool').icon },
                    { name: 'MIDA Multi-Tool', icon: weapon('MIDA Multi-Tool').icon },
                ],
                note: 'MIDA Synergy',
                effects: ['Mobility +20', 'Longitudinal Multiplier ×1.1102'],
            },
        ]);
        for (const { icon } of movers(paired)[0]!.items) {
            expect(icon?.src.startsWith(cdn)).toBe(true);
        }
        expect(buildTooltip(paired, 'Mobility').value).toBe(20);
        // MIDA Mini-Tool works alone and is stronger as a pair.
        const mini = armed({ ...warlock, movement: [] }, 'MIDA Mini-Tool');
        expect(movers(mini).map(({ label, effects }) => [label, effects])).toEqual([
            ['MIDA Mini-Tool', ['Mobility +20', 'Longitudinal Multiplier ×1.0625']],
        ]);
        expect(
            movers(holdWeapon(mini, weapon('MIDA Multi-Tool').hash)).map(({ label }) => label),
        ).toEqual(['MIDA Multi-Tool']);
    });

    it('shows Exotic armor with the held weapon it needs: both names, both icons', () => {
        expect(movers(voidTitan)).toEqual([
            {
                kind: 'mod',
                label: 'Peacekeepers + MIDA Mini-Tool',
                items: [
                    { name: 'Peacekeepers', icon: iconFor(sourceHash('Peacekeepers')) },
                    { name: 'MIDA Mini-Tool', icon: weapon('MIDA Mini-Tool').icon },
                ],
                effects: ['Mobility +30', 'Sprint Boost 8.50 m/s'],
            },
            {
                kind: 'mod',
                label: 'MIDA Mini-Tool + MIDA Multi-Tool',
                items: [
                    { name: 'MIDA Mini-Tool', icon: weapon('MIDA Mini-Tool').icon },
                    { name: 'MIDA Multi-Tool', icon: weapon('MIDA Multi-Tool').icon },
                ],
                note: 'MIDA Synergy',
                effects: ['Mobility +20', 'Longitudinal Multiplier ×1.1102'],
            },
        ]);
        for (const { items } of movers(voidTitan)) {
            expect(items).toHaveLength(2);
            for (const { icon } of items) expect(icon?.src.startsWith(cdn)).toBe(true);
        }
        expect(movers(armed(voidTitan, 'Multimach CCX'))[0]).toMatchObject({
            label: 'Peacekeepers + Multimach CCX',
        });
        expect(movers(solarHunter)).toMatchObject([
            {
                label: 'Radiant Dance Machines + Ace of Spades',
                items: [{ name: 'Radiant Dance Machines' }, { name: 'Ace of Spades' }],
                effects: [
                    'Mobility +30',
                    'Longitudinal Multiplier ×1.045',
                    'Sideways Multiplier ×1.1',
                ],
            },
        ]);
        const lucky = armed(wearing(solarHunter, 'Lucky Pants'), 'Rose');
        expect(movers(lucky).map(({ label, effects }) => [label, effects])).toEqual([
            // Hunters already sprint at 8.6 m/s, so an 8.5 m/s floor gains them nothing.
            ['Lucky Pants + Rose', ['Sprint Boost 8.50 m/s']],
            ['Rose', ['Mobility +20', 'Longitudinal Multiplier ×1.0625']],
        ]);
        // The wrong weapon in hand: the armor is not a modifier at all.
        const wrong = armed(voidTitan, 'MIDA Multi-Tool', 'MIDA Mini-Tool');
        expect(movers(wrong).map(({ label }) => label)).toEqual(['MIDA Multi-Tool']);
    });

    it('gives every movement effect its unit, and shows a set perk with its own icon', () => {
        expect(movers(armed(prismaticTitan))).toEqual([
            {
                kind: 'mod',
                label: 'Sublime Transit',
                items: [{ name: 'Sublime Transit', icon: iconFor(3091068917) }],
                note: 'Per Audacia 4-Piece',
                effects: ['Mobility +15', 'Sprint Boost 8.50 m/s'],
            },
        ]);
        expect(iconFor(3091068917)).toBeDefined();
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        expect(
            movers({
                ...armed(prismaticTitan),
                movement: [{ hash: transit, equippedPieces: 3 }],
            }),
        ).toEqual([]);
        expect(movers(armed(warlock))).toMatchObject([
            {
                label: 'Transversive Steps',
                effects: ['Sprint Boost 8.50 m/s', 'Crouch Additive +5 m/s'],
            },
        ]);
        const dilation = wearing(
            configureLoadout(armed(warlock), 'Warlock', 'Void'),
            'Echo of Dilation',
        );
        expect(movers(dilation)).toMatchObject([
            { label: 'Echo of Dilation', effects: ['Crouch Multiplier ×2'] },
        ]);
    });

    it('shows what the held weapon does, as a range where Handling decides', () => {
        const held = (...names: string[]) => armed(voidTitan, ...names);
        const effects = (name: string) =>
            mobilityMods({ ...held(name), movement: [] }).flatMap((mod) =>
                mod.effects.map(({ name: type, value }) => [mod.label, type, value]),
            );
        expect(effects('Thunderlord')).toEqual([['Thunderlord', 'Walk Speed Penalty', '−10–20%']]);
        expect(effects('Gjallarhorn')).toEqual([['Gjallarhorn', 'Walk Speed Penalty', '−10–20%']]);
        expect(effects('Sleeper Simulant').map(([label]) => label)).toEqual(
            effects('Sleeper Simulant').map(() => 'Sleeper Simulant'),
        );
        expect(effects('Ace of Spades')).toEqual([]);

        const bare = buildTooltip({ ...held('Thunderlord'), movement: [] }, 'Mobility');
        expect(pve(bare, 'Forward')).toBe('4.48–5.04');
        expect(findRow(bare, 'Forward').changedBy?.map(({ name }) => name)).toEqual([
            'Thunderlord',
        ]);

        const penalty = (...names: string[]) =>
            rows(buildTooltip(held(...names), 'Mobility')).find(
                ({ label }) => label === 'ADS Walk Speed Penalty',
            )?.cells[0]?.text;
        expect(penalty()).toBeUndefined();
        expect(penalty('Ace of Spades')).toBe('−22.5–27.5%');
        expect(penalty('MIDA Multi-Tool')).toBe('−25%');
        // Only the weapon in hand counts.
        expect(penalty('MIDA Multi-Tool', 'Thunderlord')).toBe('−25%');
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
        expect(pve(after, 'Forward')).not.toEqual(pve(before, 'Forward'));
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

describe('tooltip text', () => {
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
            'restore ' + pve(model, 'Orb of Power Health Restore') + ' over 1.5 seconds',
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

    it('describes Mobility with the overview and the class, and each source on its own line', () => {
        const text = (id: string) => resolveLocale(locale, 'Movement.' + id)!;
        const model = buildTooltip(voidTitan, 'Mobility');
        expect(model.summary).toEqual([
            text('Overview'),
            text('Classes.' + classHash('Titan') + '.Description'),
        ]);
        expect(mods(model).map(({ explain }) => explain?.text)).toEqual([
            text('Sources.' + sourceHash('Peacekeepers') + '.Description'),
            text('Sources.' + sourceHash('MIDA Synergy') + '.Description'),
        ]);
    });

    it('explains every stat with its Overview text', () => {
        for (const stat of armorStats) {
            expect(buildTooltip(warlock, stat).about?.text, stat).toBe(
                resolveLocale(locale, stat + '.Overview'),
            );
        }
    });
});
