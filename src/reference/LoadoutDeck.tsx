import type { CSSProperties, Dispatch, ReactNode, SetStateAction } from 'react';
import hunterIcon from '../editor/assets/class-hunter.svg';
import titanIcon from '../editor/assets/class-titan.svg';
import warlockIcon from '../editor/assets/class-warlock.svg';
import { MAX_STAT, abilityStats, statNames, type Stat } from './data';
import {
    MODIFIER_CELLS,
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
    type Element,
    type Loadout,
} from './loadout';
import { StatIcon } from './StatTooltipCard';

const guardianIcons = { Hunter: hunterIcon, Titan: titanIcon, Warlock: warlockIcon };

/** Each subclass's color, as a 2px underline on the pressed subclass button. */
const elementAccents: Record<Element, string> = {
    Arc: '#7aecf3',
    Solar: '#f0631e',
    Void: '#b185df',
    Stasis: '#4d88ff',
    Strand: '#35e366',
    Prismatic: 'linear-gradient(90deg, #7aecf3, #f0631e, #b185df, #4d88ff, #35e366)',
};

interface SegmentedProps<T extends string> {
    label: string;
    options: readonly T[];
    value: T;
    onChange: (value: T) => void;
    render?: (option: T) => ReactNode;
    accent?: (option: T) => string;
    className?: string;
}

export function Segmented<T extends string>(props: SegmentedProps<T>) {
    const { label, options, value, onChange, render, accent, className } = props;
    return (
        <div className={'seg' + (className ? ' ' + className : '')} role="group" aria-label={label}>
            {options.map((option) => (
                <button
                    key={option}
                    type="button"
                    aria-pressed={option === value}
                    onClick={() => onChange(option)}
                    {...(accent ? { style: { '--accent': accent(option) } as CSSProperties } : {})}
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
    const percent = (value / MAX_STAT) * 100;
    return (
        <div className="stat-row">
            <StatIcon stat={stat} size={16} />
            <label htmlFor={'points-' + stat}>{stat}</label>
            {/* The track marks 100, fills white up to it and gold beyond it. */}
            <input
                type="range"
                className="slider"
                min={0}
                max={MAX_STAT}
                value={value}
                aria-label={stat + ' slider'}
                data-enhanced={value > 100}
                style={
                    {
                        '--lo': Math.min(percent, 50) + '%',
                        '--hi': percent + '%',
                    } as CSSProperties
                }
                onChange={(event) => onChange(event.target.valueAsNumber)}
            />
            <input
                id={'points-' + stat}
                type="number"
                inputMode="numeric"
                enterKeyHint="done"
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
    /** Changes a source's count or boost, equipping it first: one click, never a disabled control. */
    const setSource = (hash: number, changes: (active?: ActiveSource) => Partial<ActiveSource>) =>
        setLoadout((current) => {
            const active = current.movement.find((entry) => entry.hash === hash);
            const movement = active
                ? current.movement
                : toggleMovement(current.movement, hash, true);
            return {
                ...current,
                movement: movement.map((entry) =>
                    entry.hash === hash ? { ...entry, ...changes(active) } : entry,
                ),
            };
        });
    return (
        <section className="deck" aria-label="Loadout">
            <div className="presets" role="group" aria-labelledby="presets-label">
                <h2 className="label" id="presets-label">
                    Presets
                </h2>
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
                <div className="group subclass">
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
                                    {/* A mask, so the icon takes the button's text color. */}
                                    <span
                                        className="cls"
                                        aria-hidden
                                        style={
                                            {
                                                '--src': `url("${guardianIcons[option]}")`,
                                            } as CSSProperties
                                        }
                                    />
                                    {option}
                                </>
                            )}
                        />
                        <Segmented
                            label="Subclass"
                            className="wrap"
                            options={elements}
                            value={element}
                            accent={(option) => elementAccents[option]}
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
                <div className="group modifiers">
                    <h2 className="label">
                        Modifiers <small>aspects and Exotics, then movement</small>
                    </h2>
                    {/* One grid of fixed cells, filled in order, so no subclass leaves a gap. */}
                    <div
                        className="group-rows mods"
                        key={guardian + element}
                        style={{ '--cells': MODIFIER_CELLS } as CSSProperties}
                    >
                        {overrides.length === 0 && (
                            <small className="mods-empty">
                                No Clarity overrides for {guardian} {element} yet.
                            </small>
                        )}
                        {overrides.map(({ stat, override }) => {
                            const equipped = loadout.overrides.includes(override.Hash);
                            const idle =
                                equipped && !appliedOverrides(loadout, stat).includes(override);
                            const ability = displayName(selectedAbility(loadout, stat).Name);
                            return (
                                <label className="check" key={override.Hash}>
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
                                    {/* One line of text: its end, the note, is what an ellipsis cuts. */}
                                    <span className="check-text">
                                        <span className="check-name">
                                            {displayName(override.Name)}
                                        </span>{' '}
                                        <small>{idle ? `${stat} · not on ${ability}` : stat}</small>
                                    </span>
                                </label>
                            );
                        })}
                        <h3 className="label mods-caption">
                            Movement <small>feeds hidden Mobility</small>
                        </h3>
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
                                        <span className="check-text">
                                            <span className="check-name">{name}</span>
                                            {item && (
                                                <>
                                                    {' '}
                                                    <small>{item}</small>
                                                </>
                                            )}
                                        </span>
                                        {source.Activation === 'WhileHeld' && (
                                            <small className="check-suffix">held</small>
                                        )}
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
                                                    aria-pressed={
                                                        active !== undefined &&
                                                        (active.stacks ?? 1) === index + 1
                                                    }
                                                    onClick={() =>
                                                        setSource(source.Hash, () => ({
                                                            stacks: index + 1,
                                                        }))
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
                                            aria-pressed={active?.boosted ?? false}
                                            aria-label="Paired weapon equipped"
                                            onClick={() =>
                                                setSource(source.Hash, (current) => ({
                                                    boosted: !current?.boosted,
                                                }))
                                            }
                                        >
                                            Paired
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
