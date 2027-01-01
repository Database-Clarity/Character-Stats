import { describe, expect, it } from 'vitest';
import movementData from '../sources/movement.json';
import english from '../locale/en.json';
import {
    movementJumpHeight as calculateMovementJumpHeight,
    movementSourceAppliesToHeldWeapon,
    movementSourceHasEffect,
    movementSpeed as calculateMovementSpeed,
    validateSources,
    aimingWalkSpeedPenalty,
    type HeldWeapon,
    type LocaleData,
    type MovementJumpHeightInput,
    type MovementSource,
    type MovementSourceEntry,
    type MovementSpeedInput,
} from '../src/core';
import { fixture } from './fixtures';

// Most cases use the repository's movement rules.
const movementSpeed = (
    input: MovementSpeedInput,
    source = movementData as unknown as MovementSource,
) => calculateMovementSpeed(input, source);

const movementJumpHeight = (
    input: MovementJumpHeightInput,
    source = movementData as unknown as MovementSource,
) => calculateMovementJumpHeight(input, source);

const titan = 3655393761,
    hunter = 671679327,
    warlock = 2271682572;
const data = () => structuredClone(movementData) as unknown as MovementSource;
/** A weapon-held penalty shaped like the Heavy Fusion Rifle intrinsics plus an approximate jump multiplier. */
const heavyPenalty = (jump: number): MovementSourceEntry => ({
    Hash: 123,
    Name: 'Heavy weapon penalty',
    RefType: 'item',
    Activation: 'WhileHeld',
    Effects: [
        { Type: 'StrafeMultiplier', Posture: 'Standing', Values: [0.8333333] },
        { Type: 'JumpHeightMultiplier', Values: [jump] },
    ],
});
const withSource = (entry: MovementSourceEntry) => {
    const source = data();
    source.Sources.push(entry);
    return source;
};
const input = (changes: Partial<MovementSpeedInput> = {}): MovementSpeedInput => ({
    classHash: titan,
    activity: 'PVE',
    sources: [],
    direction: 'Forward',
    posture: 'Standing',
    ...changes,
});

describe('movement calculator', () => {
    it('activates every verified Lightweight and MIDA alias with the same effects', () => {
        for (const hash of [1458010786, 2213377102]) {
            const entry = data().Sources.find((source) => source.Hash === hash)!;
            expect(entry.AlsoMatches?.length).toBeGreaterThan(0);
            const expected = movementSpeed(input({ sources: [{ hash }] }));
            for (const alias of entry.AlsoMatches!)
                expect(movementSpeed(input({ sources: [{ hash: alias }] }))).toEqual(expected);
        }
        const lightweight = data().Sources.find((source) => source.Hash === 1458010786)!;
        expect(lightweight.AlsoMatches).toHaveLength(36);
        expect(lightweight.AlsoMatches).toContain(3758615625);
        expect(lightweight.AlsoMatches).toContain(540070330);
        expect(lightweight.AlsoMatches).toContain(745725302);
        expect(lightweight.AlsoMatches).toContain(1278053348);
        expect(lightweight.AlsoMatches).toContain(4024789138);
        expect(lightweight.AlsoMatches).toContain(2167115920);
        expect(lightweight.AlsoMatches).toContain(4108848057);
        expect(lightweight.AlsoMatches).toContain(425960662);
        expect(lightweight.AlsoMatches).not.toContain(2753228730);
        expect(lightweight.AlsoMatches).toContain(3377988521);
        expect(lightweight.AlsoMatches).not.toContain(2928496916);
        const midaSynergy = data().Sources.find((source) => source.Hash === 2213377102)!;
        expect(midaSynergy.AlsoMatches).toContain(2470575005);
        expect(midaSynergy.AlsoMatches).not.toContain(2179934441);
    });
    it('floors signed movement lanes at zero', () => {
        const source = data();
        source.Sources.push({
            Hash: 1,
            Name: 'Lane penalty',
            RefType: 'item',
            Activation: 'WhileHeld',
            Effects: [
                { Type: 'StrafeAdditive', Values: [-10] },
                { Type: 'CrouchAdditive', Values: [-10] },
            ],
        });
        const sources = [{ hash: 1 }];
        expect(movementSpeed(input({ direction: 'Sideways', sources }), source).speed).toBe(0);
        expect(movementSpeed(input({ posture: 'Crouched', sources }), source).speed).toBe(0);
    });
    it('applies MIDA Multi-Tool and boosted MIDA Synergy', () => {
        const multiTool = movementSpeed(input({ sources: [{ hash: 1331482397 }] }));
        expect(multiTool.mobility).toBe(20);
        expect(multiTool.speed).toBeCloseTo(6 * 1.1102, 12);

        const boostedSmg = movementSpeed(input({ sources: [{ hash: 2213377102, boosted: true }] }));
        expect(boostedSmg.mobility).toBe(20);
        expect(boostedSmg.speed).toBeCloseTo(6 * 1.1102, 12);
    });
    it('applies the boosted Macro-Tool mobility and forward bonus only when MIDA Multi-Tool is equipped', () => {
        const source = data();
        expect(source.Sources.find((entry) => entry.Hash === 1888623310)).toMatchObject({
            Activation: 'WhileHeld',
            Effects: [
                { Type: 'Mobility', Values: [0], BoostedValues: [20] },
                { Type: 'LongitudinalMultiplier', Values: [1], BoostedValues: [1.1102] },
            ],
            BoostRequiresAll: [1331482397],
        });
        const sources = [{ hash: 1888623310 }];
        expect(movementSpeed(input({ sources })).speed).toBe(5.6);
        expect(movementSpeed(input({ sources, sprint: true })).speed).toBe(8);
        const boostedWalk = movementSpeed(
            input({ sources: [{ hash: 1888623310, boosted: true }] }),
        );
        expect(boostedWalk.mobility).toBe(20);
        expect(boostedWalk.speed).toBeCloseTo(6 * 1.1102, 12);
        expect(
            movementSpeed(input({ sources: [{ hash: 1888623310, boosted: true }], sprint: true }))
                .speed,
        ).toBeCloseTo(8 * 1.1102, 12);
        expect(movementSpeed(input({ sources, direction: 'Sideways' })).speed).toBeCloseTo(
            5.6 * 0.85,
            12,
        );
        expect(
            movementSpeed(
                input({ sources: [{ hash: 1888623310, boosted: true }], posture: 'Crouched' }),
            ).speed,
        ).toBeCloseTo(6 * 1.1102 * 0.55, 12);
    });
    it('rejects duplicate aliases of the same source', () => {
        expect(() =>
            movementSpeed(
                input({
                    sources: [{ hash: 1458010786 }, { hash: 3758615625 }],
                }),
            ),
        ).toThrow('Duplicate active movement source');
    });
    it('uses current source data by default and class-specific PvE/PvP Mobility and sprint speeds', () => {
        expect(movementSpeed(input())).toEqual({ mobility: 0, speed: 5.6 });
        expect(movementSpeed(input({ classHash: warlock }))).toEqual({ mobility: 0, speed: 5.6 });
        expect(movementSpeed(input({ classHash: hunter }))).toEqual({ mobility: 70, speed: 7 });
        expect(movementSpeed(input({ classHash: hunter, activity: 'PVP' }))).toEqual({
            mobility: 40,
            speed: 6.4,
        });
        expect(movementSpeed(input({ activity: 'PVP' }))).toEqual({ mobility: 0, speed: 5.6 });
        expect(movementSpeed(input({ classHash: hunter, sprint: true }))).toEqual({
            mobility: 70,
            speed: 8.6,
        });
    });
    it('reproduces 20-Mobility strafe and 70-Mobility Lightweight speeds without rounding', () => {
        const source = data();
        source.Classes[0]!.BaseMobility.pve = 20;
        expect(
            movementSpeed(input({ classHash: hunter, direction: 'Sideways' }), source).speed,
        ).toBeCloseTo(5.1, 12);
        source.Classes[0]!.BaseMobility.pve = 50;
        const options = input({
            classHash: hunter,
            sources: [{ hash: 1458010786 }],
        });
        expect(movementSpeed(options, source)).toMatchObject({ mobility: 70 });
        expect(movementSpeed(options, source).speed).toBeCloseTo(7 * 1.0625, 12);
    });
    it.each([
        [1, 30],
        [2, 50],
        [3, 60],
        [9, 60],
    ])('selects cumulative Athletics values at %i stacks', (stacks, mobility) => {
        expect(movementSpeed(input({ sources: [{ hash: 1133590731, stacks }] })).mobility).toBe(
            mobility,
        );
    });
    it('clamps Mobility to both ends of the 0–100 range', () => {
        const source = data();
        expect(
            movementSpeed(
                input({ classHash: hunter, sources: [{ hash: 1133590731, stacks: 3 }] }),
                source,
            ),
        ).toEqual({ mobility: 100, speed: 7.6 });
        source.Classes[0]!.BaseMobility.pve = -50;
        expect(movementSpeed(input({ classHash: hunter }), source)).toEqual({
            mobility: 0,
            speed: 5.6,
        });
    });
    it('keeps sprint independent of Mobility, applies non-stacking SprintBoost, and multiplies sprint bonuses', () => {
        expect(movementSpeed(input({ sprint: true })).speed).toBe(8);
        expect(
            movementSpeed(input({ sprint: true, sources: [{ hash: 1133590731, stacks: 3 }] }))
                .speed,
        ).toBe(8);
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 1458010786 }] }))).toEqual({
            mobility: 20,
            speed: 8.5,
        });
        // Non-stacking 8.5 m/s SprintBoost raises Titan/Warlock base sprint to 8.5, does not stack with itself,
        // is redundant on Hunter (base 8.6), and stacks with ForwardMultiplier up to ForwardSpeedCap.
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 1437375562 }] }))).toEqual({
            mobility: 0,
            speed: 8.5,
        });
        expect(
            movementSpeed(
                input({
                    sprint: true,
                    sources: [{ hash: 1437375562 }, { hash: 3337759189 }],
                }),
            ),
        ).toEqual({ mobility: 0, speed: 8.5 });
        expect(
            movementSpeed(
                input({ classHash: hunter, sprint: true, sources: [{ hash: 2405271937 }] }),
            ),
        ).toEqual({ mobility: 70, speed: 8.6 });
        expect(
            movementSpeed(
                input({
                    sprint: true,
                    sources: [{ hash: 1437375562 }, { hash: 1458010786 }],
                }),
            ),
        ).toEqual({ mobility: 20, speed: 9, cappedBy: 'ForwardSpeedCap' });
        const source = data();
        source.Sources.push({
            Hash: 123,
            Name: 'Sprint bonus',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'SprintMultiplier', Values: [1.0625] }],
        });
        expect(
            movementSpeed(
                input({ sprint: true, sources: [{ hash: 1458010786 }, { hash: 123 }] }),
                source,
            ),
        ).toEqual({ mobility: 20, speed: 9, cappedBy: 'ForwardSpeedCap' });
        expect(
            movementSpeed(
                input({ classHash: hunter, sprint: true, sources: [{ hash: 1458010786 }] }),
            ),
        ).toEqual({ mobility: 90, speed: 9, cappedBy: 'ForwardSpeedCap' });
    });
    it('applies CrouchAdditive, CrouchMultiplier, Peacekeepers, and StrafeAdditive', () => {
        // Peacekeepers: +30 Mobility (30 -> 6.2 m/s), SprintBoost 8.5
        const pk = movementSpeed(input({ sources: [{ hash: 53126580 }] }));
        expect(pk.mobility).toBe(30);
        expect(pk.speed).toBeCloseTo(6.2, 12);
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 53126580 }] })).speed).toBe(
            8.5,
        );
        // Transversive Steps (+5 crouch additive) & Echo of Dilation (x2 crouch, Always) hit CrouchSpeedCap
        for (const hash of [3337759189, 2272984656]) {
            expect(movementSpeed(input({ posture: 'Crouched', sources: [{ hash }] }))).toEqual({
                mobility: 0,
                speed: 4,
                cappedBy: 'CrouchSpeedCap',
            });
        }
        expect(data().Sources.find((entry) => entry.Hash === 2272984656)?.Activation).toBe(
            'Always',
        );
        // Synthetic StrafeAdditive applies before StrafeSpeedCap
        const source = data();
        source.Sources.push({
            Hash: 999,
            Name: 'Strafe add',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'StrafeAdditive', Values: [2] }],
        });
        expect(
            movementSpeed(input({ direction: 'Sideways', sources: [{ hash: 999 }] }), source),
        ).toEqual({
            mobility: 0,
            speed: 6,
            cappedBy: 'StrafeSpeedCap',
        });
    });
    it('stacks forward, sprint and grounded multipliers before capping sprint, independent of source order', () => {
        const source = data();
        source.Sources.push({
            Hash: 123,
            Name: 'Grounded movement',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'GroundedMultiplier', Values: [0.85] }],
        });
        const sources = [{ hash: 1888623310 }, { hash: 1458010786 }, { hash: 123 }];
        for (const order of [sources, [...sources].reverse()]) {
            const result = movementSpeed(input({ sprint: true, sources: order }), source);
            expect(result.mobility).toBe(20);
            expect(result.speed).toBeCloseTo(8 * 1.0625 * 0.85, 12);
            expect(result.cappedBy).toBeUndefined();
        }
        expect(
            movementSpeed(
                input({ sprint: true, sources: [{ hash: 1888623310 }, { hash: 1458010786 }] }),
            ),
        ).toEqual({ mobility: 20, speed: 8.5 });
    });
    it('calculates tap and full-hold FPS-range ground jump heights and JumpHeightMultiplier penalties', () => {
        // Titan / Warlock base (0 Mobility)
        expect(movementJumpHeight({ classHash: titan, activity: 'PVE', sources: [] })).toEqual({
            mobility: 0,
            tap: 1.385,
            holdMin: 1.899,
            holdMax: 2.066,
        });
        // Hunter PvP (40 Mobility) and PvE (70 Mobility)
        expect(movementJumpHeight({ classHash: hunter, activity: 'PVP', sources: [] })).toEqual({
            mobility: 40,
            tap: 1.705,
            holdMin: 2.286,
            holdMax: 2.47,
        });
        expect(movementJumpHeight({ classHash: hunter, activity: 'PVE', sources: [] })).toEqual({
            mobility: 70,
            tap: 2.002,
            holdMin: 2.64,
            holdMax: 2.838,
        });
        // Max Mobility (100)
        expect(
            movementJumpHeight({
                classHash: hunter,
                activity: 'PVE',
                sources: [{ hash: 1133590731, stacks: 1 }],
            }),
        ).toEqual({
            mobility: 100,
            tap: 2.323,
            holdMin: 3.018,
            holdMax: 3.23,
        });
        // Lightweight (+20 Mobility) increases Titan ground jump height
        const lightweightJump = movementJumpHeight({
            classHash: titan,
            activity: 'PVE',
            sources: [{ hash: 1458010786 }],
        });
        expect(lightweightJump.mobility).toBe(20);
        expect(lightweightJump.tap).toBeGreaterThan(1.385);
        expect(lightweightJump.holdMin).toBeGreaterThan(1.899);
        expect(lightweightJump.holdMax).toBeGreaterThan(2.066);
        // A JumpHeightMultiplier scales every ground jump apex height
        for (const jump of [0.78, 0.79]) {
            const penalized = movementJumpHeight(
                { classHash: titan, activity: 'PVE', sources: [{ hash: 123 }] },
                withSource(heavyPenalty(jump)),
            );
            expect(penalized.tap).toBeCloseTo(1.385 * jump, 12);
            expect(penalized.holdMin).toBeCloseTo(1.899 * jump, 12);
            expect(penalized.holdMax).toBeCloseTo(2.066 * jump, 12);
        }
        // JumpHeightMultiplier does not change walk or sprint speed
        const penalty = withSource(heavyPenalty(0.78));
        expect(movementSpeed(input({ sources: [{ hash: 123 }] }), penalty).speed).toBe(5.6);
        expect(
            movementSpeed(input({ sprint: true, sources: [{ hash: 123 }] }), penalty).speed,
        ).toBe(8);
    });
    it('keeps GroundedMultiplier applicable to sprint', () => {
        const source = data();
        source.Sources.push({
            Hash: 123,
            Name: 'Grounded movement',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'GroundedMultiplier', Values: [0.85] }],
        });
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 123 }] }), source).speed).toBe(
            8 * 0.85,
        );
    });
    it.each([
        ['Forward', 'Standing', 9, 'ForwardSpeedCap'],
        ['Sideways', 'Standing', 6, 'StrafeSpeedCap'],
        ['Forward', 'Crouched', 4, 'CrouchSpeedCap'],
        ['Sideways', 'Crouched', 4, 'CrouchSpeedCap'],
    ] as const)('caps %s / %s after all multipliers', (direction, posture, speed, cappedBy) => {
        const source = data();
        source.Sources.push({
            Hash: 123,
            Name: 'Fast',
            RefType: 'item',
            Activation: 'Always',
            Effects: [{ Type: 'GroundedMultiplier', Values: [100] }],
        });
        expect(
            movementSpeed(input({ direction, posture, sources: [{ hash: 123 }] }), source),
        ).toEqual({ mobility: 0, speed, cappedBy });
    });
    it.each([
        ['Forward', 'Standing', 6 * 1.0625],
        ['Forward', 'Crouched', 6 * 1.0625 * 0.55],
        ['Sideways', 'Standing', 6 * 0.85],
        ['Sideways', 'Crouched', 6 * 0.85 * 0.55],
    ] as const)(
        'applies Lightweight forward bonus only to %s / %s as appropriate',
        (direction, posture, speed) => {
            expect(
                movementSpeed(input({ direction, posture, sources: [{ hash: 1458010786 }] })).speed,
            ).toBeCloseTo(speed, 12);
        },
    );
    it('uses the lowest of forward, strafe, and crouch caps when both direction and posture apply', () => {
        const source = data();
        source.Rules.StrafeSpeedCap = 2;
        expect(
            movementSpeed(input({ direction: 'Sideways', posture: 'Crouched' }), source),
        ).toEqual({
            mobility: 0,
            speed: 2,
            cappedBy: 'StrafeSpeedCap',
        });
        source.Rules.ForwardSpeedCap = 1;
        expect(
            movementSpeed(input({ direction: 'Sideways', posture: 'Crouched' }), source),
        ).toEqual({
            mobility: 0,
            speed: 1,
            cappedBy: 'ForwardSpeedCap',
        });
    });
    it('replaces boosted values only when the caller asserts all required equipment is present', () => {
        const source = data();
        const athletics = source.Sources.find((entry) => entry.Hash === 1133590731)!;
        athletics.BoostRequiresAll = [1331482397];
        athletics.Effects[0]!.BoostedValues = [40, 60, 70];
        expect(
            movementSpeed(
                input({ sources: [{ hash: 1133590731, stacks: 2, boosted: true }] }),
                source,
            ).mobility,
        ).toBe(60);
        expect(
            movementSpeed(input({ sources: [{ hash: 1133590731, stacks: 2 }] }), source).mobility,
        ).toBe(50);
    });
    it('rejects unknown classes/sources, duplicate sources, invalid stacks and invalid sprint states', () => {
        for (const options of [
            input({ classHash: 0 }),
            input({ sources: [{ hash: 0 }] }),
            input({ sources: [{ hash: 1133590731 }, { hash: 1133590731 }] }),
            ...[0, -1, 1.5, NaN, Infinity].map((stacks) =>
                input({ sources: [{ hash: 1133590731, stacks }] }),
            ),
            input({ sprint: true, direction: 'Sideways' }),
            input({ sprint: true, posture: 'Crouched' }),
        ])
            expect(() => movementSpeed(options)).toThrow();
    });
});

describe('movement source validation', () => {
    it('rejects repeated aliases without rewriting the source data', () => {
        const source = fixture();
        source.movement = data();
        const entry = source.movement.Sources.find((item) => item.Hash === 1458010786)!;
        const sourceIndex = source.movement.Sources.indexOf(entry);
        const aliases = [...entry.AlsoMatches!];
        entry.AlsoMatches = [aliases[0]!, aliases[0]!];

        const errors = validateSources(source).filter((issue) => issue.severity === 'error');
        expect(errors).toContainEqual(
            expect.objectContaining({
                path: `movement.Sources[${sourceIndex}].AlsoMatches[1]`,
                message: 'Duplicate value: ' + aliases[0],
                severity: 'error',
            }),
        );
        expect(entry.AlsoMatches).toEqual([aliases[0], aliases[0]]);
    });
    it('rejects aliases overlapping another source identity and accepts distinct aliases', () => {
        const source = fixture();
        source.movement = data();
        const first = source.movement.Sources[0]!;
        const second = source.movement.Sources[1]!;
        const firstAliases = first.AlsoMatches === undefined ? undefined : [...first.AlsoMatches];
        const secondAliases =
            second.AlsoMatches === undefined ? undefined : [...second.AlsoMatches];

        first.AlsoMatches = [first.Hash];
        expect(
            validateSources(source).some(
                (issue) =>
                    issue.path === 'movement.Sources[0].AlsoMatches[0]' &&
                    issue.message.includes('Duplicate hash or alias'),
            ),
        ).toBe(true);

        if (firstAliases === undefined) delete first.AlsoMatches;
        else first.AlsoMatches = firstAliases;
        second.AlsoMatches = [...(secondAliases ?? []), first.Hash];
        expect(
            validateSources(source).some(
                (issue) =>
                    issue.path ===
                        `movement.Sources[1].AlsoMatches[${secondAliases?.length ?? 0}]` &&
                    issue.message.includes('Duplicate hash or alias'),
            ),
        ).toBe(true);

        if (secondAliases === undefined) delete second.AlsoMatches;
        else second.AlsoMatches = secondAliases;
        expect(
            validateSources(source).filter(
                (issue) => issue.severity === 'error' && issue.path.startsWith('movement.Sources'),
            ),
        ).toEqual([]);
    });
    it('rejects ambiguous, repeated, invalid and empty aliases', () => {
        for (const aliases of [[1133590731], [123, 123], [0], [-1], [4294967296], [1.5], []]) {
            const source = fixture();
            source.movement = data();
            source.movement.Sources[0]!.AlsoMatches = aliases;
            expect(validateSources(source).some((issue) => issue.severity === 'error')).toBe(true);
        }
    });
    it('allows Mobility above the cap, negative Mobility effects and unbounded positive multipliers', () => {
        const source = fixture();
        source.movement.Classes[0]!.BaseMobility.pve = 200;
        source.movement.Sources = [
            {
                Hash: 123,
                Name: 'Penalty',
                RefType: 'item',
                Activation: 'Always',
                Effects: [
                    { Type: 'Mobility', Values: [-20] },
                    { Type: 'ForwardMultiplier', Values: [10] },
                ],
            },
        ];
        expect(validateSources(source)).toEqual([]);
        source.movement.Sources[0]!.Effects[1]!.Values = [0];
        expect(validateSources(source).some((issue) => issue.message.includes('positive'))).toBe(
            true,
        );
    });
    it('restricts repository movement sources to passive Always and WhileHeld entries only', () => {
        for (const entry of data().Sources) {
            expect(['Always', 'WhileHeld']).toContain(entry.Activation);
            expect(['item', 'equipableItemSet']).toContain(entry.RefType);
        }
        expect(data().Sources.find((entry) => entry.Hash === 1709794165)?.Activation).toBe(
            'WhileHeld',
        );
        expect(data().Sources.find((entry) => entry.Hash === 2272984656)?.Activation).toBe(
            'Always',
        );
    });
    it('accepts repository sources and locale without issues', () => {
        const source = fixture();
        source.movement = data();
        expect(
            validateSources(source, english).filter(
                (issue) =>
                    issue.path.startsWith('movement') || issue.path.startsWith('locale.Movement'),
            ),
        ).toEqual([]);
    });
    it('warns for a 0 reference without blocking export', () => {
        const source = fixture();
        source.movement.Sources = [
            {
                Hash: 0,
                Name: 'Unverified',
                RefType: 'item',
                Activation: 'Always',
                Effects: [{ Type: 'Mobility', Values: [0] }],
            },
        ];
        const warnings = validateSources(source, english);
        expect(warnings).toHaveLength(1);
        expect(warnings.every((issue) => issue.severity === 'warning')).toBe(true);
        expect(warnings.map((issue) => issue.path)).toEqual(['movement.Sources[0].Hash']);
    });
    it('rejects nested invalid effect types, stack lengths, duplicate types, and unknown keys', () => {
        const source = fixture();
        source.movement = data();
        const athletics = source.movement.Sources.find((entry) => entry.Hash === 1133590731)!;
        const effect = athletics.Effects[0]!;
        effect.BoostedValues = [10];
        athletics.Effects.push({ ...effect });
        const errors = validateSources(source).filter((issue) => issue.severity === 'error');
        expect(
            errors.some(
                (issue) => issue.path.includes('BoostedValues') && issue.message.includes('length'),
            ),
        ).toBe(true);
        expect(errors.some((issue) => issue.message.includes('Duplicate Type'))).toBe(true);
        expect(errors.some((issue) => issue.path.endsWith('BoostRequiresAll'))).toBe(true);
    });
    it('requires integer Mobility points and positive multipliers', () => {
        const source = fixture();
        source.movement = data();
        const athletics = source.movement.Sources.find((entry) => entry.Hash === 1133590731)!;
        const lightweight = source.movement.Sources.find((entry) => entry.Hash === 1458010786)!;
        athletics.Effects[0]!.Values = [0.5];
        lightweight.Effects[1]!.Values = [0];
        expect(validateSources(source).filter((issue) => issue.severity === 'error')).toHaveLength(
            2,
        );
    });
    it('gives Lightweight distinct backward and sideways speeds in both postures', () => {
        const sources = [{ hash: 1458010786 }];
        expect(movementSpeed(input({ direction: 'Sideways', sources })).speed).toBeCloseTo(5.1, 12);
        expect(movementSpeed(input({ direction: 'Backward', sources })).speed).toBeCloseTo(
            5.41875,
            12,
        );
        expect(
            movementSpeed(input({ direction: 'Sideways', posture: 'Crouched', sources })).speed,
        ).toBeCloseTo(2.805, 12);
        expect(
            movementSpeed(input({ direction: 'Backward', posture: 'Crouched', sources })).speed,
        ).toBeCloseTo(2.9803125, 12);
    });
    it('limits a standing strafe penalty to standing backward and sideways movement', () => {
        const penalty = withSource(heavyPenalty(0.78));
        const sources = [{ hash: 123 }];
        for (const direction of ['Backward', 'Sideways'] as const) {
            expect(movementSpeed(input({ direction, sources }), penalty).speed).toBeCloseTo(
                3.966666508,
                12,
            );
            expect(
                movementSpeed(input({ direction, posture: 'Crouched', sources }), penalty).speed,
            ).toBeCloseTo(2.618, 12);
        }
        expect(movementSpeed(input({ sources }), penalty).speed).toBe(5.6);
    });
    it.each([
        { name: 'Sleeper Simulant', hash: 4036115577, intrinsic: 3884127242, takeOff: 1 / 1.15 },
        { name: 'One Thousand Voices', hash: 2069224589, intrinsic: 1657056865, takeOff: 0.875 },
    ])('slows $name sideways and lowers its jumps', ({ hash, intrinsic, takeOff }) => {
        // The published jump formulas, as functions of take-off speed.
        const tap = (v: number) => (v + 0.33528) ** 2 / 25.428;
        const holdMin = (v: number) => 0.03956929 * v ** 2 + 0.12695706 * v - 0.05281965;
        const holdMax = (v: number) => 0.0393267264 * v ** 2 + 0.1559248858 * v - 0.0408893388;
        for (const active of [hash, intrinsic]) {
            const sources = [{ hash: active }];
            const weapon = { hashes: [active], itemCategoryHashes: [1, 9] };
            expect(movementSpeed(input({ sources, weapon })).speed).toBe(5.6);
            for (const direction of ['Backward', 'Sideways'] as const) {
                expect(movementSpeed(input({ direction, sources, weapon })).speed).toBeCloseTo(
                    3.96667,
                    5,
                );
                expect(
                    movementSpeed(input({ direction, posture: 'Crouched', sources, weapon })).speed,
                ).toBeCloseTo(2.618, 12);
            }
            for (const [mobility, speed] of [
                [0, 5.6],
                [10, 5.7],
                [50, 5.7 + (1.65 / 90) * 40],
                [100, 7.35],
            ] as const) {
                const source = data();
                source.Classes[1]!.BaseMobility = { pve: mobility };
                const jump = movementJumpHeight(
                    { classHash: source.Classes[1]!.ClassHash, activity: 'PVE', sources, weapon },
                    source,
                );
                // The heights are published to the millimeter.
                expect(Math.abs(jump.tap - tap(speed * takeOff))).toBeLessThan(0.001);
                expect(Math.abs(jump.holdMin - holdMin(speed * takeOff))).toBeLessThan(0.001);
                expect(Math.abs(jump.holdMax - holdMax(speed * takeOff))).toBeLessThan(0.001);
            }
        }
    });
    it('slows walking with Machine Guns and Rocket Launchers by Handling', () => {
        for (const category of [12, 13]) {
            const held = (handling?: number) => ({
                itemCategoryHashes: [1, category],
                ...(handling === undefined ? {} : { handling }),
            });
            for (const [handling, multiplier] of [
                [0, 0.8],
                [50, 0.85],
                [63, 0.863],
                [100, 0.9],
                [130, 0.9],
            ] as const)
                for (const direction of ['Forward', 'Backward', 'Sideways'] as const)
                    for (const posture of ['Standing', 'Crouched'] as const) {
                        const unarmed = movementSpeed(input({ direction, posture })).speed;
                        const result = movementSpeed(
                            input({ direction, posture, weapon: held(handling) }),
                        );
                        expect(result.speed).toBeCloseTo(unarmed * multiplier, 12);
                        expect(result.speedMax).toBeUndefined();
                    }
            const range = movementSpeed(input({ weapon: held() }));
            expect(range.speed).toBeCloseTo(4.48, 12);
            expect(range.speedMax).toBeCloseTo(5.04, 12);
            expect(movementSpeed(input({ sprint: true, weapon: held(0) })).speed).toBe(8);
            expect(() => movementSpeed(input({ weapon: held(NaN) }))).toThrow('Handling');
        }
        // Nothing else slows you down without aiming.
        expect(movementSpeed(input({ weapon: { itemCategoryHashes: [1, 6] } }))).toEqual(
            movementSpeed(input()),
        );
    });
    it('caps both ends of a speed range', () => {
        const source = data();
        source.Rules.ForwardSpeedCap = 4.8;
        const weapon = { itemCategoryHashes: [12] };
        expect(movementSpeed(input({ weapon }), source).speedMax).toBe(4.8);
        source.Rules.ForwardSpeedCap = 4;
        expect(movementSpeed(input({ weapon }), source)).toEqual({
            mobility: 0,
            speed: 4,
            cappedBy: 'ForwardSpeedCap',
        });
    });
    it('gives the aiming penalty by weapon, frame and Handling', () => {
        const penalty = (weapon: HeldWeapon) => {
            const value = aimingWalkSpeedPenalty(data(), weapon);
            return value && [value.min, value.max];
        };
        const BOW = 3317538576;
        expect(penalty({ itemCategoryHashes: [1, 6] })).toEqual([0.225, 0.275]);
        expect(penalty({ itemCategoryHashes: [1, 6], handling: 50 })![0]).toBeCloseTo(0.25, 12);
        expect(penalty({ itemCategoryHashes: [1, 5] })).toEqual([0.25, 0.25]);
        expect(penalty({ itemCategoryHashes: [1, 12], handling: 0 })).toEqual([0.275, 0.275]);
        // Linear Fusion Rifles are Fusion Rifles too.
        expect(penalty({ itemCategoryHashes: [1, 9, 1504945536] })).toEqual([0.22, 0.28]);
        // An item entry replaces its category's entry.
        expect(penalty({ itemCategoryHashes: [1, 9], hashes: [4289226715] })).toEqual([0.25, 0.25]);
        // The High-Impact Frame plug is shared, and only Bows differ with it.
        expect(penalty({ itemCategoryHashes: [1, BOW], hashes: [1019291327] })).toEqual([
            0.125, 0.175,
        ]);
        expect(penalty({ itemCategoryHashes: [1, 5], hashes: [1019291327] })).toEqual([0.25, 0.25]);
        // Glaives and Swords have no value.
        expect(penalty({ itemCategoryHashes: [1, 3871742104] })).toBeUndefined();
        expect(penalty({ itemCategoryHashes: [1, 54] })).toBeUndefined();
    });
    it('checks the number of values and that a penalty is below 1', () => {
        const source = data();
        const issues = () =>
            validateSources({ stats: [], movement: source }, english).filter(({ path }) =>
                path.includes('Weapons'),
            );
        expect(issues()).toEqual([]);
        const effect = source.Weapons.find(({ Hash }) => Hash === 12)!.Effects[0]!;
        effect.Values = [0.2];
        expect(issues()).toMatchObject([{ message: expect.stringContaining('two values') }]);
        delete effect.DependsOn;
        expect(issues()).toEqual([]);
        effect.Values = [1];
        expect(issues()).toMatchObject([{ message: expect.stringContaining('below 1') }]);
    });
    it.each([
        { hash: 1331482397, boosted: false, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 2213377102, boosted: false, base: 6, longitudinal: 1.0625, sideways: 1 },
        { hash: 2213377102, boosted: true, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 1888623310, boosted: true, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 1709794165, boosted: false, base: 6.2, longitudinal: 1.045, sideways: 1.1 },
    ])(
        'applies longitudinal and sideways modifiers separately in both postures for $hash',
        ({ hash, boosted, base, longitudinal, sideways }) => {
            for (const posture of ['Standing', 'Crouched'] as const) {
                const sources = [{ hash, boosted }];
                const crouch = posture === 'Crouched' ? 0.55 : 1;
                expect(
                    movementSpeed(input({ direction: 'Forward', posture, sources })).speed,
                ).toBeCloseTo(base * crouch * longitudinal, 12);
                expect(
                    movementSpeed(input({ direction: 'Backward', posture, sources })).speed,
                ).toBeCloseTo(base * 0.85 * crouch * longitudinal, 12);
                expect(
                    movementSpeed(input({ direction: 'Sideways', posture, sources })).speed,
                ).toBeCloseTo(base * 0.85 * crouch * sideways, 12);
            }
        },
    );
    it('activates Sublime Transit at four equipped pieces and does not infer a piece count from stacks', () => {
        const hash = 2618364783;
        const perk = data().Sources.find((source) => source.Hash === hash)!;
        expect(perk).toMatchObject({
            RefType: 'equipableItemSet',
            RequiredPieces: 4,
            PerkHash: 3091068917,
        });
        for (const activity of ['PVE', 'PVP'] as const) {
            for (const sources of [
                [{ hash, stacks: 4 }],
                [{ hash, equippedPieces: 1 }],
                [{ hash, equippedPieces: 3 }],
            ]) {
                expect(movementSpeed(input({ activity, sources, sprint: true }))).toEqual({
                    mobility: 0,
                    speed: 8,
                });
            }
            const sources = [{ hash, equippedPieces: 4 }];
            expect(movementSpeed(input({ activity, sources, sprint: true }))).toEqual({
                mobility: 15,
                speed: 8.5,
            });
            expect(movementSpeed(input({ activity, sources })).speed).toBeCloseTo(5.9, 12);
        }
    });
    it('requires positive set piece counts and the sandbox perk hash on set sources only', () => {
        const source = fixture();
        source.movement = data();
        const perk = source.movement.Sources.find(({ Hash }) => Hash === 2618364783)!;
        delete perk.PerkHash;
        perk.RequiredPieces = 0;
        expect(validateSources(source)).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    path: expect.stringMatching(/\.PerkHash$/),
                    message: 'Required',
                }),
                expect.objectContaining({
                    path: expect.stringMatching(/\.RequiredPieces$/),
                    message: 'Must be >= 1',
                }),
            ]),
        );
        perk.PerkHash = 3091068917;
        perk.RequiredPieces = 4;
        perk.RefType = 'item';
        expect(validateSources(source)).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    path: expect.stringMatching(/\.RequiredPieces$/),
                    message: 'Only valid for equipableItemSet',
                }),
            ]),
        );
    });
    it('models passive weapon strafe modifiers and Radiant Dance Machines hip-fire bonuses', () => {
        const repo = data();
        const titan = 3655393761;
        const hunter = 671679327;
        // A standing strafe penalty slows strafe while leaving forward/sprint unchanged
        const penalty = withSource(heavyPenalty(0.78));
        const strafe = movementSpeed(
            input({ sources: [{ hash: 123 }], direction: 'Sideways' }),
            penalty,
        );
        const forward = movementSpeed(input({ sources: [{ hash: 123 }] }), penalty);
        expect(strafe.speed).toBeCloseTo(5.6 * 0.85 * 0.8333333, 6);
        expect(forward.speed).toBeCloseTo(5.6, 10);
        // Radiant Dance Machines hip-fire bonus (+30 Mobility, 1.045x forward/sprint, 1.1x strafe)
        const rdmForward = movementSpeed(
            {
                classHash: hunter,
                activity: 'PVP',
                sources: [{ hash: 1709794165 }],
                direction: 'Forward',
                posture: 'Standing',
            },
            repo,
        );
        expect(rdmForward.mobility).toBe(70);
        expect(rdmForward.speed).toBeCloseTo(7.0 * 1.045, 10);
        const rdmSprint = movementSpeed(
            {
                classHash: hunter,
                activity: 'PVP',
                sources: [{ hash: 1709794165 }],
                direction: 'Forward',
                posture: 'Standing',
                sprint: true,
            },
            repo,
        );
        expect(rdmSprint.speed).toBeCloseTo(8.6 * 1.045, 10);
        const rdmStrafe = movementSpeed(
            {
                classHash: titan,
                activity: 'PVE',
                sources: [{ hash: 1709794165 }],
                direction: 'Sideways',
                posture: 'Standing',
            },
            repo,
        );
        expect(rdmStrafe.mobility).toBe(30);
        expect(rdmStrafe.speed).toBeCloseTo(6.2 * 0.85 * 1.1, 10);
    });
});

describe('Exotic movement identities', () => {
    it.each([
        [2405271937, 'St0mp-EE5', [193869520, 1245809814, 1694242450]],
        [2405271939, 'Lucky Pants', [193869522, 1245809812, 1694242448]],
        [1437375562, 'Dunemarchers', [1160559849, 3790373072, 3241194942]],
        [53126580, 'Peacekeepers', [3539357319, 3790373075, 3241194941]],
        [3337759189, 'Transversive Steps', [138282166, 2954558333, 3347978673]],
        [1709794165, 'Radiant Dance Machines', [1702288800, 117669763]],
        [1331482397, 'MIDA Multi-Tool', [377257911]],
        [1888623310, 'MIDA Synergy (Macro-Tool)', [2699423382]],
    ] as const)(
        'keys %i (%s) by its item hash and matches every alias once',
        (hash, name, aliases) => {
            const entry = data().Sources.find((source) => source.Hash === hash)!;
            expect(entry.Name).toBe(name);
            expect(entry.AlsoMatches).toEqual(aliases);
            const expected = movementSpeed(input({ sources: [{ hash, boosted: true }] }));
            for (const alias of aliases) {
                expect(movementSpeed(input({ sources: [{ hash: alias, boosted: true }] }))).toEqual(
                    expected,
                );
                expect(() =>
                    movementSpeed(input({ sources: [{ hash }, { hash: alias }] })),
                ).toThrow('Duplicate active movement source');
            }
            expect(
                (english.Movement.Sources as Record<string, { Description: string }>)[hash]
                    ?.Description,
            ).toMatch(hash === 1888623310 ? /MIDA/ : new RegExp('^' + name + ' grants'));
        },
    );
});

describe('held weapon requirements', () => {
    const entry = (hash: number) => data().Sources.find((source) => source.Hash === hash)!;
    const peacekeepers = () => entry(53126580),
        luckyPants = () => entry(2405271939),
        radiantDanceMachines = () => entry(1709794165);
    const smg = 3954685534,
        handCannon = 6,
        autoRifle = 5;

    it('records the readied weapon each WhileHeld Exotic armor piece needs', () => {
        expect(peacekeepers()).toMatchObject({ HeldWeaponCategories: [smg] });
        expect(luckyPants()).toMatchObject({ HeldWeaponCategories: [handCannon] });
        expect(radiantDanceMachines()).toMatchObject({ HeldAmmoType: 'Primary' });
        expect(radiantDanceMachines().HeldWeaponCategories).toBeUndefined();
        for (const source of data().Sources) {
            if (source.Activation === 'Always') {
                expect(source.HeldWeaponCategories).toBeUndefined();
                expect(source.HeldAmmoType).toBeUndefined();
            }
        }
    });

    it('applies Always sources and weapon intrinsics regardless of the held weapon', () => {
        for (const hash of [2405271937, 1458010786, 1331482397, 2213377102]) {
            expect(movementSourceAppliesToHeldWeapon(entry(hash))).toBe(true);
            expect(
                movementSourceAppliesToHeldWeapon(entry(hash), {
                    itemCategoryHashes: [autoRifle],
                    ammoType: 'Heavy',
                }),
            ).toBe(true);
        }
    });

    it('matches held weapon categories and ammo types', () => {
        expect(movementSourceAppliesToHeldWeapon(peacekeepers())).toBe(false);
        expect(
            movementSourceAppliesToHeldWeapon(peacekeepers(), {
                itemCategoryHashes: [1, smg],
                ammoType: 'Primary',
            }),
        ).toBe(true);
        expect(
            movementSourceAppliesToHeldWeapon(peacekeepers(), { itemCategoryHashes: [handCannon] }),
        ).toBe(false);
        expect(
            movementSourceAppliesToHeldWeapon(luckyPants(), { itemCategoryHashes: [handCannon] }),
        ).toBe(true);
        expect(
            movementSourceAppliesToHeldWeapon(radiantDanceMachines(), { ammoType: 'Primary' }),
        ).toBe(true);
        expect(
            movementSourceAppliesToHeldWeapon(radiantDanceMachines(), { ammoType: 'Special' }),
        ).toBe(false);
        expect(
            movementSourceAppliesToHeldWeapon(radiantDanceMachines(), {
                itemCategoryHashes: [smg],
            }),
        ).toBe(false);
        // Both requirements must hold when a source sets both.
        const both = { ...peacekeepers(), HeldAmmoType: 'Special' as const };
        expect(
            movementSourceAppliesToHeldWeapon(both, {
                itemCategoryHashes: [smg],
                ammoType: 'Primary',
            }),
        ).toBe(false);
        expect(
            movementSourceAppliesToHeldWeapon(both, {
                itemCategoryHashes: [smg],
                ammoType: 'Special',
            }),
        ).toBe(true);
    });

    it('accepts held weapon requirements only on WhileHeld sources', () => {
        const source = fixture();
        source.movement = data();
        expect(validateSources(source).filter((issue) => issue.severity === 'error')).toEqual([]);
        const athletics = source.movement.Sources.find(({ Hash }) => Hash === 1133590731)!;
        athletics.HeldWeaponCategories = [smg];
        athletics.HeldAmmoType = 'Heavy';
        const pk = source.movement.Sources.find(({ Hash }) => Hash === 53126580)!;
        pk.HeldWeaponCategories = [];
        (pk as unknown as Record<string, unknown>).HeldAmmoType = 'Rocket';
        const errors = validateSources(source).filter((issue) => issue.severity === 'error');
        expect(errors).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    path: expect.stringMatching(/Sources\[\d+\]\.HeldWeaponCategories$/),
                    message: 'Only valid for WhileHeld',
                }),
                expect.objectContaining({
                    path: expect.stringMatching(/Sources\[\d+\]\.HeldAmmoType$/),
                    message: 'Only valid for WhileHeld',
                }),
                expect.objectContaining({
                    path: expect.stringMatching(/HeldAmmoType$/),
                    message: 'Expected one of: Primary, Special, Heavy',
                }),
            ]),
        );
        expect(errors.some((issue) => /HeldWeaponCategories/.test(issue.path))).toBe(true);
        expect(errors).toHaveLength(4);
    });
});

describe('movement source effects', () => {
    const entry = (hash: number) => data().Sources.find((source) => source.Hash === hash)!;

    it('reports MIDA Macro-Tool as a no-op until MIDA Multi-Tool is equipped', () => {
        const macroTool = entry(1888623310);
        expect(movementSourceHasEffect(macroTool)).toBe(false);
        expect(movementSourceHasEffect(macroTool, { boosted: false })).toBe(false);
        expect(movementSourceHasEffect(macroTool, { boosted: true })).toBe(true);
    });

    it('treats nonzero additive values and multipliers other than 1 as effects', () => {
        for (const source of data().Sources) {
            if (source.Hash !== 1888623310) expect(movementSourceHasEffect(source)).toBe(true);
        }
        const base: MovementSourceEntry = {
            Hash: 1,
            Name: 'Neutral',
            RefType: 'item',
            Activation: 'Always',
            Effects: [
                { Type: 'Mobility', Values: [0, 10] },
                { Type: 'SprintBoost', Values: [0] },
                { Type: 'StrafeAdditive', Values: [0] },
                { Type: 'CrouchAdditive', Values: [0] },
                { Type: 'JumpHeightMultiplier', Values: [1] },
                { Type: 'GroundedMultiplier', Values: [1, 1] },
            ],
        };
        expect(movementSourceHasEffect(base)).toBe(false);
        expect(movementSourceHasEffect(base, { stacks: 2 })).toBe(true);
        // Stacks past the last recorded value saturate, as in the calculator.
        expect(movementSourceHasEffect(base, { stacks: 5 })).toBe(true);
        expect(() => movementSourceHasEffect(base, { stacks: 0 })).toThrow('positive integer');
        // BoostedValues apply only when the source has boost requirements.
        const boostedWithoutRequirement: MovementSourceEntry = {
            ...base,
            Effects: [{ Type: 'ForwardMultiplier', Values: [1], BoostedValues: [1.1] }],
        };
        expect(movementSourceHasEffect(boostedWithoutRequirement, { boosted: true })).toBe(false);
    });
});
