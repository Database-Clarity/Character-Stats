import type { Dispatch, ReactNode, SetStateAction } from 'react';
import hunterIcon from '../editor/assets/class-hunter.svg';
import titanIcon from '../editor/assets/class-titan.svg';
import warlockIcon from '../editor/assets/class-warlock.svg';
import { MAX_STAT, abilityStats, statNames, type Stat } from './data';
import {
    appliedOverrides,
    configureLoadout,
    displayName,
    elements,
    eligibleAbilities,
    equippableMovement,
    equippableOverrides,
    guardians,
    presets,
    selectedAbility,
    sourceName,
    toggleMovement,
    type ActiveSource,
    type Loadout,
} from './loadout';
import { StatIcon } from './StatTooltipCard';

const guardianIcons = { Hunter: hunterIcon, Titan: titanIcon, Warlock: warlockIcon };

interface SegmentedProps<T extends string> {
    label: string;
    options: readonly T[];
    value: T;
    onChange: (value: T) => void;
    render?: (option: T) => ReactNode;
}

export function Segmented<T extends string>(props: SegmentedProps<T>) {
    const { label, options, value, onChange, render } = props;
    return (
        <div className="seg" role="group" aria-label={label}>
            {options.map((option) => (
                <button
                    key={option}
                    type="button"
                    aria-pressed={option === value}
                    onClick={() => onChange(option)}
                >
                    {render ? render(option) : option}
                </button>
            ))}
        </div>
    );
}

interface Props {
    loadout: Loadout;
    setLoadout: Dispatch<SetStateAction<Loadout>>;
}

function StatInput({
    stat,
    value,
    onChange,
}: {
    stat: Stat;
    value: number;
    onChange: (value: number) => void;
}) {
    return (
        <div className="stat-row">
            <StatIcon stat={stat} size={16} />
            <label htmlFor={'points-' + stat}>{stat}</label>
            <input
                type="range"
                min={0}
                max={MAX_STAT}
                value={value}
                aria-label={stat + ' slider'}
                onChange={(event) => onChange(event.target.valueAsNumber)}
            />
            <input
                id={'points-' + stat}
                type="number"
                inputMode="numeric"
                min={0}
                max={MAX_STAT}
                value={value}
                className={value > 100 ? 'gold' : undefined}
                onChange={(event) => {
                    const next = event.target.valueAsNumber;
                    if (Number.isFinite(next))
                        onChange(Math.min(MAX_STAT, Math.max(0, Math.trunc(next))));
                }}
                // A cleared field keeps the last value instead of becoming a stat of its own.
                onBlur={(event) => {
                    event.target.value = String(value);
                }}
            />
        </div>
    );
}

/** Every loadout control inline at a fixed size, so no change moves anything around it. */
export function LoadoutDeck({ loadout, setLoadout }: Props) {
    const { guardian, element } = loadout;
    const overrides = equippableOverrides(guardian, element);
    const sources = equippableMovement(guardian, element);
    const updateSource = (hash: number, changes: Partial<ActiveSource>) =>
        setLoadout((current) => ({
            ...current,
            movement: current.movement.map((entry) =>
                entry.hash === hash ? { ...entry, ...changes } : entry,
            ),
        }));
    return (
        <section className="deck" aria-label="Loadout">
            <div className="presets" role="group" aria-label="Preset loadouts">
                <h2 className="label">Presets</h2>
                {presets.map((preset) => (
                    <button
                        key={preset.name}
                        type="button"
                        aria-pressed={loadout === preset.loadout}
                        onClick={() => setLoadout(preset.loadout)}
                    >
                        {preset.name}
                    </button>
                ))}
            </div>
            <div className="deck-groups">
                <div className="group">
                    <h2 className="label">Subclass</h2>
                    <div className="group-rows">
                        <Segmented
                            label="Class"
                            options={guardians}
                            value={guardian}
                            onChange={(next) =>
                                setLoadout((current) =>
                                    configureLoadout(current, next, current.element),
                                )
                            }
                            render={(option) => (
                                <>
                                    <img
                                        src={guardianIcons[option]}
                                        width={14}
                                        height={14}
                                        alt=""
                                    />
                                    {option}
                                </>
                            )}
                        />
                        <Segmented
                            label="Subclass"
                            options={elements}
                            value={element}
                            onChange={(next) =>
                                setLoadout((current) =>
                                    configureLoadout(current, current.guardian, next),
                                )
                            }
                        />
                        {abilityStats.map((stat) => (
                            <label className="field" key={stat}>
                                <span>{stat}</span>
                                <select
                                    value={loadout.equipped[stat]}
                                    onChange={(event) => {
                                        const hash = Number(event.target.value);
                                        setLoadout((current) => ({
                                            ...current,
                                            equipped: { ...current.equipped, [stat]: hash },
                                        }));
                                    }}
                                >
                                    {eligibleAbilities(stat, guardian, element).map(
                                        ({ Hash, Name }) => (
                                            <option key={Hash} value={Hash}>
                                                {displayName(Name)}
                                            </option>
                                        ),
                                    )}
                                </select>
                            </label>
                        ))}
                    </div>
                </div>
                <div className="group">
                    <h2 className="label">
                        Stats <small>0–100 base · 101–200 enhanced</small>
                    </h2>
                    <div className="group-rows">
                        {statNames.map((stat) => (
                            <StatInput
                                key={stat}
                                stat={stat}
                                value={loadout.points[stat]}
                                onChange={(value) =>
                                    setLoadout((current) => ({
                                        ...current,
                                        points: { ...current.points, [stat]: value },
                                    }))
                                }
                            />
                        ))}
                    </div>
                </div>
                <div className="group">
                    <h2 className="label">Aspects &amp; Exotics</h2>
                    <div className="group-rows" key={guardian + element}>
                        {overrides.length === 0 && (
                            <small>None change cooldowns on this subclass.</small>
                        )}
                        {overrides.map(({ stat, override }) => {
                            const equipped = loadout.overrides.includes(override.Hash);
                            const idle =
                                equipped && !appliedOverrides(loadout, stat).includes(override);
                            return (
                                <label
                                    className="check"
                                    key={override.Hash}
                                    title={
                                        idle
                                            ? 'No rule matches ' +
                                              displayName(selectedAbility(loadout, stat).Name)
                                            : undefined
                                    }
                                >
                                    <input
                                        type="checkbox"
                                        checked={equipped}
                                        onChange={(event) => {
                                            const enabled = event.target.checked;
                                            setLoadout((current) => ({
                                                ...current,
                                                overrides: enabled
                                                    ? [...current.overrides, override.Hash]
                                                    : current.overrides.filter(
                                                          (hash) => hash !== override.Hash,
                                                      ),
                                            }));
                                        }}
                                    />
                                    <span className="check-name">{displayName(override.Name)}</span>
                                    <small>{idle ? stat + ' · no effect' : stat}</small>
                                </label>
                            );
                        })}
                    </div>
                </div>
                <div className="group">
                    <h2 className="label">
                        Movement <small>feeds hidden Mobility</small>
                    </h2>
                    <div className="group-rows sources" key={guardian + element}>
                        {sources.map((source) => {
                            const active = loadout.movement.find(
                                ({ hash }) => hash === source.Hash,
                            );
                            const { name, item } = sourceName(source.Name);
                            const stacks = Math.max(
                                ...source.Effects.map(({ Values }) => Values.length),
                            );
                            return (
                                <div className="source" key={source.Hash}>
                                    <label className="check">
                                        <input
                                            type="checkbox"
                                            checked={active !== undefined}
                                            onChange={(event) => {
                                                const enabled = event.target.checked;
                                                setLoadout((current) => ({
                                                    ...current,
                                                    movement: toggleMovement(
                                                        current.movement,
                                                        source.Hash,
                                                        enabled,
                                                    ),
                                                }));
                                            }}
                                        />
                                        <span className="check-name">{name}</span>
                                        <small>
                                            {[item, source.Activation === 'WhileHeld' && 'held']
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </small>
                                    </label>
                                    {stacks > 1 && (
                                        <div
                                            className="seg mini"
                                            role="group"
                                            aria-label={name + ' count'}
                                        >
                                            {Array.from({ length: stacks }, (_, index) => (
                                                <button
                                                    key={index}
                                                    type="button"
                                                    disabled={!active}
                                                    aria-pressed={
                                                        (active?.stacks ?? 1) === index + 1
                                                    }
                                                    onClick={() =>
                                                        updateSource(source.Hash, {
                                                            stacks: index + 1,
                                                        })
                                                    }
                                                >
                                                    {index + 1}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                    {!!source.BoostRequiresAll?.length && (
                                        <button
                                            type="button"
                                            className="mini"
                                            disabled={!active}
                                            aria-pressed={active?.boosted ?? false}
                                            title="Every BoostRequiresAll item is equipped"
                                            onClick={() =>
                                                updateSource(source.Hash, {
                                                    boosted: !active?.boosted,
                                                })
                                            }
                                        >
                                            Boost
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
