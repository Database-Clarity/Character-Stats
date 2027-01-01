import { describe, expect, it } from 'vitest';
import movementData from '../../../sources/movement.json';
import { aimingWalkSpeedPenalty, movementSpeed, type MovementSource } from '../../core';
import {
    calculateMovementStats,
    formatMovementDelta,
    HOLD_JUMP_RANGE_NOTE,
    movementStackCount,
    reconcileMovementSources,
    reconcileWhileHeldSources,
    setMovementSourceActive,
    formatPenalty,
    previewWeapon,
    type ActiveMovementSource,
    type ActiveMovementSources,
} from './movementPreview';

const titan = 3655393761;
const source = () => structuredClone(movementData) as unknown as MovementSource;
const selection: ActiveMovementSource = { stacks: 1, boosted: false };

function row(stats: ReturnType<typeof calculateMovementStats>, key: string) {
    return stats.find((stat) => stat.key === key)!;
}

describe('movement preview calculations', () => {
    it('calculates all ten baseline rows through the core calculators', () => {
        const data = source();
        const stats = calculateMovementStats(data, titan, 'PVE', {});
        const walk = movementSpeed(
            {
                classHash: titan,
                activity: 'PVE',
                sources: [],
                direction: 'Forward',
                posture: 'Standing',
            },
            data,
        );
        expect(stats.map((stat) => stat.key)).toEqual([
            'mobility',
            'sprint',
            'walk',
            'backward',
            'sideways',
            'crouch',
            'crouchBackward',
            'crouchSideways',
            'tapJump',
            'holdJump',
        ]);
        expect(row(stats, 'mobility')).toMatchObject({
            value: walk.mobility,
            baseline: walk.mobility,
            delta: 0,
            unit: 'mobility',
        });
        expect(row(stats, 'tapJump')).toMatchObject({
            value: 1.385,
            baseline: 1.385,
            delta: 0,
            unit: 'm',
        });
        expect(row(stats, 'holdJump')).toMatchObject({
            value: 1.899,
            valueMax: 2.066,
            baseline: 1.899,
            baselineMax: 2.066,
            delta: 0,
            deltaMax: 0,
            unit: 'm',
            note: HOLD_JUMP_RANGE_NOTE,
        });
        for (const stat of stats) expect(stat.delta).toBe(0);
    });

    it('previews standing strafe and ground jump height penalties while keeping sprint unchanged', () => {
        const data = source();
        data.Sources.push({
            Hash: 123,
            Name: 'Heavy weapon penalty',
            RefType: 'item',
            Activation: 'WhileHeld',
            Effects: [
                { Type: 'StrafeMultiplier', Posture: 'Standing', Values: [0.8333333] },
                { Type: 'JumpHeightMultiplier', Values: [0.78] },
            ],
        });
        const stats = calculateMovementStats(data, titan, 'PVE', { 123: selection });
        expect(row(stats, 'sprint')).toMatchObject({ baseline: 8, value: 8, delta: 0 });
        expect(row(stats, 'walk')).toMatchObject({ baseline: 5.6, value: 5.6, delta: 0 });
        expect(row(stats, 'sideways').value).toBeCloseTo(5.6 * 0.85 * 0.8333333, 12);
        expect(row(stats, 'tapJump').value).toBeCloseTo(1.385 * 0.78, 12);
        expect(row(stats, 'holdJump').value).toBeCloseTo(1.899 * 0.78, 12);
        expect(row(stats, 'holdJump').valueMax).toBeCloseTo(2.066 * 0.78, 12);
    });

    it('reports positive mobility, sprint, and jump height changes from a real Lightweight source', () => {
        const stats = calculateMovementStats(source(), titan, 'PVE', {
            1458010786: selection,
        });
        expect(row(stats, 'mobility')).toMatchObject({ baseline: 0, value: 20, delta: 20 });
        expect(row(stats, 'sprint')).toMatchObject({ baseline: 8, value: 8.5, delta: 0.5 });
        expect(row(stats, 'sprint').cappedBy).toBeUndefined();
        expect(row(stats, 'tapJump').delta).toBeGreaterThan(0);
        expect(row(stats, 'holdJump').delta).toBeGreaterThan(0);
        expect(row(stats, 'holdJump').deltaMax).toBeGreaterThan(0);
    });

    it('keeps core calculation errors visible without substituting fallback speeds', () => {
        const stats = calculateMovementStats(source(), 0, 'PVE', {});
        for (const stat of stats) {
            expect(stat.value).toBeUndefined();
            expect(stat.delta).toBeUndefined();
            expect(stat.error).toContain('Unknown movement class 0');
        }
    });

    it('formats signed accessible deltas and treats rounded-to-zero changes neutrally', () => {
        expect(formatMovementDelta(1.25, 'm/s')).toMatchObject({
            direction: 'increase',
            arrow: '↑',
            text: '+1.25 m/s',
        });
        expect(formatMovementDelta(-0.5, 'm/s')).toMatchObject({
            direction: 'decrease',
            arrow: '↓',
            text: '−0.50 m/s',
        });
        expect(formatMovementDelta(0, 'mobility')).toMatchObject({
            direction: 'zero',
            text: '—',
            accessibleLabel: 'Same as with no sources',
        });
        // Same precision as the value (2 dp for m/s): a tiny change reads as ≈ 0, not 6 digits.
        expect(formatMovementDelta(0.0000004, 'm/s').direction).toBe('approx');
        expect(formatMovementDelta(0.000001, 'm/s').text).toBe('≈ 0');
        expect(formatMovementDelta(0.2805, 'm/s').text).toBe('+0.28 m/s');
        expect(formatMovementDelta(3, 'mobility').text).toBe('+3 Mobility');
        expect(formatMovementDelta(0.16, 'm', 0.17)).toMatchObject({
            direction: 'increase',
            arrow: '↑',
            text: '+0.16–0.17 m',
        });
    });
});

describe('exclusive WhileHeld source selection', () => {
    it('replaces and clears WhileHeld sources while preserving Always sources', () => {
        const data = source();
        const alwaysSources = data.Sources.filter((entry) => entry.Activation === 'Always');
        const firstAlways = alwaysSources[0]!;
        const secondAlways = alwaysSources[1]!;
        const lightweight = data.Sources.find((entry) => entry.Hash === 1458010786)!;
        const mida = data.Sources.find((entry) => entry.Hash === 1331482397)!;
        expect(lightweight.Activation).toBe('WhileHeld');
        expect(mida.Activation).toBe('WhileHeld');

        let active: ActiveMovementSources = {};
        active = setMovementSourceActive(active, data.Sources, firstAlways.Hash, true);
        active = setMovementSourceActive(active, data.Sources, secondAlways.Hash, true);
        active = setMovementSourceActive(active, data.Sources, lightweight.Hash, true);
        active = setMovementSourceActive(active, data.Sources, mida.Hash, true);
        expect(active).toEqual({
            [firstAlways.Hash]: selection,
            [secondAlways.Hash]: selection,
            [mida.Hash]: selection,
        });

        active = setMovementSourceActive(active, data.Sources, mida.Hash, false);
        expect(active).toEqual({
            [firstAlways.Hash]: selection,
            [secondAlways.Hash]: selection,
        });
    });

    it('allows conditional WhileHeld gear (Peacekeepers) to combine with a held weapon', () => {
        const data = source();
        const peacekeepers = data.Sources.find((entry) => entry.Hash === 53126580)!;
        const midaSynergy = data.Sources.find((entry) => entry.Hash === 2213377102)!;
        let active: ActiveMovementSources = {};
        active = setMovementSourceActive(active, data.Sources, peacekeepers.Hash, true);
        active = setMovementSourceActive(active, data.Sources, midaSynergy.Hash, true);
        expect(active).toEqual({
            [peacekeepers.Hash]: selection,
            [midaSynergy.Hash]: selection,
        });
    });
});

describe('movement stack selection', () => {
    it('derives one stack for single-value sources and multiple choices from all effects', () => {
        const data = source();
        const single = data.Sources.find((entry) => entry.Hash === 1888623310)!;
        expect(movementStackCount(single)).toBe(1);
        const multiple = data.Sources.find((entry) => entry.Hash === 1133590731)!;
        expect(movementStackCount(multiple)).toBe(3);

        const stackable = data.Sources.find((entry) => entry.Hash === 1458010786)!;
        stackable.Effects = [
            { Type: 'Mobility', Values: [10, 20, 30], BoostedValues: [20, 40] },
            { Type: 'SprintMultiplier', Values: [1.01, 1.02] },
        ];
        stackable.BoostRequiresAll = [123];
        expect(movementStackCount(stackable)).toBe(3);
        expect(movementStackCount(stackable, true)).toBe(2);
    });

    it('applies the selected stack effect and clamps selection after boost or source edits', () => {
        const data = source();
        const stackable = data.Sources.find((entry) => entry.Hash === 1458010786)!;
        stackable.Effects = [
            { Type: 'Mobility', Values: [10, 20, 30], BoostedValues: [20, 40] },
            { Type: 'SprintMultiplier', Values: [1.01, 1.02, 1.03] },
        ];
        stackable.BoostRequiresAll = [123];

        const atFirstStack = calculateMovementStats(data, titan, 'PVE', {
            [stackable.Hash]: { stacks: 1, boosted: false },
        });
        expect(row(atFirstStack, 'mobility').value).toBe(10);
        expect(row(atFirstStack, 'sprint').value).toBeCloseTo(8.08, 12);

        const atSecondStack = calculateMovementStats(data, titan, 'PVE', {
            [stackable.Hash]: { stacks: 2, boosted: false },
        });
        expect(row(atSecondStack, 'mobility').value).toBe(20);
        expect(row(atSecondStack, 'sprint').value).toBeCloseTo(8.16, 12);

        const boosted = reconcileMovementSources(
            { [stackable.Hash]: { stacks: 3, boosted: true } },
            data.Sources,
        );
        expect(boosted[stackable.Hash]).toEqual({ stacks: 3, boosted: true });
        const boostedStats = calculateMovementStats(data, titan, 'PVE', boosted);
        expect(row(boostedStats, 'mobility').value).toBe(40);
        expect(row(boostedStats, 'sprint').value).toBeCloseTo(8.24, 12);

        stackable.Effects[0]!.BoostedValues = [20];
        stackable.Effects[1]!.Values = [1.02];
        const edited = reconcileMovementSources(boosted, data.Sources);
        expect(edited[stackable.Hash]).toEqual({ stacks: 1, boosted: true });

        delete stackable.BoostRequiresAll;
        stackable.Effects = [{ Type: 'Mobility', Values: [10, 20, 30] }];
        const noLongerBoostable = reconcileMovementSources(edited, data.Sources);
        expect(noLongerBoostable[stackable.Hash]).toEqual({
            stacks: 1,
            boosted: false,
        });
    });
});

describe('exclusive WhileHeld source reconciliation', () => {
    it('reconciles stale multiple WhileHeld entries deterministically and keeps other sources', () => {
        const data = source();
        const always = data.Sources.find((entry) => entry.Activation === 'Always')!;
        const reconciled = reconcileWhileHeldSources(
            { 1458010786: selection, 1331482397: selection, [always.Hash]: selection },
            data.Sources,
        );
        expect(reconciled).toEqual({ 1458010786: selection, [always.Hash]: selection });
    });
});

describe('hold-jump range with mixed endpoint deltas', () => {
    it.each([
        [-0.02, 0.03, '−0.02 to +0.03 m'],
        [0.03, -0.02, '+0.03 to −0.02 m'],
    ] as const)('reports each endpoint independently', (first, last, text) => {
        expect(formatMovementDelta(first, 'm', last)).toEqual({
            direction: 'mixed',
            arrow: '↕',
            text,
            accessibleLabel: 'Mixed change compared with no sources: ' + text,
        });
    });
});

describe('weapon in hand', () => {
    const weapon = (name: string, handling?: number) =>
        previewWeapon(
            source().Weapons.find(({ Name }) => Name === name)!,
            handling,
        );
    const walk = (held?: ReturnType<typeof weapon>) =>
        calculateMovementStats(source(), titan, 'PVE', {}, held).find(({ key }) => key === 'walk')!;

    it('gives a speed range without Handling and one speed with it', () => {
        const range = walk(weapon('Machine Guns'));
        expect(range.value).toBeCloseTo(4.48, 12);
        expect(range.valueMax).toBeCloseTo(5.04, 12);
        expect(range.delta).toBeCloseTo(-1.12, 12);
        expect(range.deltaMax).toBeCloseTo(-0.56, 12);
        const known = walk(weapon('Machine Guns', 50));
        expect(known.value).toBeCloseTo(4.76, 12);
        expect(known.valueMax).toBeUndefined();
        expect(walk(weapon('Hand Cannons')).value).toBe(walk().value);
    });
    it('finds the aiming penalty of every entry, including the shared Bow frame', () => {
        const penalty = (name: string, handling?: number) =>
            formatPenalty(aimingWalkSpeedPenalty(source(), weapon(name, handling))!);
        expect(penalty('High-Impact Frame (Combat Bows)')).toBe('12.5–17.5%');
        expect(penalty('Hand Cannons', 30)).toBe('26%');
        expect(penalty('Auto Rifles')).toBe('25%');
        for (const { Name } of source().Weapons) expect(penalty(Name)).toMatch(/%$/);
    });
});
