import { useEffect, useId, useMemo, useState } from 'react';
import {
    aimingWalkSpeedPenalty,
    isRecord,
    type MovementSource,
    type MovementSpeedInput,
} from '../../core';
import { MOVEMENT_FILE } from '../state/paths';
import { structuralFileIssues } from '../state/structuralValidation';
import { HashIdentity } from './ManifestUI';
import { formatMovementSpeed } from './previewData';
import { Segmented } from './Segmented';
import {
    calculateMovementStats,
    dependsOnHandling,
    formatMovementDelta,
    formatPenalty,
    isExclusiveWhileHeld,
    MOVEMENT_DIRECTIONS,
    MOVEMENT_MATRIX,
    movementStackCount,
    previewWeapon,
    reconcileMovementSources,
    setMovementSourceActive,
    SPEED_CAP_LABELS,
    type ActiveMovementSource,
    type ActiveMovementSources,
    type MovementStat,
} from './movementPreview';

export function useMovementScenario() {
    const [classHash, setClassHash] = useState<number>();
    const [activity, setActivity] = useState<MovementSpeedInput['activity']>('PVE');
    const [activeState, setActiveState] = useState<ActiveMovementSources>({});
    const [weaponHash, setWeaponHash] = useState<number>();
    const [handling, setHandling] = useState<number>();
    return {
        classHash,
        setClassHash,
        activity,
        setActivity,
        activeState,
        setActiveState,
        weaponHash,
        setWeaponHash,
        handling,
        setHandling,
    };
}

type MovementScenario = ReturnType<typeof useMovementScenario>;

/** The chosen `Weapons` entry and the held weapon it stands for. */
function scenarioWeapon(source: MovementSource, { weaponHash, handling }: MovementScenario) {
    const entry = source.Weapons.find(({ Hash }) => Hash === weaponHash);
    return entry && { entry, weapon: previewWeapon(entry, handling) };
}

/**
 * The one-line Speed preview result shown in the editor header below 1024px, where the preview
 * itself opens as a sheet. It reads the shared scenario, so it matches the open preview.
 */
export function movementSummaryText(value: unknown, scenario: MovementScenario): string {
    if (
        structuralFileIssues(MOVEMENT_FILE, value).some((issue) => issue.severity === 'error') ||
        !isRecord(value) ||
        !Array.isArray(value.Classes) ||
        !Array.isArray(value.Sources) ||
        !Array.isArray(value.Weapons)
    )
        return 'Speed preview paused: fix Movement errors';
    const source = value as unknown as MovementSource;
    const classHash = scenario.classHash ?? source.Classes[0]?.ClassHash ?? 0;
    const active = reconcileMovementSources(scenario.activeState, source.Sources);
    const stats = calculateMovementStats(
        source,
        classHash,
        scenario.activity,
        active,
        scenarioWeapon(source, scenario)?.weapon,
    );
    const mobility = stats.find((stat) => stat.key === 'mobility')?.value;
    const walk = stats.find((stat) => stat.key === 'walk');
    const className =
        source.Classes.find((entry) => entry.ClassHash === classHash)?.Name ?? 'Class';
    const sources = Object.keys(active).length;
    return [
        className,
        scenario.activity === 'PVP' ? 'PvP' : 'PvE',
        mobility === undefined ? undefined : `Mobility ${formatMovementStat(mobility)}`,
        walk?.value === undefined ? undefined : `Walk ${statValue(walk)}`,
        sources ? `${sources} active` : undefined,
    ]
        .filter(Boolean)
        .join(' · ');
}

export function MovementSummary({
    value,
    scenario,
}: {
    value: unknown;
    scenario: MovementScenario;
}) {
    const text = useMemo(() => movementSummaryText(value, scenario), [value, scenario]);
    return (
        <>
            <span className="context-summary-label">Speed preview</span>
            <span className="context-summary-text">{text}</span>
        </>
    );
}

export function MovementContext({
    value,
    scenario,
}: {
    value: unknown;
    scenario?: MovementScenario;
}) {
    const localScenario = useMovementScenario();
    const hasErrors = structuralFileIssues(MOVEMENT_FILE, value).some(
        (issue) => issue.severity === 'error',
    );
    if (
        hasErrors ||
        !isRecord(value) ||
        !Array.isArray(value.Classes) ||
        !Array.isArray(value.Sources) ||
        !Array.isArray(value.Weapons)
    )
        return (
            <aside className="context" aria-label="Movement preview">
                <header className="pane-header">
                    <h2>Speed preview</h2>
                </header>
                <p className="error empty-state">
                    Fix Movement validation errors before previewing speed.
                </p>
            </aside>
        );
    return (
        <MovementControls
            source={value as unknown as MovementSource}
            scenario={scenario ?? localScenario}
        />
    );
}

function MovementControls({
    source,
    scenario,
}: {
    source: MovementSource;
    scenario: MovementScenario;
}) {
    const { activity, setActivity, activeState, setActiveState, setClassHash } = scenario;
    const classHash = scenario.classHash ?? source.Classes[0]?.ClassHash ?? 0;
    const active = useMemo(
        () => reconcileMovementSources(activeState, source.Sources),
        [activeState, source.Sources],
    );
    useEffect(() => {
        if (active !== activeState) setActiveState(active);
    }, [active, activeState, setActiveState]);
    const { weaponHash, setWeaponHash, handling, setHandling } = scenario;
    const held = scenarioWeapon(source, scenario);
    const stats = calculateMovementStats(source, classHash, activity, active, held?.weapon);
    const aiming = held && aimingWalkSpeedPenalty(source, held.weapon);

    function update(hash: number, patch: Partial<ActiveMovementSource>) {
        setActiveState((current) => {
            const reconciled = reconcileMovementSources(current, source.Sources);
            const state = reconciled[hash];
            return state
                ? reconcileMovementSources(
                      { ...reconciled, [hash]: { ...state, ...patch } },
                      source.Sources,
                  )
                : reconciled;
        });
    }

    const radioName = useId();
    const whileHeldWeapon = source.Sources.filter(isExclusiveWhileHeld);
    const whileHeldConditional = source.Sources.filter(
        (entry) => entry.Activation === 'WhileHeld' && !isExclusiveWhileHeld(entry),
    );
    const always = source.Sources.filter((entry) => entry.Activation !== 'WhileHeld');
    const heldActive = whileHeldWeapon.find((entry) => active[entry.Hash] !== undefined);
    const isWeaponSource = (hash: number | undefined) =>
        whileHeldWeapon.some((entry) => entry.Hash === hash);
    function toggle(entry: MovementSource['Sources'][number], enabled: boolean) {
        setActiveState((current) =>
            setMovementSourceActive(current, source.Sources, entry.Hash, enabled),
        );
        // An Exotic weapon can have a source and a Weapons entry: choosing one chooses both.
        if (!isExclusiveWhileHeld(entry)) return;
        if (source.Weapons.some(({ Hash }) => Hash === entry.Hash)) setWeaponHash(entry.Hash);
        else if (isWeaponSource(weaponHash)) setWeaponHash(undefined);
    }
    function chooseWeapon(hash: number | undefined) {
        setWeaponHash(hash);
        setActiveState((current) => {
            if (hash !== undefined && isWeaponSource(hash))
                return setMovementSourceActive(current, source.Sources, hash, true);
            return weaponHash !== undefined && isWeaponSource(weaponHash)
                ? setMovementSourceActive(current, source.Sources, weaponHash, false)
                : current;
        });
    }
    const sourceRow = (entry: MovementSource['Sources'][number]) => {
        const state = active[entry.Hash];
        const held = isExclusiveWhileHeld(entry);
        const stackCount = movementStackCount(entry, state?.boosted ?? false);
        // Constant per source (never depends on whether it is active), so rows never grow.
        const hasControls =
            entry.RequiredPieces !== undefined ||
            !!entry.BoostRequiresAll?.length ||
            movementStackCount(entry, false) > 1;
        return (
            <div
                className="movement-source"
                data-active={state ? true : undefined}
                title={`${entry.Name} · hash ${entry.Hash}`}
                key={entry.Hash}
            >
                <label className="check movement-source-toggle">
                    <input
                        type={held ? 'radio' : 'checkbox'}
                        {...(held ? { name: `${radioName}-held` } : {})}
                        aria-label={`Activate ${entry.Name}`}
                        checked={!!state}
                        onChange={(event) => toggle(entry, held || event.currentTarget.checked)}
                    />
                    <HashIdentity
                        hash={entry.Hash}
                        name={entry.Name}
                        table={entry.RefType}
                        compact
                    />
                </label>
                {/* Fixed control slots: rendered for every source and disabled until it is
                    active, so choosing a source never grows its row. */}
                {hasControls && (
                    <div className="movement-source-controls">
                        {entry.RequiredPieces !== undefined && (
                            <label className="inline movement-pieces">
                                <span aria-hidden="true">Pieces</span>
                                <input
                                    type="number"
                                    inputMode="numeric"
                                    aria-label={`${entry.Name} equipped pieces, ${entry.RequiredPieces} required`}
                                    min={0}
                                    step={1}
                                    disabled={!state}
                                    value={state?.equippedPieces ?? 0}
                                    onChange={(event) => {
                                        const pieces = event.currentTarget.valueAsNumber;
                                        if (Number.isSafeInteger(pieces) && pieces >= 0)
                                            update(entry.Hash, { equippedPieces: pieces });
                                    }}
                                />
                                <span className="movement-pieces-required" aria-hidden="true">
                                    / {entry.RequiredPieces}
                                </span>
                            </label>
                        )}
                        {stackCount > 1 && (
                            <div
                                className="movement-stack-options"
                                role="group"
                                aria-label={`${entry.Name} stacks`}
                            >
                                <span aria-hidden="true">Stacks</span>
                                {Array.from({ length: stackCount }, (_, index) => index + 1).map(
                                    (stacks) => (
                                        <button
                                            key={stacks}
                                            type="button"
                                            disabled={!state}
                                            aria-label={`${entry.Name}, ${stacks} stack${stacks === 1 ? '' : 's'}`}
                                            aria-pressed={state?.stacks === stacks}
                                            onClick={() => update(entry.Hash, { stacks })}
                                        >
                                            {stacks}
                                        </button>
                                    ),
                                )}
                            </div>
                        )}
                        {!!entry.BoostRequiresAll?.length && (
                            <label
                                className="check movement-boosted"
                                title={`Needs all ${entry.BoostRequiresAll.length}`}
                            >
                                <input
                                    type="checkbox"
                                    disabled={!state}
                                    aria-describedby={`${radioName}-boost-${entry.Hash}`}
                                    checked={state?.boosted ?? false}
                                    onChange={(e) =>
                                        update(entry.Hash, { boosted: e.target.checked })
                                    }
                                />
                                Boosted
                                <span className="sr-only" id={`${radioName}-boost-${entry.Hash}`}>
                                    Needs all {entry.BoostRequiresAll.length}
                                </span>
                            </label>
                        )}
                    </div>
                )}
            </div>
        );
    };
    return (
        <aside className="context movement-context" aria-label="Movement preview">
            <header className="pane-header">
                <h2>Speed preview</h2>
            </header>
            <section className="movement-settings" aria-label="Global movement settings">
                <Segmented
                    label="Preview class"
                    value={String(classHash)}
                    options={source.Classes.map((entry) => ({
                        value: String(entry.ClassHash),
                        label: entry.Name,
                    }))}
                    fallbackSelect
                    onChange={(next) => setClassHash(Number(next))}
                />
                <Segmented
                    label="Preview activity"
                    value={activity}
                    options={[
                        { value: 'PVE', label: 'PvE' },
                        { value: 'PVP', label: 'PvP' },
                    ]}
                    onChange={(next) => setActivity(next === 'PVP' ? 'PVP' : 'PVE')}
                />
            </section>
            <section
                className="movement-summary"
                aria-label="Calculated movement stats"
                aria-describedby="movement-summary-baseline"
            >
                <div className="movement-summary-heading">
                    <strong>Movement stats</strong>
                    <span
                        id="movement-summary-baseline"
                        className="movement-summary-baseline"
                        data-visible={held || Object.keys(active).length > 0 ? true : undefined}
                    >
                        Δ vs no sources
                    </span>
                </div>
                <MovementStats stats={stats} />
            </section>
            {source.Weapons.length > 0 && (
                <section className="movement-weapon" aria-label="Weapon in hand">
                    <label className="movement-weapon-type">
                        <span>Weapon in hand</span>
                        <select
                            value={held ? String(weaponHash) : ''}
                            onChange={({ currentTarget: { value } }) =>
                                chooseWeapon(value === '' ? undefined : Number(value))
                            }
                        >
                            <option value="">None</option>
                            {source.Weapons.map(({ Hash, Name }) => (
                                <option key={Hash} value={Hash}>
                                    {Name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="movement-weapon-handling">
                        <span>Handling</span>
                        <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={100}
                            placeholder="0–100"
                            disabled={!held || !dependsOnHandling(held.entry)}
                            value={handling ?? ''}
                            onChange={({ currentTarget: { value, valueAsNumber } }) => {
                                if (value === '') setHandling(undefined);
                                else if (valueAsNumber >= 0 && valueAsNumber <= 100)
                                    setHandling(valueAsNumber);
                            }}
                        />
                    </label>
                    <p className="movement-weapon-aiming">
                        ADS speed penalty <strong>{aiming ? formatPenalty(aiming) : '—'}</strong>
                    </p>
                </section>
            )}
            <section className="movement-source-selection" aria-label="Active sources">
                <header className="movement-source-heading">
                    <strong>Active sources</strong>
                </header>
                <div className="scroll-pane movement-source-list">
                    {whileHeldWeapon.length > 0 && (
                        <fieldset className="movement-source-group">
                            <legend>While held · weapon (one at a time)</legend>
                            <label className="check movement-source-toggle movement-source-none">
                                <input
                                    type="radio"
                                    name={`${radioName}-held`}
                                    checked={!heldActive}
                                    onChange={() => {
                                        if (!heldActive) return;
                                        if (heldActive.Hash === weaponHash) chooseWeapon(undefined);
                                        else toggle(heldActive, false);
                                    }}
                                />
                                None
                            </label>
                            {whileHeldWeapon.map(sourceRow)}
                        </fieldset>
                    )}
                    {whileHeldConditional.length > 0 && (
                        <fieldset className="movement-source-group">
                            <legend>While holding a matching weapon</legend>
                            {whileHeldConditional.map(sourceRow)}
                        </fieldset>
                    )}
                    {always.length > 0 && (
                        <fieldset className="movement-source-group">
                            <legend>Always · while equipped</legend>
                            {always.map(sourceRow)}
                        </fieldset>
                    )}
                </div>
            </section>
        </aside>
    );
}

/** Value text of a movement stat at display precision (core results stay exact). */
function statValue(stat: MovementStat | undefined, withUnit = true): string {
    if (stat?.value === undefined) return '—';
    if (stat.key === 'mobility') return formatMovementStat(stat.value);
    const unit = withUnit ? ` ${stat.unit}` : '';
    return stat.valueMax !== undefined
        ? `${formatMovementSpeed(stat.value)}–${formatMovementSpeed(stat.valueMax)}${unit}`
        : `${formatMovementSpeed(stat.value)}${unit}`;
}

/**
 * The delta line every value reserves: `≈ 0` or a signed neutral change. When there is nothing to
 * report (no delta, or exactly equal) the slot holds a hidden non-breaking space, so toggling
 * sources never changes row height and the matrix is not filled with `—` glyphs.
 */
function DeltaLine({
    stat,
    withUnit = true,
}: {
    stat: MovementStat | undefined;
    withUnit?: boolean;
}) {
    const formatted =
        stat?.delta === undefined
            ? undefined
            : formatMovementDelta(stat.delta, stat.unit, stat.deltaMax);
    const delta = formatted?.direction === 'zero' ? undefined : formatted;
    if (!delta)
        return (
            <span className="movement-delta" aria-hidden="true">
                {'\u00a0'}
            </span>
        );
    return (
        <span
            className="movement-delta"
            data-delta-direction={delta.direction}
            aria-label={delta.accessibleLabel}
        >
            {delta.arrow && <span aria-hidden="true">{delta.arrow} </span>}
            {withUnit ? delta.text : delta.text.replace(` ${stat!.unit}`, '')}
        </span>
    );
}

/**
 * Mobility and Sprint, the posture × direction speed matrix, then Tap and Hold jump. Every value
 * has a reserved delta line, and caps, notes and errors are visible text in a reserved note line.
 */
function MovementStats({ stats }: { stats: readonly MovementStat[] }) {
    const byKey = new Map(stats.map((stat) => [stat.key, stat]));
    const line = (key: MovementStat['key']) => {
        const stat = byKey.get(key);
        if (!stat) return null;
        return (
            <li
                className="movement-stat"
                data-stat-key={stat.key}
                data-value={stat.value}
                data-value-max={stat.valueMax}
                data-baseline={stat.baseline}
                data-delta={stat.delta}
                key={stat.key}
            >
                <span className="movement-stat-label">{stat.label}</span>
                <strong className="movement-stat-value">{statValue(stat)}</strong>
                <DeltaLine stat={stat} />
            </li>
        );
    };
    const caps = stats.filter(
        (stat) => stat.unit === 'm/s' && stat.value !== undefined && stat.cappedBy,
    );
    const capNotes = [...new Set(caps.map((stat) => stat.cappedBy!))].map(
        (cap) =>
            `Capped by the ${(SPEED_CAP_LABELS[cap] ?? cap).toLowerCase()}: ${caps
                .filter((stat) => stat.cappedBy === cap)
                .map((stat) => stat.label.toLowerCase())
                .join(', ')}.`,
    );
    const notes = stats.flatMap((stat) => (stat.note ? [`${stat.label}: ${stat.note}`] : []));
    const errors = stats.flatMap((stat) => (stat.error ? [`${stat.label}: ${stat.error}`] : []));
    return (
        <>
            <ul className="movement-stats">
                {line('mobility')}
                {line('sprint')}
            </ul>
            <table className="movement-matrix">
                <caption className="sr-only">Speed in m/s by posture and direction</caption>
                <thead>
                    <tr>
                        <th scope="col">
                            <span className="muted">m/s</span>
                        </th>
                        {MOVEMENT_DIRECTIONS.map((direction) => (
                            <th scope="col" key={direction}>
                                {direction}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {MOVEMENT_MATRIX.map((row) => (
                        <tr key={row.posture}>
                            <th scope="row">{row.posture}</th>
                            {MOVEMENT_DIRECTIONS.map((direction) => {
                                const stat = byKey.get(row.cells[direction]);
                                return (
                                    <td
                                        key={direction}
                                        data-stat-key={stat?.key}
                                        data-value={stat?.value}
                                        data-delta={stat?.delta}
                                        data-capped={stat?.cappedBy ? true : undefined}
                                    >
                                        <span className="movement-cell-value">
                                            {statValue(stat, false)}
                                            {stat?.cappedBy && stat.value !== undefined && (
                                                <span className="movement-cap"> cap</span>
                                            )}
                                        </span>
                                        {/* A range needs the room, and the table names its unit. */}
                                        <DeltaLine
                                            stat={stat}
                                            withUnit={stat?.deltaMax === undefined}
                                        />
                                    </td>
                                );
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
            <ul className="movement-stats">
                {line('tapJump')}
                {line('holdJump')}
            </ul>
            <div className="movement-notes" aria-live="polite">
                {errors.map((text) => (
                    <p className="error" role="alert" key={text}>
                        {text}
                    </p>
                ))}
                {capNotes.map((text) => (
                    <p key={text}>{text}</p>
                ))}
                {notes.map((text) => (
                    <p key={text}>{text}</p>
                ))}
            </div>
        </>
    );
}

function formatMovementStat(mobility: number): string {
    return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 6,
        useGrouping: false,
    }).format(mobility);
}
