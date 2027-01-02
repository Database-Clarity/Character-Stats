import type { CSSProperties, Dispatch, ReactNode, RefObject, SetStateAction } from 'react';
import { movementNote, overrideNote, weaponNote, type ItemNote, type NoteOptions } from './changes';
import { MAX_STAT, abilityStats, statNames, type Stat, type StatId } from './data';
import { GameIcon } from './GameIcon';
import { guardianIcons, iconFor } from './icons';
import {
    configureLoadout,
    displayName,
    elements,
    eligibleAbilities,
    equippableMovement,
    equippableOverrides,
    equipMovement,
    equipOverride,
    guardians,
    holdWeapon,
    overrideApplies,
    presets,
    resolveMovement,
    selectedAbility,
    sourceName,
    toggleWeapon,
    weaponPairing,
    weapons,
    type ActiveSource,
    type Element,
    type Loadout,
} from './loadout';
import { useNote } from './Note';
import { StatIcon } from './StatTooltipCard';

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
    /** The texts the notes are written with, including the owner's unsaved ones. */
    noteOptions: NoteOptions;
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
            <StatIcon stat={stat} size={20} />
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

/** What an item does to this loadout: in words, then every value before and after it. */
function ItemNoteView({ note }: { note: ItemNote }) {
    return (
        <>
            <div className="item-note-head">
                <GameIcon icon={note.icon} name={note.name} size={28} />
                <b>{note.name}</b>
            </div>
            {note.text.map((text) => (
                <p key={text}>{text}</p>
            ))}
            {note.idle && <p className="need">{note.idle}</p>}
            {note.sections.map(({ title, columns, rows }) => (
                <table className="item-note-table" key={title}>
                    <thead>
                        <tr>
                            <th scope="col">{title}</th>
                            {columns.length > 0
                                ? columns.map((column) => (
                                      <th scope="col" key={column}>
                                          {column}
                                      </th>
                                  ))
                                : rows[0]?.cells.map((_, index) => <th key={index} />)}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map(({ label, cells }) => (
                            <tr key={label}>
                                <th scope="row">{label}</th>
                                {cells.map((cell, index) => (
                                    <td key={index}>
                                        {cell ? (
                                            <>
                                                {cell.before && (
                                                    <>
                                                        <span>{cell.before}</span>
                                                        <i aria-label="becomes">→</i>
                                                    </>
                                                )}
                                                <b>{cell.after}</b>
                                            </>
                                        ) : (
                                            <span>–</span>
                                        )}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            ))}
        </>
    );
}

/**
 * One thing to equip: a checkbox, its icon and its name. Hovering it, or its info button on a
 * touch screen, shows what it does.
 */
function Option(props: {
    name: string;
    hash: number;
    checked: boolean;
    onChange: (enabled: boolean) => void;
    note: () => ItemNote;
    /** The stats it changes, as icons. */
    stats?: readonly StatId[];
    /** Why it does nothing at the moment. */
    problem?: string | undefined;
    children?: ReactNode;
}) {
    const { name, hash, checked, onChange, note, stats = [], problem, children } = props;
    const { open, setOpen, trigger, id, hover, render } = useNote('beside', 120);
    return (
        <div className="opt" ref={trigger as RefObject<HTMLDivElement>} data-open={open} {...hover}>
            <label>
                <input
                    type="checkbox"
                    checked={checked}
                    aria-describedby={open ? id : undefined}
                    onChange={(event) => onChange(event.target.checked)}
                    onFocus={(event) =>
                        event.currentTarget.matches(':focus-visible') && setOpen(true)
                    }
                    onBlur={() => setOpen(false)}
                />
                <GameIcon icon={iconFor(hash)} name={name} size={24} />
                <span className="opt-text">
                    <span className="opt-name">{name}</span>
                    {problem && <span className="need">{problem}</span>}
                </span>
                {stats.length > 0 && (
                    <span className="opt-stats">
                        {stats.map((stat) => (
                            <StatIcon key={stat} stat={stat} size={18} />
                        ))}
                        <span className="sr-only">{'changes ' + stats.join(', ')}</span>
                    </span>
                )}
            </label>
            {children}
            <button
                type="button"
                className="opt-info"
                aria-label={'What ' + name + ' does'}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                i
            </button>
            {render(
                () => (
                    <ItemNoteView note={note()} />
                ),
                'item-note',
            )}
        </div>
    );
}

/**
 * Every loadout control, inline. Each group is as tall as what it holds, so a subclass with few
 * modifiers leaves no blank rows behind.
 */
export function LoadoutDeck({ loadout, setLoadout, noteOptions }: Props) {
    const { guardian, element } = loadout;
    const overrides = equippableOverrides(guardian, element);
    const sources = equippableMovement(guardian, element);
    const resolved = resolveMovement(loadout);
    /** Changes a source's count, equipping it first: one click, never a disabled control. */
    const setSource = (hash: number, changes: Partial<ActiveSource>) =>
        setLoadout((current) => {
            const equipped = current.movement.some((entry) => entry.hash === hash)
                ? current
                : equipMovement(current, hash, true);
            return {
                ...equipped,
                movement: equipped.movement.map((entry) =>
                    entry.hash === hash ? { ...entry, ...changes } : entry,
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
                        {abilityStats.map((stat) => {
                            const ability = selectedAbility(loadout, stat);
                            return (
                                <label className="field" key={stat}>
                                    <span className="field-name">{stat}</span>
                                    <GameIcon
                                        icon={iconFor(ability.Hash)}
                                        name={ability.Name}
                                        size={20}
                                    />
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
                            );
                        })}
                    </div>
                </div>
                <div className="group">
                    <h2 className="label">Stats</h2>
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
                <div className="group mods">
                    <h2 className="label">Aspects &amp; Exotics</h2>
                    <div className="group-rows">
                        {overrides.length === 0 && (
                            <p className="mods-empty">
                                None for {guardian} {element}.
                            </p>
                        )}
                        {overrides.map(({ stats, override }) => {
                            const equipped = loadout.overrides.includes(override.Hash);
                            const idle =
                                equipped &&
                                !stats.some((stat) => overrideApplies(loadout, stat, override));
                            const abilities = stats.map((stat) =>
                                displayName(selectedAbility(loadout, stat).Name),
                            );
                            return (
                                <Option
                                    key={override.Hash}
                                    name={displayName(override.Name)}
                                    hash={override.Hash}
                                    checked={equipped}
                                    onChange={(enabled) =>
                                        setLoadout((current) =>
                                            equipOverride(current, override.Hash, enabled),
                                        )
                                    }
                                    stats={stats}
                                    problem={
                                        idle ? 'No effect on ' + abilities.join(', ') : undefined
                                    }
                                    note={() => overrideNote(loadout, override.Hash, noteOptions)}
                                />
                            );
                        })}
                    </div>
                </div>
                <div className="group mods">
                    <h2 className="label">Movement</h2>
                    <div className="group-rows">
                        {sources.map((source) => {
                            const active = loadout.movement.find(
                                ({ hash }) => hash === source.Hash,
                            );
                            const state = resolved.find(({ entry }) => entry === source);
                            const { name } = sourceName(source.Name);
                            const stacks = Math.max(
                                ...source.Effects.map(({ Values }) => Values.length),
                            );
                            return (
                                <Option
                                    key={source.Hash}
                                    name={name}
                                    hash={source.PerkHash ?? source.Hash}
                                    checked={active !== undefined}
                                    onChange={(enabled) =>
                                        setLoadout((current) =>
                                            equipMovement(current, source.Hash, enabled),
                                        )
                                    }
                                    problem={state?.needs}
                                    note={() => movementNote(loadout, source, noteOptions)}
                                >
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
                                                        setSource(source.Hash, {
                                                            stacks: index + 1,
                                                        })
                                                    }
                                                >
                                                    {index + 1}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </Option>
                            );
                        })}
                    </div>
                </div>
                <div className="group mods weapons">
                    <h2 className="label">Weapons</h2>
                    <div className="group-rows">
                        {weapons.map((weapon) => {
                            const equipped = loadout.weapons.includes(weapon.hash);
                            const pairing = weaponPairing(loadout, weapon);
                            return (
                                <Option
                                    key={weapon.hash}
                                    name={weapon.name}
                                    hash={weapon.hash}
                                    checked={equipped}
                                    onChange={(enabled) =>
                                        setLoadout((current) =>
                                            toggleWeapon(current, weapon.hash, enabled),
                                        )
                                    }
                                    problem={
                                        equipped && pairing?.inert
                                            ? 'Needs ' + pairing.partner
                                            : undefined
                                    }
                                    note={() => weaponNote(loadout, weapon, noteOptions)}
                                >
                                    {equipped && (
                                        <button
                                            type="button"
                                            className="mini"
                                            aria-pressed={loadout.held === weapon.hash}
                                            aria-label={'Hold ' + weapon.name}
                                            onClick={() =>
                                                setLoadout((current) =>
                                                    holdWeapon(current, weapon.hash),
                                                )
                                            }
                                        >
                                            {loadout.held === weapon.hash ? 'Held' : 'Hold'}
                                        </button>
                                    )}
                                </Option>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
