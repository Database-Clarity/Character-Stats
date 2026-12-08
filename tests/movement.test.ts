import { describe, expect, it } from 'vitest';
import movementData from '../sources/movement.json';
import english from '../locale/en.json';
import {
    movementJumpHeight as calculateMovementJumpHeight,
    movementSpeed as calculateMovementSpeed,
    validateSources,
    type MovementJumpHeightInput,
    type MovementSource,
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
        const multiTool = movementSpeed(input({ sources: [{ hash: 377257911 }] }));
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
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 3241194942 }] }))).toEqual({
            mobility: 0,
            speed: 8.5,
        });
        expect(
            movementSpeed(
                input({
                    sprint: true,
                    sources: [{ hash: 3241194942 }, { hash: 3347978673 }],
                }),
            ),
        ).toEqual({ mobility: 0, speed: 8.5 });
        expect(
            movementSpeed(
                input({ classHash: hunter, sprint: true, sources: [{ hash: 1694242450 }] }),
            ),
        ).toEqual({ mobility: 70, speed: 8.6 });
        expect(
            movementSpeed(
                input({
                    sprint: true,
                    sources: [{ hash: 3241194942 }, { hash: 1458010786 }],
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
        const pk = movementSpeed(input({ sources: [{ hash: 3241194941 }] }));
        expect(pk.mobility).toBe(30);
        expect(pk.speed).toBeCloseTo(6.2, 12);
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 3241194941 }] })).speed).toBe(
            8.5,
        );
        // Transversive Steps (+5 crouch additive) & Echo of Dilation (x2 crouch, Always) hit CrouchSpeedCap
        for (const hash of [3347978673, 2272984656]) {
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
            holdMin: 1.87,
            holdMax: 2.066,
        });
        // Hunter PvP (40 Mobility) and PvE (70 Mobility)
        expect(movementJumpHeight({ classHash: hunter, activity: 'PVP', sources: [] })).toEqual({
            mobility: 40,
            tap: 1.705,
            holdMin: 2.254,
            holdMax: 2.47,
        });
        expect(movementJumpHeight({ classHash: hunter, activity: 'PVE', sources: [] })).toEqual({
            mobility: 70,
            tap: 2.002,
            holdMin: 2.606,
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
            holdMin: 2.981,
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
        expect(lightweightJump.holdMin).toBeGreaterThan(1.87);
        expect(lightweightJump.holdMax).toBeGreaterThan(2.066);
        // Sleeper Simulant (0.78x) and One Thousand Voices (0.79x) reduce ground jump apex heights
        const sleeperJump = movementJumpHeight({
            classHash: titan,
            activity: 'PVE',
            sources: [{ hash: 3884127242 }],
        });
        expect(sleeperJump.tap).toBeCloseTo(1.385 * 0.78, 12);
        expect(sleeperJump.holdMin).toBeCloseTo(1.87 * 0.78, 12);
        expect(sleeperJump.holdMax).toBeCloseTo(2.066 * 0.78, 12);
        const onkJump = movementJumpHeight({
            classHash: titan,
            activity: 'PVE',
            sources: [{ hash: 1657056865 }],
        });
        expect(onkJump.tap).toBeCloseTo(1.385 * 0.79, 12);
        expect(onkJump.holdMin).toBeCloseTo(1.87 * 0.79, 12);
        expect(onkJump.holdMax).toBeCloseTo(2.066 * 0.79, 12);
        // JumpHeightMultiplier does not change walk or sprint speed
        expect(movementSpeed(input({ sources: [{ hash: 3884127242 }] })).speed).toBe(5.6);
        expect(movementSpeed(input({ sprint: true, sources: [{ hash: 3884127242 }] })).speed).toBe(
            8,
        );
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
        expect(data().Sources.find((entry) => entry.Hash === 117669763)?.Activation).toBe(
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
    it.each([1657056865, 3884127242])(
        'limits the Heavy Fusion penalty to standing backward and sideways for %i',
        (hash) => {
            for (const direction of ['Backward', 'Sideways'] as const) {
                const sources = [{ hash }];
                expect(movementSpeed(input({ direction, sources })).speed).toBeCloseTo(
                    3.966666508,
                    12,
                );
                expect(
                    movementSpeed(input({ direction, posture: 'Crouched', sources })).speed,
                ).toBeCloseTo(2.618, 12);
            }
        },
    );
    it.each([
        { hash: 377257911, boosted: false, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 2213377102, boosted: false, base: 6, longitudinal: 1.0625, sideways: 1 },
        { hash: 2213377102, boosted: true, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 1888623310, boosted: true, base: 6, longitudinal: 1.1102, sideways: 1 },
        { hash: 117669763, boosted: false, base: 6.2, longitudinal: 1.045, sideways: 1.1 },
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
        // Sleeper Simulant & One Thousand Voices slow strafe while leaving forward/sprint unchanged
        for (const intrinsic of [3884127242, 1657056865]) {
            const strafe = movementSpeed(
                {
                    classHash: titan,
                    activity: 'PVE',
                    sources: [{ hash: intrinsic }],
                    direction: 'Sideways',
                    posture: 'Standing',
                },
                repo,
            );
            const forward = movementSpeed(
                {
                    classHash: titan,
                    activity: 'PVE',
                    sources: [{ hash: intrinsic }],
                    direction: 'Forward',
                    posture: 'Standing',
                },
                repo,
            );
            expect(strafe.speed).toBeCloseTo(5.6 * 0.85 * 0.8333333, 6);
            expect(forward.speed).toBeCloseTo(5.6, 10);
        }
        // Radiant Dance Machines hip-fire bonus (+30 Mobility, 1.045x forward/sprint, 1.1x strafe)
        const rdmForward = movementSpeed(
            {
                classHash: hunter,
                activity: 'PVP',
                sources: [{ hash: 117669763 }],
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
                sources: [{ hash: 117669763 }],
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
                sources: [{ hash: 117669763 }],
                direction: 'Sideways',
                posture: 'Standing',
            },
            repo,
        );
        expect(rdmStrafe.mobility).toBe(30);
        expect(rdmStrafe.speed).toBeCloseTo(6.2 * 0.85 * 1.1, 10);
    });
});
