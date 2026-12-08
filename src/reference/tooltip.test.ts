import { describe, expect, it } from 'vitest';
import {
    activityValue,
    effectiveCooldown,
    effectiveSuperDuration,
    loadoutActiveRegen,
    movementJumpHeight,
    movementSpeed,
} from '../core/calc';
import type { SuperAbility } from '../core/entities';
import { cleanNumber, formatDecimal, formatMovementSpeed } from '../core/format';
import { abilities, abilityStats, fieldValue, movement, statIds, stats, type StatId } from './data';
import {
    classHash,
    configureLoadout,
    displayName,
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
    durationCaveat,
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
const activities = ['PVE', 'PVP'] as const;

type Row = Extract<Line, { kind: 'row' }>;
type Mod = Extract<Line, { kind: 'mod' }>;
const rows = (model: TooltipModel) =>
    model.lines.filter((line): line is Row => line.kind === 'row');
const findRow = (model: TooltipModel, label: string) => {
    const match = rows(model).find((line) => line.label === label);
    if (!match) throw new Error('No row ' + label + ' in ' + model.stat);
    return match;
};
const current = (model: TooltipModel, label: string) => findRow(model, label).cells[1]!;
const wideText = (model: TooltipModel, label: string) => findRow(model, label).cells[0]!.text;
const mods = (model: TooltipModel) =>
    model.lines.flatMap((line): Mod[] => (line.kind === 'mod' && line.plus ? [line] : []));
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
const withClass = (loadout: Loadout, name: string) => {
    const ability = eligibleAbilities('Class', loadout.guardian, loadout.element).find(
        ({ Name }) => displayName(Name) === name,
    )!;
    return { ...loadout, equipped: { ...loadout.equipped, Class: ability.Hash } };
};

/** Every preset in both activities at a spread of stat values. */
function* sweep() {
    for (const { loadout } of presets) {
        for (const activity of activities) {
            for (let points = 0; points <= 200; points += 25) {
                const all = Object.fromEntries(
                    Object.keys(loadout.points).map((stat) => [stat, points]),
                ) as Loadout['points'];
                yield { ...loadout, activity, points: all };
            }
        }
    }
}

describe('stat tooltip model', () => {
    it('builds all seven tooltips for every preset and activity with finite, resolved text', () => {
        for (const { loadout } of presets) {
            for (const activity of activities) {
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
            '−10.0%',
            '−10.0%',
            undefined,
        ]);
    });

    it('names the equipped ability under the stat and labels its first row Cooldown', () => {
        for (const { loadout } of presets) {
            for (const stat of abilityStats) {
                const model = buildTooltip(loadout, stat);
                expect(model.subtitle).toBe(displayName(selectedAbility(loadout, stat).Name));
                expect(rows(model)[0]).toMatchObject({ label: 'Cooldown', strong: true });
            }
            expect(buildTooltip(loadout, 'Health').subtitle).toBeUndefined();
            expect(buildTooltip(loadout, 'Weapons').subtitle).toBeUndefined();
            expect(buildTooltip(loadout, 'Mobility').subtitle).toBeUndefined();
        }
    });

    it('shows the equipped cooldown from the core calculator in every column', () => {
        for (const { loadout } of presets) {
            for (const stat of ['Melee', 'Grenade', 'Class'] as const) {
                const model = buildTooltip(loadout, stat);
                const ability = selectedAbility(loadout, stat);
                const cells = findRow(model, 'Cooldown').cells;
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
                        exact: cleanNumber(cooldown) + 's',
                    });
                });
            }
        }
    });

    it('lists each applied override with what it changes, and the value it replaces', () => {
        expect(mods(buildTooltip(warlock, 'Grenade'))).toEqual([
            { kind: 'mod', plus: true, label: 'Warlock class', effect: 'cooldown ×0.909' },
        ]);
        expect(mods(buildTooltip(prismaticTitan, 'Melee'))).toEqual([
            {
                kind: 'mod',
                plus: true,
                label: 'Prismatic Titan subclass',
                effect: 'cooldown ×1.429',
            },
        ]);
        // Bastion lengthens Barricade cooldowns only in PvP. Its chunk override matches Towering
        // Barricade's own 0.5, so it changes nothing else in either activity.
        expect(mods(buildTooltip(voidTitan, 'Class'))).toEqual([
            { kind: 'mod', plus: true, label: 'Bastion', effect: 'cooldown ×1.408' },
        ]);
        expect(mods(buildTooltip({ ...voidTitan, activity: 'PVE' }, 'Class'))).toEqual([
            { kind: 'mod', plus: true, label: 'Bastion', effect: 'no change in PvE', muted: true },
        ]);

        const unbreakable = equippableOverrides('Titan', 'Void').find(
            ({ override }) => override.Name === 'Unbreakable - Void Aspect',
        )!.override.Hash;
        const loadout: Loadout = { ...voidTitan, activity: 'PVE', overrides: [unbreakable] };
        const grenade = buildTooltip(loadout, 'Grenade');
        const base = activityValue(selectedAbility(loadout, 'Grenade').BaseCooldown, 'PVE');
        expect(mods(grenade)).toEqual([
            {
                kind: 'mod',
                plus: true,
                label: 'Unbreakable',
                effect: 'base ' + formatTime(base) + ' → 3:40 · chunk ×0.5',
            },
        ]);
        expect(findRow(grenade, 'Chunk energy').hint).toBe('×0.5 base');
    });

    it('leaves an equipped override out when it does not affect the equipped ability', () => {
        // Threaded Specter penalizes Gambler's and Marksman's Dodge, not Acrobat's.
        expect(mods(buildTooltip(withClass(hunter, "Acrobat's Dodge"), 'Class'))).toEqual([]);
        expect(
            mods(buildTooltip(hunter, 'Class')).map(({ label, effect }) => [label, effect]),
        ).toEqual([['Threaded Specter', 'cooldown ×1.667']]);
    });

    it('multiplies chunk energy by the stat energy gain and adds a row per faster charge', () => {
        const model = buildTooltip(prismaticTitan, 'Melee');
        const points = prismaticTitan.points.Melee;
        const gain = fieldValue('Melee', 'EnergyGainScalar', points);
        expect(current(model, 'Energy gain').text).toBe('×' + formatDecimal(gain, 3));
        expect(findRow(model, 'Chunk energy').hint).toBe('×0.7 base');
        const chunk = current(model, 'Chunk energy');
        expect(Number((chunk.exact ?? chunk.text).slice(1))).toBe(cleanNumber(0.7 * gain));

        const cooldown = effectiveCooldown(
            stats.Melee.source,
            selectedAbility(prismaticTitan, 'Melee'),
            points,
            equippedOverrides(prismaticTitan, 'Melee'),
        ).cooldown;
        expect(findRow(model, 'Cooldown').hint).toBe('0 stored');
        expect(findRow(model, '1 stored')).toMatchObject({ hint: '+35% rate' });
        expect(current(model, '1 stored').exact).toBe(cleanNumber(cooldown / 1.35) + 's');
        expect(findRow(model, '2 stored')).toMatchObject({ hint: '+70% rate' });
        expect(current(model, '2 stored').exact).toBe(cleanNumber(cooldown / 1.7) + 's');

        // Withering Blade stores two charges that recharge at one rate: the hint says so.
        const withering = buildTooltip(hunter, 'Melee');
        expect(findRow(withering, 'Cooldown').hint).toBe('2 charges');
        expect(rows(withering).map(({ label }) => label)).not.toContain('1 stored');
        expect(findRow(buildTooltip(warlock, 'Melee'), 'Cooldown').hint).toBeUndefined();
    });

    it('marks enhanced values gold only above 100 and keeps baseline values lit', () => {
        const at = (points: number) =>
            buildTooltip({ ...warlock, points: { ...warlock.points, Health: points } }, 'Health');
        const tones = (model: TooltipModel, label: string) =>
            findRow(model, label).cells.map((cell) => cell?.tone);
        expect(tones(at(100), 'Bonus shield')).toEqual(['off', 'off', 'gold']);
        expect(tones(at(100), 'Shield delay')).toEqual(['on', 'on', 'gold']);
        expect(tones(at(111), 'Bonus shield')).toEqual(['gold', 'gold', 'gold']);
        expect(tones(at(111), 'Orb heal')).toEqual(['on', 'on', 'on']);
        expect(at(100).enhanced).toBe(false);
        expect(at(101).enhanced).toBe(true);
        expect(findRow(at(100), 'Shield delay').cells.map((cell) => cell?.text)).toEqual([
            '5.30s',
            '5.30s',
            formatDecimal(fieldValue('Health', 'ShieldRechargeDelay', 110), 2) + 's',
        ]);
    });

    it('keeps one precision per field, whatever the stat value', () => {
        // Below 100 every shield delay is 5.3s; it still shows the two decimals it needs above.
        const low = buildTooltip(prismaticTitan, 'Health');
        expect(current(low, 'Shield delay').text).toBe('5.30s');
        const high = buildTooltip(voidTitan, 'Health');
        expect(current(high, 'Shield delay').text).toBe(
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
        expect(findRow(flat, 'Cooldown').cells.map((cell) => cell?.same)).toEqual([
            true,
            undefined,
            true,
        ]);
        const changing = buildTooltip(warlock, 'Melee');
        expect(findRow(changing, 'Cooldown').cells.some((cell) => cell?.same)).toBe(false);
        // At 100 the next column is enhanced, so it is not the same value.
        const edge = buildTooltip(
            { ...warlock, points: { ...warlock.points, Health: 100 } },
            'Health',
        );
        expect(findRow(edge, 'Shield delay').cells.some((cell) => cell?.same)).toBe(false);
    });

    it('switches activity values in place without adding or removing a line', () => {
        for (const { loadout } of presets) {
            for (const stat of statIds) {
                const pve = buildTooltip({ ...loadout, activity: 'PVE' }, stat);
                const pvp = buildTooltip({ ...loadout, activity: 'PVP' }, stat);
                expect(lineCount(pve), stat).toBe(lineCount(pvp));
            }
        }
        const pve = buildTooltip(warlock, 'Health');
        const pvp = buildTooltip({ ...warlock, activity: 'PVP' }, 'Health');
        expect(pve.lines.map(({ kind }) => kind)).toEqual(pvp.lines.map(({ kind }) => kind));
        expect(wideText(pve, 'Health')).toBe('70 HP · 34.12% DR');
        expect(wideText(pvp, 'Health')).toBe('100 HP');
        expect(findRow(pve, 'Health').tag).toBe('PvE');
        expect(findRow(pvp, 'Health').tag).toBe('PvP');
        expect(current(pve, 'Total HP').text).toBe('200 HP');
        expect(current(pvp, 'Total HP').text).toBe('230 HP');

        const weapons = buildTooltip(warlock, 'Weapons');
        expect(findRow(weapons, 'Guardian damage').muted).toBe(true);
        expect(findRow(weapons, 'Power').muted).toBe(false);

        // Acrobat's Dodge has its own PvP cooldown.
        const acrobat = withClass(hunter, "Acrobat's Dodge");
        const dodge = (activity: Loadout['activity']) =>
            current(buildTooltip({ ...acrobat, activity }, 'Class'), 'Cooldown').exact;
        expect(dodge('PVP')).not.toBe(dodge('PVE'));
    });

    it('tags every row scoped to one activity and never colors the other activity gold', () => {
        const scoped = new Map<string, string>();
        for (const loadout of sweep()) {
            for (const stat of statIds) {
                const model = buildTooltip(loadout, stat);
                let group: Row | undefined;
                for (const line of rows(model)) {
                    if (!line.indent) group = line;
                    if (!line.muted) continue;
                    // A muted row is tagged, or sits in a tagged group that is muted with it.
                    const owner = line.indent ? group : line;
                    expect(owner?.tag, stat + ' ' + line.label).toMatch(/^Pv[EP]$/);
                    expect(owner?.muted).toBe(true);
                    scoped.set(stat + ' ' + line.label, owner!.tag!);
                    for (const cell of line.cells) expect(cell?.tone).not.toBe('gold');
                }
            }
        }
        expect(Object.fromEntries(scoped)).toEqual({
            'Health Bonus shield': 'PvE',
            'Grenade Grapple melee vs bosses': 'PvE',
            'Weapons Minor/Elite damage': 'PvE',
            'Weapons Damage vs bosses': 'PvE',
            'Weapons Primary/Special': 'PvE',
            'Weapons Power': 'PvE',
            'Weapons Guardian damage': 'PvP',
        });
        // The data does not scope ammo bricks to an activity, so the tooltip does not either.
        const pvp = buildTooltip({ ...hunter, activity: 'PVP' }, 'Weapons');
        expect(findRow(pvp, 'Bonus ammo chance')).not.toHaveProperty('muted');
        expect(current(pvp, 'Bonus ammo chance').tone).toBe('gold');
    });

    it('reports Super cooldown once, active regen per column, and the effective regen base', () => {
        const ability = selectedAbility(hunter, 'Super') as SuperAbility;
        for (const activity of activities) {
            const loadout = { ...hunter, activity };
            const model = buildTooltip(loadout, 'Super');
            expect(findRow(model, 'Cooldown').cells.map((cell) => cell?.text)).toEqual([
                undefined,
                formatTime(activityValue(ability.BaseCooldown, activity)),
                undefined,
            ]);
            const regen = findRow(model, 'Active regen');
            model.columns.forEach((column, index) => {
                const value = loadoutActiveRegen(
                    stats.Super.source,
                    ability,
                    column!,
                    loadoutOptions(loadout),
                );
                expect(regen.cells[index]!.exact ?? regen.cells[index]!.text).toBe(
                    '×' + cleanNumber(value),
                );
            });
            const order = model.lines.map((line) => ('label' in line ? line.label : ''));
            expect(order.indexOf('Celestial Nighthawk')).toBe(order.indexOf('Active regen') + 1);
        }
        // In PvE, Celestial Nighthawk replaces Golden Gun's 2.7 base with 0.9, and the hint uses it.
        const pve = buildTooltip({ ...hunter, activity: 'PVE' }, 'Super');
        expect(findRow(pve, 'Active regen').hint).toBe('×0.9 base');
        expect(mods(pve)).toEqual([
            { kind: 'mod', plus: true, label: 'Celestial Nighthawk', effect: 'base ×2.7 → ×0.9' },
        ]);
        // In PvP the Prismatic Golden Gun already has the 0.81 that Celestial Nighthawk sets.
        const pvp = buildTooltip(hunter, 'Super');
        expect(findRow(pvp, 'Active regen').hint).toBe('×0.81 base');
        expect(mods(pvp)).toEqual([
            {
                kind: 'mod',
                plus: true,
                label: 'Celestial Nighthawk',
                effect: 'no change in PvP',
                muted: true,
            },
        ]);
    });

    it('adds enhanced duration and its caveat only for timed Supers', () => {
        for (const loadout of [warlock, voidTitan]) {
            const model = buildTooltip(loadout, 'Super');
            const ability = selectedAbility(loadout, 'Super') as SuperAbility;
            expect(findRow(model, 'Duration').hint).toBe('base 30s');
            const duration = effectiveSuperDuration(
                stats.Super.source,
                ability,
                loadout.points.Super,
            )!;
            expect(current(model, 'Duration')).toMatchObject({
                text: formatDecimal(duration, 1) + 's',
                tone: 'gold',
            });
            expect(model.lines.at(-1)).toMatchObject({ kind: 'note', lines: 2 });
            expect(texts(model).join(' ')).toContain('is unconfirmed');
        }
        const untimed = buildTooltip(hunter, 'Super');
        expect(rows(untimed).map(({ label }) => label)).not.toContain('Duration');
        expect(untimed.lines.some(({ kind }) => kind === 'note')).toBe(false);
        // The caveat has two 288px lines of 11px text: about 50 characters each.
        for (const ability of abilities.Super) {
            expect((durationCaveat(ability) ?? '').length, ability.Name).toBeLessThanOrEqual(100);
        }
    });

    it('shows the overshield with its damage resistance, and the Grapple boss-melee cap', () => {
        const model = buildTooltip(prismaticTitan, 'Class');
        const points = prismaticTitan.points.Class;
        expect(findRow(model, 'Overshield')).toMatchObject({ tag: 'PvE', hint: '25% DR' });
        expect(current(model, 'Overshield')).toEqual({
            text: '+' + fieldValue('Class', 'PVEOvershieldHP', points) + ' HP',
            tone: 'gold',
        });
        const pvp = buildTooltip({ ...prismaticTitan, activity: 'PVP' }, 'Class');
        expect(findRow(pvp, 'Overshield')).toMatchObject({ tag: 'PvP', hint: '50% DR' });

        const grapple = buildTooltip(hunter, 'Grenade');
        expect(findRow(grapple, 'Grapple melee vs bosses')).toMatchObject({
            tag: 'PvE',
            muted: true,
            layout: 'wide',
            cells: [{ text: 'up to +32.5%', tone: 'off' }],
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
                effect: '+6.25% fwd/back',
                value: '+20',
            },
        ]);
        expect(findRow(model, 'Mobility')).toMatchObject({ hint: '140 before the cap' });
        expect(wideText(model, 'Mobility')).toBe('100 / 100');
        // Hunter's 8.6 m/s sprint with a Lightweight weapon exceeds the 9 m/s forward cap.
        expect(findRow(model, 'Sprint').cells).toEqual([
            { text: '9.00', tone: 'on', capped: true },
            { text: 'n/a', tone: 'off' },
        ]);
        expect(findRow(model, 'Apex').cells.map((cell) => cell!.text)).toEqual([
            formatMovementSpeed(jump.tap),
            formatMovementSpeed(jump.holdMin) + '–' + formatMovementSpeed(jump.holdMax),
        ]);
    });

    it('rounds every speed like the editor, so 7.225 m/s reads 7.23', () => {
        // Prismatic Hunter in PvP: 6.8 m/s × 1.0625 from Lightweight Frame is exactly 7.225.
        const model = buildTooltip(hunter, 'Mobility');
        expect(findRow(model, 'Forward').cells[0]!.text).toBe('7.23');
        for (const { loadout } of presets) {
            for (const activity of activities) {
                const input = {
                    classHash: classHash(loadout.guardian),
                    activity,
                    sources: loadout.movement,
                };
                const speeds = buildTooltip({ ...loadout, activity }, 'Mobility');
                for (const direction of ['Forward', 'Backward', 'Sideways'] as const) {
                    const cells = findRow(speeds, direction).cells;
                    (['Standing', 'Crouched'] as const).forEach((posture, index) => {
                        const result = movementSpeed({ ...input, direction, posture }, movement);
                        expect(cells[index]!.text).toBe(formatMovementSpeed(result.speed));
                        expect(cells[index]!.capped ?? false).toBe(result.cappedBy !== undefined);
                    });
                }
            }
        }
    });

    it('gives every movement effect its unit and calls out sprint boosts that change nothing', () => {
        expect(mobilitySources(prismaticTitan)).toEqual([
            { label: 'Sublime Transit 4pc', mobility: 15, effects: ['sprint ≥8.5 m/s'] },
        ]);
        const transit = sourceHash('Sublime Transit (Per Audacia 4-Piece)');
        expect(
            mobilitySources({
                ...prismaticTitan,
                movement: [{ hash: transit, equippedPieces: 3 }],
            }),
        ).toEqual([]);
        const held = (name: string, boosted = false, loadout = prismaticTitan) =>
            mobilitySources({ ...loadout, movement: [{ hash: sourceHash(name), boosted }] });
        expect(held('Radiant Dance Machines', false, hunter)).toEqual([
            {
                label: 'Dance Machines',
                mobility: 30,
                effects: ['+4.5% fwd/back', '+10% sideways'],
            },
        ]);
        expect(held('MIDA Synergy (Macro-Tool)')).toEqual([
            { label: 'MIDA Synergy', mobility: 0, effects: [] },
        ]);
        expect(held('MIDA Synergy (Macro-Tool)', true)).toEqual([
            { label: 'MIDA Synergy (paired)', mobility: 20, effects: ['+11.02% fwd/back'] },
        ]);
        expect(mobilitySources(warlock)[0]).toMatchObject({
            label: 'Transversive Steps',
            effects: ['sprint ≥8.5 m/s', '+5 m/s crouch'],
        });
        // Hunters already sprint at 8.6 m/s, so an 8.5 m/s floor does nothing for them.
        expect(held('St0mp-EE5', false, hunter)).toEqual([
            {
                label: 'St0mp-EE5',
                mobility: 0,
                effects: ['sprint ≥8.5 m/s (no gain)'],
            },
        ]);
    });

    it('reserves exactly the tallest tooltip any loadout can produce for each stat', () => {
        const tallest = Object.fromEntries(statIds.map((stat) => [stat, 0])) as Record<
            StatId,
            number
        >;
        // Character budgets per line layout, for 12px labels and 11px hints and modifiers in a
        // 320px card with the ±10 columns shown. Wider fonts than Segoe UI need this headroom.
        const budget = { stat: 24, pair: 26, wide: 46, mod: 52, name: 23 };
        const over = new Set<string>();
        const check = (kind: keyof typeof budget, text: string) => {
            if (text.length > budget[kind]) over.add(kind + ': ' + text);
        };
        const measure = (loadout: Loadout, stat: StatId) => {
            const model = buildTooltip(loadout, stat);
            tallest[stat] = Math.max(tallest[stat], lineCount(model));
            for (const line of model.lines) {
                if (line.kind === 'mod') {
                    check('mod', '+ ' + line.label + line.effect + (line.value ?? ''));
                } else if (line.kind === 'row') {
                    const name = (line.indent ? '  ' : '') + line.label + (line.tag ? ' Tag' : '');
                    const value = line.layout === 'wide' ? (line.cells[0]?.text ?? '') : '';
                    check(line.layout, name + (line.hint ?? '') + value);
                    if (line.layout === 'stat') check('name', name);
                }
            }
        };
        for (const guardian of guardians) {
            for (const element of elements) {
                const base = configureLoadout(warlock, guardian, element);
                const overrides = equippableOverrides(guardian, element).map(
                    ({ override }) => override.Hash,
                );
                for (const activity of activities) {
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
                            const active = [...sources, armor, weapon]
                                .reduce<Loadout['movement']>(
                                    (list, { Hash }) => toggleMovement(list, Hash, true),
                                    [],
                                )
                                .map((source) => ({ ...source, stacks: 3, boosted: true }));
                            measure({ ...base, activity, movement: active }, 'Mobility');
                        }
                    }
                }
            }
        }
        expect(tallest).toEqual(RESERVED_LINES);
        expect([...over]).toEqual([]);
    });
});
