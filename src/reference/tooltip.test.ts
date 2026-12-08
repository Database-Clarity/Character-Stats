import { describe, expect, it } from 'vitest';
import {
    effectiveCooldown,
    effectiveSuperDuration,
    loadoutActiveRegen,
    movementJumpHeight,
    movementSpeed,
} from '../core/calc';
import type { SuperAbility } from '../core/entities';
import { abilityStats, fieldValue, movement, statIds, stats, type StatId } from './data';
import {
    classHash,
    configureLoadout,
    elements,
    eligibleAbilities,
    equippableMovement,
    equippableOverrides,
    equippedOverrides,
    guardians,
    loadoutOptions,
    presets,
    ruleContext,
    selectedAbility,
    toggleMovement,
    type Loadout,
} from './loadout';
import {
    RESERVED_LINES,
    buildTooltip,
    formatTime,
    lineCount,
    mobilitySources,
    neighborColumns,
    type Line,
    type TooltipModel,
} from './tooltip';

const [warlock, hunter, voidTitan, prismaticTitan] = presets.map(({ loadout }) => loadout) as [
    Loadout,
    Loadout,
    Loadout,
    Loadout,
];
const sourceHash = (name: string) => movement.Sources.find(({ Name }) => Name === name)!.Hash;

type Row = Extract<Line, { kind: 'row' }>;
const rows = (model: TooltipModel) =>
    model.lines.filter((line): line is Row => line.kind === 'row');
const findRow = (model: TooltipModel, label: string) => {
    const match = rows(model).find((line) => line.label === label);
    if (!match) throw new Error('No row ' + label + ' in ' + model.stat);
    return match;
};
const current = (model: TooltipModel, label: string) => findRow(model, label).cells[1]!;
const mods = (model: TooltipModel) =>
    model.lines.flatMap((line) => (line.kind === 'mod' && line.plus ? [line] : []));
const texts = (model: TooltipModel) =>
    model.lines.flatMap((line) =>
        line.kind === 'row'
            ? [line.label, line.hint, ...line.cells.map((cell) => cell?.text)]
            : line.kind === 'note'
              ? [line.text]
              : line.kind === 'mod'
                ? [line.label, line.effect, line.value]
                : [line.label, line.hint, ...line.columns],
    );

describe('stat tooltip model', () => {
    it('builds all seven tooltips for every preset and activity with finite, resolved text', () => {
        for (const { loadout } of presets) {
            for (const activity of ['PVE', 'PVP'] as const) {
                for (const stat of statIds) {
                    const model = buildTooltip({ ...loadout, activity }, stat);
                    expect(model.lines[0]).toMatchObject({ kind: 'head' });
                    for (const text of texts(model)) {
                        expect(text ?? '').not.toMatch(/NaN|undefined|Infinity|\{\{/);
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
        const maxed = buildTooltip(
            { ...warlock, points: { ...warlock.points, Weapons: 200 } },
            'Weapons',
        );
        expect(findRow(maxed, 'Reload duration').cells.map((cell) => cell?.text)).toEqual([
            '−10%',
            '−10%',
            undefined,
        ]);
    });

    it('shows the equipped cooldown from the core calculator in every column', () => {
        for (const { loadout } of presets) {
            for (const stat of ['Melee', 'Grenade', 'Class'] as const) {
                const model = buildTooltip(loadout, stat);
                const ability = selectedAbility(loadout, stat);
                const cells = rows(model)[0]!.cells;
                model.columns.forEach((column, index) => {
                    if (column === null) return expect(cells[index]).toBeNull();
                    const { cooldown } = effectiveCooldown(
                        stats[stat].source,
                        ability,
                        column,
                        equippedOverrides(loadout, stat),
                        loadout.activity,
                        ruleContext(loadout),
                    );
                    expect(cells[index]).toMatchObject({
                        text: formatTime(cooldown),
                        exact: cooldown + 's',
                    });
                });
            }
        }
    });

    it('lists each applied override under the ability with what it changes', () => {
        expect(mods(buildTooltip(warlock, 'Grenade'))).toEqual([
            { kind: 'mod', plus: true, label: 'Warlock', effect: 'cooldown ×0.909' },
        ]);
        expect(mods(buildTooltip(prismaticTitan, 'Melee'))).toEqual([
            { kind: 'mod', plus: true, label: 'Prismatic Titan', effect: 'cooldown ×1.429' },
        ]);
        // Bastion lengthens Barricade cooldowns only in PvP; its chunk override applies everywhere.
        expect(mods(buildTooltip(voidTitan, 'Class'))).toEqual([
            { kind: 'mod', plus: true, label: 'Bastion', effect: 'cooldown ×1.408 · chunk ×0.5' },
        ]);
        expect(mods(buildTooltip({ ...voidTitan, activity: 'PVE' }, 'Class'))).toEqual([
            { kind: 'mod', plus: true, label: 'Bastion', effect: 'chunk ×0.5' },
        ]);

        const unbreakable = equippableOverrides('Titan', 'Void').find(
            ({ override }) => override.Name === 'Unbreakable - Void Aspect',
        )!.override.Hash;
        const grenade = buildTooltip(
            { ...voidTitan, activity: 'PVE', overrides: [unbreakable] },
            'Grenade',
        );
        expect(mods(grenade)).toEqual([
            { kind: 'mod', plus: true, label: 'Unbreakable', effect: 'base 3:40 · chunk ×0.5' },
        ]);
        expect(findRow(grenade, 'Chunk energy').hint).toBe('×0.5 base');
    });

    it('leaves an equipped override out when it does not affect the equipped ability', () => {
        // Threaded Specter penalizes Gambler's and Marksman's Dodge, not Acrobat's.
        expect(mods(buildTooltip(hunter, 'Class'))).toEqual([]);
        const gambler = eligibleAbilities('Class', 'Hunter', 'Prismatic').find(({ Name }) =>
            Name.startsWith("Gambler's"),
        )!;
        const model = buildTooltip(
            { ...hunter, equipped: { ...hunter.equipped, Class: gambler.Hash } },
            'Class',
        );
        expect(mods(model).map(({ label, effect }) => [label, effect])).toEqual([
            ['Threaded Specter', 'cooldown ×1.667'],
        ]);
    });

    it('multiplies chunk energy by the stat energy gain and adds a row per stored charge', () => {
        const model = buildTooltip(prismaticTitan, 'Melee');
        const points = prismaticTitan.points.Melee;
        const gain = fieldValue('Melee', 'EnergyGainScalar', points);
        expect(current(model, 'Energy gain').text).toBe('×' + gain);
        expect(findRow(model, 'Chunk energy').hint).toBe('×0.7 base');
        expect(current(model, 'Chunk energy').exact ?? current(model, 'Chunk energy').text).toBe(
            '×' + 0.7 * gain,
        );

        const cooldown = effectiveCooldown(
            stats.Melee.source,
            selectedAbility(prismaticTitan, 'Melee'),
            points,
            equippedOverrides(prismaticTitan, 'Melee'),
        ).cooldown;
        expect(findRow(model, 'Frenzied Blade').hint).toBe('0 stored');
        expect(findRow(model, '1 charge stored')).toMatchObject({ hint: '+35% rate' });
        expect(current(model, '1 charge stored').exact).toBe(cooldown / 1.35 + 's');
        expect(findRow(model, '2 charges stored')).toMatchObject({ hint: '+70% rate' });
        expect(current(model, '2 charges stored').exact).toBe(cooldown / 1.7 + 's');

        // Withering Blade stores two charges that recharge at one rate.
        expect(findRow(buildTooltip(hunter, 'Melee'), '1 charge stored').hint).toBe('same rate');
        expect(rows(buildTooltip(warlock, 'Melee')).map(({ label }) => label)).not.toContain(
            '1 charge stored',
        );
    });

    it('marks enhanced values gold only above 100 and keeps baseline values lit', () => {
        const at = (points: number) =>
            buildTooltip({ ...warlock, points: { ...warlock.points, Health: points } }, 'Health');
        const tones = (model: TooltipModel, label: string) =>
            findRow(model, label).cells.map((cell) => cell?.tone);
        expect(tones(at(100), 'Bonus shield')).toEqual(['off', 'off', 'gold']);
        expect(tones(at(100), 'Shield recharge delay')).toEqual(['on', 'on', 'gold']);
        expect(tones(at(111), 'Bonus shield')).toEqual(['gold', 'gold', 'gold']);
        expect(tones(at(111), 'Orb heal')).toEqual(['on', 'on', 'on']);
        expect(at(100).enhanced).toBe(false);
        expect(at(101).enhanced).toBe(true);
        // A row shares one precision so that its columns line up.
        expect(findRow(at(100), 'Shield recharge delay').cells.map((cell) => cell?.text)).toEqual([
            '5.30s',
            '5.30s',
            fieldValue('Health', 'ShieldRechargeDelay', 110).toFixed(2) + 's',
        ]);
        expect(current(at(200), 'Shield recharge delay').text).toBe(
            fieldValue('Health', 'ShieldRechargeDelay', 200) + 's',
        );
    });

    it('switches activity values in place and mutes rows that belong to the other activity', () => {
        const pve = buildTooltip(warlock, 'Health');
        const pvp = buildTooltip({ ...warlock, activity: 'PVP' }, 'Health');
        expect(pve.lines.map(({ kind }) => kind)).toEqual(pvp.lines.map(({ kind }) => kind));
        expect(current(pve, 'Health').text).toBe('70 HP');
        expect(current(pvp, 'Health').text).toBe('100 HP');
        expect(findRow(pve, 'Health DR').muted).toBe(false);
        expect(findRow(pvp, 'Health DR').muted).toBe(true);
        expect(current(pve, 'Total HP').text).toBe('200 HP');
        expect(current(pvp, 'Total HP').text).toBe('230 HP');

        const weapons = buildTooltip(warlock, 'Weapons');
        expect(findRow(weapons, 'Damage vs Guardians').muted).toBe(true);
        expect(findRow(weapons, 'Power vs bosses').muted).toBe(false);

        // Acrobat's Dodge has its own PvP cooldown.
        const dodge = (activity: Loadout['activity']) =>
            rows(buildTooltip({ ...hunter, activity }, 'Class'))[0]!.cells[1]!.exact;
        expect(dodge('PVP')).not.toBe(dodge('PVE'));
    });

    it('reports Super cooldown once, active regen per column, and regen overrides beneath it', () => {
        const model = buildTooltip(hunter, 'Super');
        const ability = selectedAbility(hunter, 'Super') as SuperAbility;
        expect(findRow(model, 'Golden Gun: Marksman').cells.map((cell) => cell?.text)).toEqual([
            undefined,
            formatTime(ability.BaseCooldown.pve),
            undefined,
        ]);
        const regen = findRow(model, 'Active regen');
        model.columns.forEach((column, index) => {
            const value = loadoutActiveRegen(
                stats.Super.source,
                ability,
                column!,
                loadoutOptions(hunter),
            );
            expect(regen.cells[index]!.exact ?? regen.cells[index]!.text).toBe('×' + value);
        });
        // Celestial Nighthawk keeps the Prismatic PvP penalty on Golden Gun.
        expect(mods(model)).toEqual([
            { kind: 'mod', plus: true, label: 'Hawkeye Hack', effect: 'base ×0.81' },
        ]);
        const order = model.lines.map((line) => ('label' in line ? line.label : ''));
        expect(order.indexOf('Hawkeye Hack')).toBe(order.indexOf('Active regen') + 1);
    });

    it('adds enhanced duration and its caveat only for timed Supers', () => {
        for (const loadout of [warlock, voidTitan]) {
            const model = buildTooltip(loadout, 'Super');
            const ability = selectedAbility(loadout, 'Super') as SuperAbility;
            expect(findRow(model, 'Duration').hint).toBe('base 30s');
            expect(current(model, 'Duration')).toMatchObject({
                text:
                    effectiveSuperDuration(stats.Super.source, ability, loadout.points.Super) + 's',
                tone: 'gold',
            });
            expect(model.lines.at(-1)).toMatchObject({ kind: 'note', lines: 2 });
            expect(texts(model).join(' ')).toContain('is unconfirmed');
        }
        const untimed = buildTooltip(hunter, 'Super');
        expect(rows(untimed).map(({ label }) => label)).not.toContain('Duration');
        expect(untimed.lines.some(({ kind }) => kind === 'note')).toBe(false);
    });

    it('shows the overshield, its damage resistance, and the Grapple boss-melee cap', () => {
        const model = buildTooltip(prismaticTitan, 'Class');
        const points = prismaticTitan.points.Class;
        expect(current(model, 'Overshield')).toEqual({
            text: '+' + fieldValue('Class', 'PVEOvershieldHP', points) + ' HP',
            tone: 'gold',
        });
        expect(findRow(model, 'Overshield DR')).toMatchObject({ tag: 'PvE' });
        expect(current(model, 'Overshield DR').text).toBe('25%');
        const pvp = buildTooltip({ ...prismaticTitan, activity: 'PVP' }, 'Class');
        expect(findRow(pvp, 'Overshield DR')).toMatchObject({ tag: 'PvP' });
        expect(current(pvp, 'Overshield DR').text).toBe('50%');

        const grapple = buildTooltip(hunter, 'Grenade');
        expect(findRow(grapple, 'Grapple melee vs bosses')).toMatchObject({ muted: true });
        expect(findRow(grapple, 'Grapple melee vs bosses')).toMatchObject({
            layout: 'wide',
            cells: [{ text: 'up to +32.5%' }],
        });
        expect(rows(buildTooltip(warlock, 'Grenade')).map(({ label }) => label)).not.toContain(
            'Grapple melee vs bosses',
        );
    });

    it('breaks hidden Mobility down by source and matches the movement calculators', () => {
        const lightweight = { hash: sourceHash('Lightweight Frame') };
        const athletics = { hash: sourceHash('Enhanced Athletics'), stacks: 2 };
        const loadout: Loadout = {
            ...hunter,
            activity: 'PVE',
            movement: [athletics, lightweight],
        };
        const model = buildTooltip(loadout, 'Mobility');
        const input = { classHash: classHash('Hunter'), activity: 'PVE' as const };
        const jump = movementJumpHeight({ ...input, sources: loadout.movement }, movement);
        expect(model).toMatchObject({ value: 100, max: 100, hidden: true, enhanced: false });
        expect(model.lines.filter(({ kind }) => kind === 'mod')).toEqual([
            { kind: 'mod', plus: false, label: 'Hunter base', effect: 'PvE', value: '70' },
            { kind: 'mod', plus: true, label: 'Enhanced Athletics ×2', effect: '', value: '+50' },
            {
                kind: 'mod',
                plus: true,
                label: 'Lightweight Frame',
                effect: '×1.063 fwd/back',
                value: '+20',
            },
        ]);
        expect(findRow(model, 'Mobility')).toMatchObject({ hint: '140 before the cap' });
        expect(current(model, 'Mobility')).toBeUndefined();
        expect(findRow(model, 'Mobility').cells[0]!.text).toBe('100 / 100');

        for (const direction of ['Forward', 'Backward', 'Sideways'] as const) {
            const cells = findRow(model, direction).cells;
            (['Standing', 'Crouched'] as const).forEach((posture, index) => {
                const result = movementSpeed(
                    { ...input, sources: loadout.movement, direction, posture },
                    movement,
                );
                expect(cells[index]!.text).toBe(result.speed.toFixed(2));
                expect(cells[index]!.capped ?? false).toBe(result.cappedBy !== undefined);
            });
        }
        // Hunter's 8.6 m/s sprint with a Lightweight weapon exceeds the 9 m/s forward cap.
        expect(findRow(model, 'Sprint').cells).toEqual([
            { text: '9.00', tone: 'on', capped: true },
            { text: '—', tone: 'off' },
        ]);
        expect(findRow(model, 'Tap').cells[0]!.text).toBe(jump.tap.toFixed(2) + ' m');
        expect(findRow(model, 'Hold').cells[0]!.text).toBe(
            jump.holdMin.toFixed(2) + '–' + jump.holdMax.toFixed(2) + ' m',
        );
    });

    it('describes set bonuses, standing-only penalties, and unboosted sources', () => {
        expect(mobilitySources(prismaticTitan)).toEqual([
            { label: 'Sublime Transit 4pc', mobility: 15, effects: ['sprint ≥8.5'] },
        ]);
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        expect(
            mobilitySources({
                ...prismaticTitan,
                movement: [{ hash: transit, equippedPieces: 3 }],
            }),
        ).toEqual([]);
        const held = (name: string, boosted = false) =>
            mobilitySources({
                ...prismaticTitan,
                movement: [{ hash: sourceHash(name), boosted }],
            });
        expect(held("Ahamkara's Eye (One Thousand Voices)")).toEqual([
            {
                label: "Ahamkara's Eye",
                mobility: 0,
                effects: ['×0.833 standing strafe', '×0.79 jump'],
            },
        ]);
        expect(held('MIDA Synergy (Macro-Tool)')).toEqual([
            { label: 'MIDA Synergy', mobility: 0, effects: [] },
        ]);
        expect(held('MIDA Synergy (Macro-Tool)', true)).toEqual([
            { label: 'MIDA Synergy', mobility: 20, effects: ['×1.11 fwd/back'] },
        ]);
        expect(mobilitySources(warlock)[0]).toMatchObject({
            label: 'Strange Protractor',
            effects: ['sprint ≥8.5', '+5 crouch'],
        });
    });

    it('reserves exactly the tallest tooltip any loadout can produce for each stat', () => {
        const tallest = Object.fromEntries(statIds.map((stat) => [stat, 0])) as Record<
            StatId,
            number
        >;
        let longestModifier = 0;
        const measure = (loadout: Loadout, stat: StatId) => {
            const model = buildTooltip(loadout, stat);
            tallest[stat] = Math.max(tallest[stat], lineCount(model));
            for (const { label, effect = '', value = '' } of mods(model))
                longestModifier = Math.max(longestModifier, (label + effect + value).length);
        };
        for (const guardian of guardians) {
            for (const element of elements) {
                const base = configureLoadout(warlock, guardian, element);
                const overrides = equippableOverrides(guardian, element).map(
                    ({ override }) => override.Hash,
                );
                for (const activity of ['PVE', 'PVP'] as const) {
                    for (const stat of abilityStats) {
                        for (const ability of eligibleAbilities(stat, guardian, element)) {
                            for (const superAbility of eligibleAbilities(
                                'Super',
                                guardian,
                                element,
                            )) {
                                measure(
                                    {
                                        ...base,
                                        activity,
                                        overrides,
                                        equipped: {
                                            ...base.equipped,
                                            Super: superAbility.Hash,
                                            [stat]: ability.Hash,
                                        },
                                    },
                                    stat,
                                );
                            }
                        }
                    }
                    measure({ ...base, activity }, 'Health');
                    measure({ ...base, activity }, 'Weapons');
                    // One Exotic armor piece and one held weapon join every freely stacking source.
                    const sources = equippableMovement(guardian, element);
                    for (const armor of sources) {
                        for (const weapon of sources) {
                            const active = [...sources, armor, weapon].reduce<Loadout['movement']>(
                                (list, { Hash }) => toggleMovement(list, Hash, true),
                                [],
                            );
                            measure({ ...base, activity, movement: active }, 'Mobility');
                        }
                    }
                }
            }
        }
        expect(tallest).toEqual(RESERVED_LINES);
        // A modifier's name and effect share one 288px line of 11px text: about 52 characters.
        expect(longestModifier).toBeLessThanOrEqual(52);
    });
});
