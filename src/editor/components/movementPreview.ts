import { formatDelta, type FormattedDelta } from './previewData';
import {
    trimDecimal,
    type HeldWeapon,
    type MovementValueRange,
    movementJumpHeight,
    movementSpeed,
    type MovementJumpHeightResult,
    type MovementSource,
    type MovementSpeedInput,
} from '../../core';

export interface ActiveMovementSource {
    stacks: number;
    boosted: boolean;
    equippedPieces?: number;
}

export type ActiveMovementSources = Record<string, ActiveMovementSource>;

export type MovementStatKey = 'mobility' | ScenarioKey | 'tapJump' | 'holdJump';

export const HOLD_JUMP_RANGE_NOTE =
    'Where you land in this range depends on your frame rate (30 FPS at the lower end up to uncapped/high FPS at the upper end).';

export interface MovementStat {
    key: MovementStatKey;
    label: string;
    unit: 'mobility' | 'm/s' | 'm';
    value?: number;
    valueMax?: number;
    baseline?: number;
    baselineMax?: number;
    delta?: number;
    deltaMax?: number;
    cappedBy?: string;
    note?: string;
    error?: string;
}

type MovementSourceEntry = MovementSource['Sources'][number];

export function movementStackCount(source: MovementSourceEntry, boosted = false): number {
    return source.Effects.reduce((max, effect) => {
        const values =
            boosted && source.BoostRequiresAll?.length
                ? (effect.BoostedValues ?? effect.Values)
                : effect.Values;
        return Math.max(max, values.length);
    }, 1);
}

/**
 * True for weapon-intrinsic WhileHeld sources (one readied weapon at a time).
 * Sources that specify HeldWeaponCategories or HeldAmmoType are gear-side conditions
 * (such as Peacekeepers or Radiant Dance Machines) and stack with a held weapon.
 */
export function isExclusiveWhileHeld(source: MovementSourceEntry): boolean {
    return (
        source.Activation === 'WhileHeld' &&
        !source.HeldWeaponCategories?.length &&
        source.HeldAmmoType === undefined
    );
}

export function reconcileWhileHeldSources(
    active: ActiveMovementSources,
    sources: readonly MovementSourceEntry[],
): ActiveMovementSources {
    const activeWhileHeld = sources.filter(
        (source) => isExclusiveWhileHeld(source) && active[source.Hash] !== undefined,
    );
    if (activeWhileHeld.length < 2) return active;

    const reconciled = { ...active };
    for (const source of activeWhileHeld.slice(1)) delete reconciled[source.Hash];
    return reconciled;
}

export function reconcileMovementSources(
    active: ActiveMovementSources,
    sources: readonly MovementSourceEntry[],
): ActiveMovementSources {
    const reconciled = reconcileWhileHeldSources(active, sources);
    const entries = new Map(sources.map((source) => [String(source.Hash), source]));
    let next: ActiveMovementSources | undefined;

    for (const [hash, state] of Object.entries(reconciled)) {
        const source = entries.get(hash);
        const boosted = !!source?.BoostRequiresAll?.length && state.boosted;
        const stackCount = source ? movementStackCount(source, boosted) : 0;
        const stacks = Math.min(
            stackCount,
            Number.isSafeInteger(state.stacks) && state.stacks > 0 ? state.stacks : 1,
        );
        if (!source || stacks !== state.stacks || boosted !== state.boosted) {
            next ??= { ...reconciled };
            if (source) next[hash] = { ...state, stacks, boosted };
            else delete next[hash];
        }
    }

    return next ?? reconciled;
}

export function setMovementSourceActive(
    active: ActiveMovementSources,
    sources: readonly MovementSourceEntry[],
    hash: number,
    enabled: boolean,
): ActiveMovementSources {
    const reconciled = reconcileWhileHeldSources(active, sources);
    const key = String(hash);
    if (!enabled) {
        if (reconciled[key] === undefined) return reconciled;
        const next = { ...reconciled };
        delete next[key];
        return next;
    }

    const source = sources.find((candidate) => candidate.Hash === hash);
    if (!source || reconciled[key] !== undefined) return reconciled;

    const next = { ...reconciled };
    if (isExclusiveWhileHeld(source)) {
        for (const candidate of sources) {
            if (isExclusiveWhileHeld(candidate)) delete next[candidate.Hash];
        }
    }
    next[key] = {
        stacks: 1,
        boosted: false,
        ...(source.RequiredPieces === undefined ? {} : { equippedPieces: source.RequiredPieces }),
    };
    return next;
}

type ScenarioKey =
    'sprint' | 'walk' | 'backward' | 'sideways' | 'crouch' | 'crouchBackward' | 'crouchSideways';
type Scenario = Pick<MovementSpeedInput, 'direction' | 'posture' | 'sprint'>;

const scenarios: { key: ScenarioKey; label: string; input: Scenario }[] = [
    {
        key: 'sprint',
        label: 'Sprint',
        input: { direction: 'Forward', posture: 'Standing', sprint: true },
    },
    {
        key: 'walk',
        label: 'Standing forward',
        input: { direction: 'Forward', posture: 'Standing' },
    },
    {
        key: 'backward',
        label: 'Standing backward',
        input: { direction: 'Backward', posture: 'Standing' },
    },
    {
        key: 'sideways',
        label: 'Standing sideways',
        input: { direction: 'Sideways', posture: 'Standing' },
    },
    {
        key: 'crouch',
        label: 'Crouched forward',
        input: { direction: 'Forward', posture: 'Crouched' },
    },
    {
        key: 'crouchBackward',
        label: 'Crouched backward',
        input: { direction: 'Backward', posture: 'Crouched' },
    },
    {
        key: 'crouchSideways',
        label: 'Crouched sideways',
        input: { direction: 'Sideways', posture: 'Crouched' },
    },
];

/** The speed matrix of the preview: one row per posture, one column per direction. */
export const MOVEMENT_DIRECTIONS = ['Forward', 'Backward', 'Sideways'] as const;
export const MOVEMENT_MATRIX: readonly {
    posture: 'Standing' | 'Crouched';
    cells: Record<(typeof MOVEMENT_DIRECTIONS)[number], MovementStatKey>;
}[] = [
    { posture: 'Standing', cells: { Forward: 'walk', Backward: 'backward', Sideways: 'sideways' } },
    {
        posture: 'Crouched',
        cells: { Forward: 'crouch', Backward: 'crouchBackward', Sideways: 'crouchSideways' },
    },
];

/** Readable names for the speed caps the core reports (`cappedBy`). */
export const SPEED_CAP_LABELS: Record<string, string> = {
    ForwardSpeedCap: 'Forward speed cap',
    StrafeSpeedCap: 'Strafe speed cap',
    CrouchSpeedCap: 'Crouch speed cap',
};

interface Calculation {
    value?: number;
    valueMax?: number;
    mobility?: number;
    cappedBy?: string;
    error?: string;
}

interface JumpCalculation {
    result?: MovementJumpHeightResult;
    error?: string;
}

function calculate(
    source: MovementSource,
    classHash: number,
    activity: MovementSpeedInput['activity'],
    scenario: Scenario,
    sources: MovementSpeedInput['sources'],
    weapon?: HeldWeapon,
): Calculation {
    try {
        const result = movementSpeed(
            { classHash, activity, sources, ...(weapon ? { weapon } : {}), ...scenario },
            source,
        );
        return {
            value: result.speed,
            ...(result.speedMax === undefined ? {} : { valueMax: result.speedMax }),
            mobility: result.mobility,
            ...(result.cappedBy ? { cappedBy: result.cappedBy } : {}),
        };
    } catch (cause) {
        return { error: cause instanceof Error ? cause.message : String(cause) };
    }
}

function calculateJump(
    source: MovementSource,
    classHash: number,
    activity: MovementSpeedInput['activity'],
    sources: MovementSpeedInput['sources'],
    weapon?: HeldWeapon,
): JumpCalculation {
    try {
        return {
            result: movementJumpHeight(
                { classHash, activity, sources, ...(weapon ? { weapon } : {}) },
                source,
            ),
        };
    } catch (cause) {
        return { error: cause instanceof Error ? cause.message : String(cause) };
    }
}

export function calculateMovementStats(
    source: MovementSource,
    classHash: number,
    activity: MovementSpeedInput['activity'],
    active: ActiveMovementSources,
    weapon?: HeldWeapon,
): MovementStat[] {
    const activeSources = source.Sources.flatMap((entry) => {
        const state = active[entry.Hash];
        return state ? [{ hash: entry.Hash, ...state }] : [];
    });
    const results = new Map<ScenarioKey, { baseline: Calculation; current: Calculation }>();

    for (const scenario of scenarios) {
        results.set(scenario.key, {
            baseline: calculate(source, classHash, activity, scenario.input, []),
            current: calculate(source, classHash, activity, scenario.input, activeSources, weapon),
        });
    }

    const jumpBaseline = calculateJump(source, classHash, activity, []);
    const jumpCurrent = calculateJump(source, classHash, activity, activeSources, weapon);

    const row = (
        key: MovementStatKey,
        label: string,
        unit: MovementStat['unit'],
        baseline: Calculation,
        current: Calculation,
    ): MovementStat => {
        const errors = [
            baseline.error ? `Baseline: ${baseline.error}` : '',
            current.error ? `Current: ${current.error}` : '',
        ].filter(Boolean);
        const baselineValue = unit === 'mobility' ? baseline.mobility : baseline.value;
        const currentValue = unit === 'mobility' ? current.mobility : current.value;
        return {
            key,
            label,
            unit,
            ...(baselineValue === undefined ? {} : { baseline: baselineValue }),
            ...(currentValue === undefined ? {} : { value: currentValue }),
            ...(baselineValue === undefined || currentValue === undefined
                ? {}
                : { delta: currentValue - baselineValue }),
            ...(unit === 'mobility' || current.valueMax === undefined
                ? {}
                : {
                      valueMax: current.valueMax,
                      ...(baselineValue === undefined
                          ? {}
                          : { deltaMax: current.valueMax - baselineValue }),
                  }),
            ...(current.cappedBy ? { cappedBy: current.cappedBy } : {}),
            ...(errors.length ? { error: errors.join(' · ') } : {}),
        };
    };

    const jumpErrors = [
        jumpBaseline.error ? `Baseline: ${jumpBaseline.error}` : '',
        jumpCurrent.error ? `Current: ${jumpCurrent.error}` : '',
    ].filter(Boolean);

    const tapJumpRow: MovementStat = {
        key: 'tapJump',
        label: 'Tap jump',
        unit: 'm',
        ...(jumpBaseline.result === undefined ? {} : { baseline: jumpBaseline.result.tap }),
        ...(jumpCurrent.result === undefined ? {} : { value: jumpCurrent.result.tap }),
        ...(jumpBaseline.result === undefined || jumpCurrent.result === undefined
            ? {}
            : { delta: jumpCurrent.result.tap - jumpBaseline.result.tap }),
        ...(jumpErrors.length ? { error: jumpErrors.join(' · ') } : {}),
    };

    const holdJumpRow: MovementStat = {
        key: 'holdJump',
        label: 'Hold jump',
        unit: 'm',
        note: HOLD_JUMP_RANGE_NOTE,
        ...(jumpBaseline.result === undefined
            ? {}
            : {
                  baseline: jumpBaseline.result.holdMin,
                  baselineMax: jumpBaseline.result.holdMax,
              }),
        ...(jumpCurrent.result === undefined
            ? {}
            : {
                  value: jumpCurrent.result.holdMin,
                  valueMax: jumpCurrent.result.holdMax,
              }),
        ...(jumpBaseline.result === undefined || jumpCurrent.result === undefined
            ? {}
            : {
                  delta: jumpCurrent.result.holdMin - jumpBaseline.result.holdMin,
                  deltaMax: jumpCurrent.result.holdMax - jumpBaseline.result.holdMax,
              }),
        ...(jumpErrors.length ? { error: jumpErrors.join(' · ') } : {}),
    };

    const walk = results.get('walk')!;
    return [
        row('mobility', 'Mobility', 'mobility', walk.baseline, walk.current),
        ...scenarios.map(({ key, label }) => {
            const result = results.get(key)!;
            return row(key, label, 'm/s', result.baseline, result.current);
        }),
        tapJumpRow,
        holdJumpRow,
    ];
}

/** Fraction digits of a movement value: m/s and m at 2, Mobility as an integer. */
export const movementDigits = (unit: MovementStat['unit']): number => (unit === 'mobility' ? 0 : 2);

/** A movement delta at the precision of its value (`formatDelta`), always neutral in colour. */
export function formatMovementDelta(
    delta: number,
    unit: MovementStat['unit'],
    deltaMax?: number,
): FormattedDelta {
    return formatDelta(delta, movementDigits(unit), {
        ...(deltaMax === undefined ? {} : { max: deltaMax }),
        unit: unit === 'mobility' ? 'Mobility' : unit,
    });
}

/** The held weapon a `Weapons` entry stands for, so the preview needs no Manifest lookup. */
export function previewWeapon(
    entry: MovementSource['Weapons'][number],
    handling: number | undefined,
): HeldWeapon {
    return {
        ...(entry.RefType === 'itemCategory'
            ? { itemCategoryHashes: [entry.Hash] }
            : { hashes: [entry.Hash], itemCategoryHashes: entry.HeldWeaponCategories ?? [] }),
        ...(handling === undefined ? {} : { handling }),
    };
}

export const dependsOnHandling = (entry: MovementSource['Weapons'][number]): boolean =>
    entry.Effects.some(({ DependsOn }) => DependsOn === 'Handling');

/** "25%", or "22.5–27.5%" without a Handling value. */
export function formatPenalty({ min, max }: MovementValueRange): string {
    const [low, high] = [min, max].map((value) => trimDecimal(value * 100, 2));
    return (low === high ? low : `${low}–${high}`) + '%';
}
