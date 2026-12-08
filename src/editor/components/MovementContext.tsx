import { useEffect, useMemo, useState } from 'react';
import { isRecord, type MovementSource, type MovementSpeedInput } from '../../core';
import { MOVEMENT_FILE } from '../state/paths';
import { structuralFileIssues } from '../state/structuralValidation';
import { HashIdentity } from './ManifestUI';
import { formatMovementSpeed } from './previewData';
import { sentenceCase } from './textFormat';
import { Segmented } from './Segmented';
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

/**
 * The one-line Speed preview result shown in the editor header below 1024px, where the preview
 * itself opens as a sheet. It reads the shared scenario, so it matches the open preview.
 */
export function movementSummaryText(value: unknown, scenario: MovementScenario): string {
    if (
        structuralFileIssues(MOVEMENT_FILE, value).some((issue) => issue.severity === 'error') ||
        !isRecord(value) ||
        !Array.isArray(value.Classes) ||
        !Array.isArray(value.Sources)
    )
        return 'Speed preview paused: fix Movement errors';
    const source = value as unknown as MovementSource;
    const classHash = scenario.classHash ?? source.Classes[0]?.ClassHash ?? 0;
    const active = reconcileMovementSources(scenario.activeState, source.Sources);
    const stats = calculateMovementStats(source, classHash, scenario.activity, active);
    const mobility = stats.find((stat) => stat.key === 'mobility')?.value;
    const walk = stats.find((stat) => stat.key === 'walk')?.value;
    const className =
        source.Classes.find((entry) => entry.ClassHash === classHash)?.Name ?? 'Class';
    const sources = Object.keys(active).length;
    return [
        className,
        scenario.activity === 'PVP' ? 'PvP' : 'PvE',
        mobility === undefined ? undefined : `Mobility ${formatMovementStat(mobility)}`,
        walk === undefined ? undefined : `Walk ${formatMovementSpeed(walk)} m/s`,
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
                        const stackCount = movementStackCount(entry, state?.boosted ?? false);
                        return (
                            <div
                                className="movement-source"
                                data-active={state ? true : undefined}
                                key={entry.Hash}
                            >
                                <label className="check movement-source-toggle">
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
                                {/* Fixed control slots: rendered for every source and disabled
                                    until it is active, so ticking a source never grows its row. */}
                                <div className="movement-source-controls">
                                    <small className="muted movement-source-activation">
                                        {entry.RequiredPieces === undefined
                                            ? sentenceCase(entry.Activation)
                                            : `${entry.RequiredPieces} pieces required`}
                                    </small>
                                    {entry.RequiredPieces !== undefined && (
                                        <label className="inline movement-pieces">
                                            Pieces
                                            <input
                                                type="number"
                                                inputMode="numeric"
                                                aria-label={`${entry.Name} equipped pieces`}
                                                min={0}
                                                step={1}
                                                disabled={!state}
                                                value={state?.equippedPieces ?? 0}
                                                onChange={(event) => {
                                                    const pieces =
                                                        event.currentTarget.valueAsNumber;
                                                    if (Number.isSafeInteger(pieces) && pieces >= 0)
                                                        update(entry.Hash, {
                                                            equippedPieces: pieces,
                                                        });
                                                }}
                                            />
                                        </label>
                                    )}
                                    {stackCount > 1 && (
                                        <div
                                            className="movement-stack-options"
                                            role="group"
                                            aria-label={`${entry.Name} stacks`}
                                        >
                                            <span aria-hidden="true">Stacks</span>
                                            {Array.from(
                                                { length: stackCount },
                                                (_, index) => index + 1,
                                            ).map((stacks) => (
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
                                            ))}
                                        </div>
                                    )}
                                    {!!entry.BoostRequiresAll?.length && (
                                        <label className="check movement-boosted">
                                            <input
                                                type="checkbox"
                                                disabled={!state}
                                                aria-describedby={`boost-${entry.Hash}`}
                                                checked={state?.boosted ?? false}
                                                onChange={(e) =>
                                                    update(entry.Hash, {
                                                        boosted: e.target.checked,
                                                    })
                                                }
                                            />
                                            Boosted
                                            <span className="sr-only" id={`boost-${entry.Hash}`}>
                                                Requires all: {entry.BoostRequiresAll.join(', ')}
                                            </span>
                                        </label>
                                    )}
                                </div>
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
