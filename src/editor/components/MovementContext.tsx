import { useEffect, useMemo, useState } from 'react';
import { isRecord, type MovementSource, type MovementSpeedInput } from '../../core';
import { MOVEMENT_FILE } from '../state/paths';
import { structuralFileIssues } from '../state/structuralValidation';
import { HashIdentity } from './ManifestUI';
import { formatMovementSpeed } from './previewData';
import { sentenceCase } from './textFormat';
import {
    calculateMovementStats,
    formatMovementDelta,
    movementStackCount,
    reconcileMovementSources,
    setMovementSourceActive,
    type ActiveMovementSource,
    type ActiveMovementSources,
} from './movementPreview';

export function useMovementScenario() {
    const [classHash, setClassHash] = useState<number>();
    const [activity, setActivity] = useState<MovementSpeedInput['activity']>('PVE');
    const [activeState, setActiveState] = useState<ActiveMovementSources>({});
    return { classHash, setClassHash, activity, setActivity, activeState, setActiveState };
}

type MovementScenario = ReturnType<typeof useMovementScenario>;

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
        !Array.isArray(value.Sources)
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
    const stats = useMemo(
        () => calculateMovementStats(source, classHash, activity, active),
        [source, classHash, activity, active],
    );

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

    return (
        <aside className="context movement-context" aria-label="Movement preview">
            <header className="pane-header">
                <h2>Speed preview</h2>
            </header>
            <section className="movement-settings" aria-label="Global movement settings">
                <label className="inline">
                    Class
                    <select
                        aria-label="Preview class"
                        value={classHash}
                        onChange={(e) => setClassHash(Number(e.target.value))}
                    >
                        {!source.Classes.some((entry) => entry.ClassHash === classHash) && (
                            <option value={classHash}>Choose class</option>
                        )}
                        {source.Classes.map((entry) => (
                            <option key={entry.ClassHash} value={entry.ClassHash}>
                                {entry.Name}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="inline">
                    Activity
                    <select
                        aria-label="Activity"
                        value={activity}
                        onChange={(e) => setActivity(e.target.value === 'PVP' ? 'PVP' : 'PVE')}
                    >
                        <option value="PVE">PvE</option>
                        <option value="PVP">PvP</option>
                    </select>
                </label>
            </section>
            <section
                className="movement-summary"
                aria-label="Calculated movement stats"
                aria-describedby="movement-summary-baseline"
            >
                <div className="movement-summary-heading">
                    <strong>Movement stats</strong>
                    <span id="movement-summary-baseline">Δ vs no sources</span>
                </div>
                <ul className="movement-stats">
                    {stats.map((stat) => {
                        const delta =
                            stat.delta === undefined
                                ? undefined
                                : formatMovementDelta(stat.delta, stat.unit, stat.deltaMax);
                        const displayValue =
                            stat.value === undefined
                                ? 'Unavailable'
                                : stat.key === 'mobility'
                                  ? formatMovementStat(stat.value)
                                  : stat.unit === 'm' && stat.valueMax !== undefined
                                    ? `${formatMovementSpeed(stat.value)}–${formatMovementSpeed(stat.valueMax)} m`
                                    : `${formatMovementSpeed(stat.value)} ${stat.unit}`;
                        return (
                            <li
                                className="movement-stat"
                                data-stat-key={stat.key}
                                data-value={stat.value}
                                data-value-max={stat.valueMax}
                                data-baseline={stat.baseline}
                                data-delta={stat.delta}
                                title={stat.note}
                                key={stat.key}
                            >
                                <span className="movement-stat-label">{stat.label}</span>
                                <span className="movement-stat-value">
                                    <strong>{displayValue}</strong>
                                </span>
                                <span className="movement-stat-cap" title={stat.cappedBy}>
                                    {stat.unit === 'm/s' &&
                                    stat.value !== undefined &&
                                    stat.cappedBy
                                        ? `Capped: ${stat.cappedBy.replace('SpeedCap', '')}`
                                        : ''}
                                </span>
                                {delta && (
                                    <span
                                        className={`movement-delta movement-delta--${delta.direction}`}
                                        data-delta-direction={delta.direction}
                                        aria-label={delta.accessibleLabel}
                                    >
                                        <span aria-hidden="true">{delta.arrow}</span> {delta.text}
                                    </span>
                                )}
                                {stat.note && (
                                    <small className="muted movement-stat-note">{stat.note}</small>
                                )}
                                {stat.error && (
                                    <small className="movement-stat-error" role="alert">
                                        {stat.error}
                                    </small>
                                )}
                            </li>
                        );
                    })}
                </ul>
            </section>
            <section className="movement-source-selection" aria-label="Active sources">
                <header className="movement-source-heading">
                    <strong>Active sources</strong>
                </header>
                <p className="help">
                    Select equipped or held sources. Another "While held" choice replaces the
                    current one; uncheck it to clear it. "Always" sources stay selected.
                </p>
                <div className="scroll-pane movement-source-list">
                    {source.Sources.map((entry) => {
                        const state = active[entry.Hash];
                        return (
                            <div className="movement-source" key={entry.Hash}>
                                <label className="check">
                                    <input
                                        type="checkbox"
                                        aria-label={`Activate ${entry.Name}`}
                                        checked={!!state}
                                        onChange={(e) => {
                                            const enabled = e.currentTarget.checked;
                                            setActiveState((current) =>
                                                setMovementSourceActive(
                                                    current,
                                                    source.Sources,
                                                    entry.Hash,
                                                    enabled,
                                                ),
                                            );
                                        }}
                                    />
                                    <HashIdentity
                                        hash={entry.Hash}
                                        name={entry.Name}
                                        table={entry.RefType}
                                        compact
                                    />
                                </label>
                                <small className="muted">
                                    {entry.RequiredPieces === undefined
                                        ? sentenceCase(entry.Activation)
                                        : `${entry.RequiredPieces} pieces required`}
                                </small>
                                {state && (
                                    <div className="movement-source-controls">
                                        {entry.RequiredPieces !== undefined && (
                                            <label className="inline">
                                                Equipped pieces
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    value={state.equippedPieces ?? 0}
                                                    onChange={(event) => {
                                                        const pieces =
                                                            event.currentTarget.valueAsNumber;
                                                        if (
                                                            Number.isSafeInteger(pieces) &&
                                                            pieces >= 0
                                                        )
                                                            update(entry.Hash, {
                                                                equippedPieces: pieces,
                                                            });
                                                    }}
                                                />
                                            </label>
                                        )}
                                        {movementStackCount(entry, state.boosted) > 1 && (
                                            <div className="movement-stack-control">
                                                <span>Stacks</span>
                                                <div
                                                    className="movement-stack-options"
                                                    role="group"
                                                    aria-label={`${entry.Name} stacks`}
                                                >
                                                    {Array.from(
                                                        {
                                                            length: movementStackCount(
                                                                entry,
                                                                state.boosted,
                                                            ),
                                                        },
                                                        (_, index) => index + 1,
                                                    ).map((stacks) => (
                                                        <button
                                                            key={stacks}
                                                            type="button"
                                                            aria-label={`${entry.Name}, ${stacks} stack${stacks === 1 ? '' : 's'}`}
                                                            aria-pressed={state.stacks === stacks}
                                                            onClick={() =>
                                                                update(entry.Hash, { stacks })
                                                            }
                                                        >
                                                            {stacks}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {!!entry.BoostRequiresAll?.length && (
                                            <label
                                                className="check"
                                                title={`Requires all: ${entry.BoostRequiresAll.join(', ')}`}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={state.boosted}
                                                    onChange={(e) =>
                                                        update(entry.Hash, {
                                                            boosted: e.target.checked,
                                                        })
                                                    }
                                                />
                                                Boosted
                                            </label>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </section>
        </aside>
    );
}

function formatMovementStat(mobility: number): string {
    return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 6,
        useGrouping: false,
    }).format(mobility);
}
