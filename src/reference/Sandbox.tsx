import type { Dispatch, SetStateAction } from 'react';
import hunterIcon from '../editor/assets/class-hunter.svg';
import titanIcon from '../editor/assets/class-titan.svg';
import warlockIcon from '../editor/assets/class-warlock.svg';
import { resolveLocale } from '../core/locale';
import { abilityStats, locale, milestones, statNames, type Stat } from './data';
import {
    configureLoadout,
    elements,
    eligibleAbilities,
    eligibleMovement,
    eligibleOverrides,
    guardians,
    reconcileOverrides,
    selectMovement,
    type Element,
    type Loadout,
} from './loadout';

export const guardianIcons = { Hunter: hunterIcon, Titan: titanIcon, Warlock: warlockIcon };
export const activityName = { PVE: 'PvE', PVP: 'PvP' };

interface Props {
    loadout: Loadout;
    setLoadout: Dispatch<SetStateAction<Loadout>>;
    onPoints: (stat: Stat, value: number) => void;
}

export function Sandbox({ loadout, setLoadout, onPoints }: Props) {
    const { guardian, element, activity, points } = loadout;
    const movementOptions = eligibleMovement(guardian, element);
    const overrideOptions = abilityStats.flatMap((stat) =>
        eligibleOverrides(loadout, stat).map((override) => ({ ...override, stat })),
    );
    return (
        <aside className="panel sandbox" id="sandbox" aria-labelledby="sandbox-title" tabIndex={-1}>
            <header className="panel-heading">
                <h2 id="sandbox-title">Loadout sandbox</h2>
                <p>Changes update every pattern.</p>
            </header>
            <div className="sandbox-body">
                <fieldset>
                    <legend>Guardian class</legend>
                    <div className="segment class-picker">
                        {guardians.map((name) => (
                            <button
                                key={name}
                                type="button"
                                aria-pressed={guardian === name}
                                onClick={() =>
                                    setLoadout((current) =>
                                        configureLoadout(current, name, current.element),
                                    )
                                }
                            >
                                <img src={guardianIcons[name]} alt="" />
                                {name}
                            </button>
                        ))}
                    </div>
                </fieldset>
                <div className="sandbox-row">
                    <label className="select-label">
                        Subclass
                        <select
                            value={element}
                            onChange={(event) => {
                                const nextElement = event.target.value as Element;
                                setLoadout((current) =>
                                    configureLoadout(current, current.guardian, nextElement),
                                );
                            }}
                        >
                            {elements.map((option) => (
                                <option key={option}>{option}</option>
                            ))}
                        </select>
                    </label>
                    <fieldset>
                        <legend>Activity</legend>
                        <div className="segment activity-picker">
                            {(['PVE', 'PVP'] as const).map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    aria-pressed={activity === mode}
                                    onClick={() =>
                                        setLoadout((current) => ({ ...current, activity: mode }))
                                    }
                                >
                                    {activityName[mode]}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                </div>
                <fieldset className="stat-controls">
                    <legend>Character stats</legend>
                    <div className="range-key" aria-hidden="true">
                        <span>Base 0–100</span>
                        <span>Enhanced 101–200</span>
                    </div>
                    {statNames.map((stat) => (
                        <div key={stat} className="stat-control">
                            <label htmlFor={'points-' + stat}>{stat}</label>
                            <output
                                className={points[stat] > 100 ? 'enhanced' : ''}
                                htmlFor={'points-' + stat}
                            >
                                {points[stat]}
                            </output>
                            <input
                                id={'points-' + stat}
                                type="range"
                                min="0"
                                max="200"
                                step="1"
                                value={points[stat]}
                                className={points[stat] > 100 ? 'enhanced' : ''}
                                onChange={(event) => onPoints(stat, event.target.valueAsNumber)}
                            />
                            <div
                                className="quick-points"
                                role="group"
                                aria-label={stat + ' quick values'}
                            >
                                {milestones.map((value) => (
                                    <button
                                        key={value}
                                        aria-pressed={points[stat] === value}
                                        type="button"
                                        onClick={() => onPoints(stat, value)}
                                    >
                                        {value}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                </fieldset>
                <fieldset className="ability-selects">
                    <legend>Equipped abilities</legend>
                    {abilityStats.map((stat) => (
                        <label className="select-label" key={stat}>
                            {stat === 'Class' ? 'Class Ability' : stat}
                            <select
                                value={loadout.equipped[stat]}
                                onChange={(event) => {
                                    const name = event.target.value;
                                    setLoadout((current) =>
                                        reconcileOverrides(
                                            {
                                                ...current,
                                                equipped: { ...current.equipped, [stat]: name },
                                            },
                                            current,
                                        ),
                                    );
                                }}
                            >
                                {eligibleAbilities(stat, guardian, element).map(
                                    ({ Hash, Name }) => (
                                        <option key={Hash} value={Name}>
                                            {Name.replace(
                                                / - (Arc|Solar|Void|Stasis|Strand|Prismatic)$/,
                                                '',
                                            )}
                                        </option>
                                    ),
                                )}
                            </select>
                        </label>
                    ))}
                </fieldset>
                <details className="control-details">
                    <summary>
                        Passive overrides <span>{loadout.overrides.length} active</span>
                    </summary>
                    {overrideOptions.length === 0 && <p>No overrides match these abilities.</p>}
                    {overrideOptions.map(({ Hash, Name, stat }) => (
                        <label className="checkbox" key={stat + Hash}>
                            <input
                                type="checkbox"
                                checked={loadout.overrides.includes(Hash)}
                                onChange={(event) => {
                                    const enabled = event.target.checked;
                                    setLoadout((current) => ({
                                        ...current,
                                        overrides: enabled
                                            ? [...current.overrides, Hash]
                                            : current.overrides.filter((hash) => hash !== Hash),
                                    }));
                                }}
                            />
                            <span>
                                {Name}
                                <small>{stat}</small>
                            </span>
                        </label>
                    ))}
                </details>
                <details className="control-details">
                    <summary>
                        Movement sources <span>{loadout.movement.length} active</span>
                    </summary>
                    {(['Always', 'WhileHeld'] as const).map((activation) => (
                        <fieldset key={activation} className="movement-options">
                            <legend>
                                {activation === 'Always' ? 'While equipped' : 'While held'}
                            </legend>
                            {movementOptions
                                .filter((source) => source.Activation === activation)
                                .map((source) => {
                                    const active = loadout.movement.find(
                                        ({ hash }) => hash === source.Hash,
                                    );
                                    const stackCount = Math.max(
                                        ...source.Effects.map(({ Values }) => Values.length),
                                    );
                                    const description = resolveLocale(
                                        locale,
                                        'Movement.Sources.' + source.Hash + '.Description',
                                    );
                                    const updateMovement = (changes: {
                                        stacks?: number;
                                        boosted?: boolean;
                                        equippedPieces?: number;
                                    }) =>
                                        setLoadout((current) => ({
                                            ...current,
                                            movement: current.movement.map((entry) =>
                                                entry.hash === source.Hash
                                                    ? { ...entry, ...changes }
                                                    : entry,
                                            ),
                                        }));
                                    return (
                                        <div key={source.Hash} className="movement-option">
                                            <label className="checkbox">
                                                <input
                                                    type="checkbox"
                                                    checked={active !== undefined}
                                                    onChange={(event) => {
                                                        const enabled = event.target.checked;
                                                        setLoadout((current) => ({
                                                            ...current,
                                                            movement: selectMovement(
                                                                current.movement,
                                                                source.Hash,
                                                                enabled,
                                                            ),
                                                        }));
                                                    }}
                                                />
                                                <span>{source.Name}</span>
                                            </label>
                                            {active && (
                                                <div className="movement-options-extra">
                                                    {description && <p>{description}</p>}
                                                    {source.RequiredPieces !== undefined && (
                                                        <label className="select-label">
                                                            Equipped set pieces
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                step={1}
                                                                value={active.equippedPieces ?? 0}
                                                                onChange={(event) => {
                                                                    const pieces =
                                                                        event.currentTarget
                                                                            .valueAsNumber;
                                                                    if (
                                                                        Number.isSafeInteger(
                                                                            pieces,
                                                                        ) &&
                                                                        pieces >= 0
                                                                    )
                                                                        updateMovement({
                                                                            equippedPieces: pieces,
                                                                        });
                                                                }}
                                                            />
                                                        </label>
                                                    )}
                                                    {stackCount > 1 && (
                                                        <label className="select-label">
                                                            {source.Name} stacks
                                                            <select
                                                                value={active.stacks ?? 1}
                                                                onChange={(event) =>
                                                                    updateMovement({
                                                                        stacks: Number(
                                                                            event.target.value,
                                                                        ),
                                                                    })
                                                                }
                                                            >
                                                                {Array.from(
                                                                    { length: stackCount },
                                                                    (_, index) => (
                                                                        <option key={index}>
                                                                            {index + 1}
                                                                        </option>
                                                                    ),
                                                                )}
                                                            </select>
                                                        </label>
                                                    )}
                                                    {!!source.BoostRequiresAll?.length && (
                                                        <label className="checkbox">
                                                            <input
                                                                type="checkbox"
                                                                checked={active.boosted ?? false}
                                                                onChange={(event) =>
                                                                    updateMovement({
                                                                        boosted:
                                                                            event.target.checked,
                                                                    })
                                                                }
                                                            />
                                                            Boosted · MIDA Multi-Tool equipped
                                                        </label>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                        </fieldset>
                    ))}
                </details>
            </div>
        </aside>
    );
}
