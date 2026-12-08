import type { CSSProperties, Dispatch, ReactNode, SetStateAction } from 'react';
import { MAX_STAT, abilityStats, statNames, type Stat } from './data';
import { GameIcon } from './GameIcon';
import { guardianIcons, iconFor } from './icons';
import {
    configureLoadout,
    displayName,
    elements,
    eligibleAbilities,
    equippableMovement,
    equippableOverrides,
    guardians,
    heldRequirement,
    holdWeapon,
    overrideApplies,
    presets,
    resolveMovement,
    selectedAbility,
    sourceName,
    toggleMovement,
    toggleWeapon,
    weaponPairing,
    weaponType,
    weapons,
    type ActiveSource,
    type Element,
    type Loadout,
} from './loadout';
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

/** A note after an item's name. `need` is what it waits for; `met` is what completed it. */
interface Status {
    text: string;
    kind?: 'need' | 'met';
}

/** One row of a modifier group: a checkbox, the item's icon, its name, and what to know. */
function Option(props: {
    name: string;
    hash: number;
    checked: boolean;
    onChange: (enabled: boolean) => void;
    notes: Status[];
    children?: ReactNode;
}) {
    const { name, hash, checked, onChange, notes, children } = props;
    return (
        <div className="opt">
            <label>
                <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => onChange(event.target.checked)}
                />
                <GameIcon icon={iconFor(hash)} name={name} size={20} />
                <span className="opt-text">
                    <span className="opt-name">{name}</span>
                    {notes.map(({ text, kind }, index) => (
                        <small key={text} className={kind}>
                            {text}
                            {index < notes.length - 1 && ' ·'}
                        </small>
                    ))}
                </span>
            </label>
            {children}
        </div>
    );
}

/**
 * Every loadout control, inline. Each group is as tall as what it holds, so a subclass with few
 * modifiers leaves no blank rows behind.
 */
export function LoadoutDeck({ loadout, setLoadout }: Props) {
    const { guardian, element } = loadout;
    const overrides = equippableOverrides(guardian, element);
    const sources = equippableMovement(guardian, element);
    const resolved = resolveMovement(loadout);
    /** Changes a source's count, equipping it first: one click, never a disabled control. */
    const setSource = (hash: number, changes: Partial<ActiveSource>) =>
        setLoadout((current) => {
            const movement = current.movement.some((entry) => entry.hash === hash)
                ? current.movement
                : toggleMovement(current.movement, hash, true);
            return {
                ...current,
                movement: movement.map((entry) =>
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
                <div className="group mods">
                    <h2 className="label">
                        Aspects &amp; Exotics <small>change an ability</small>
                    </h2>
                    <div className="group-rows">
                        {overrides.length === 0 && (
                            <small className="mods-empty">
                                No Clarity overrides for {guardian} {element} yet.
                            </small>
                        )}
                        {overrides.map(({ stat, override }) => {
                            const equipped = loadout.overrides.includes(override.Hash);
                            const idle = equipped && !overrideApplies(loadout, stat, override);
                            const ability = displayName(selectedAbility(loadout, stat).Name);
                            return (
                                <Option
                                    key={stat + override.Hash}
                                    name={displayName(override.Name)}
                                    hash={override.Hash}
                                    checked={equipped}
                                    onChange={(enabled) =>
                                        setLoadout((current) => ({
                                            ...current,
                                            overrides: enabled
                                                ? [...current.overrides, override.Hash]
                                                : current.overrides.filter(
                                                      (hash) => hash !== override.Hash,
                                                  ),
                                        }))
                                    }
                                    notes={[
                                        { text: stat },
                                        ...(idle
                                            ? [{ text: 'not on ' + ability, kind: 'need' as const }]
                                            : []),
                                    ]}
                                />
                            );
                        })}
                    </div>
                </div>
                <div className="group mods">
                    <h2 className="label">
                        Movement <small>feeds hidden Mobility</small>
                    </h2>
                    <div className="group-rows">
                        {sources.map((source) => {
                            const active = loadout.movement.find(
                                ({ hash }) => hash === source.Hash,
                            );
                            const state = resolved.find(({ entry }) => entry === source);
                            const { name, item } = sourceName(source.Name);
                            const requirement = heldRequirement(source);
                            const partner = state?.items[1];
                            const stacks = Math.max(
                                ...source.Effects.map(({ Values }) => Values.length),
                            );
                            // Armor that needs a weapon readied says which, then whether it has it.
                            const status: Status[] = state?.needs
                                ? [{ text: state.needs, kind: 'need' }]
                                : partner
                                  ? [{ text: 'Active with ' + partner.name, kind: 'met' }]
                                  : requirement
                                    ? [{ text: 'while holding a ' + requirement }]
                                    : [];
                            return (
                                <Option
                                    key={source.Hash}
                                    name={name}
                                    hash={source.PerkHash ?? source.Hash}
                                    checked={active !== undefined}
                                    onChange={(enabled) =>
                                        setLoadout((current) => ({
                                            ...current,
                                            movement: toggleMovement(
                                                current.movement,
                                                source.Hash,
                                                enabled,
                                            ),
                                        }))
                                    }
                                    notes={[...(item ? [{ text: item }] : []), ...status]}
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
                    <h2 className="label">
                        Weapons <small>one per slot · the held one counts</small>
                    </h2>
                    <div className="group-rows">
                        {weapons.map((weapon) => {
                            const equipped = loadout.weapons.includes(weapon.hash);
                            const pairing = weaponPairing(loadout, weapon);
                            // A paired perk finds its partner by itself: nothing to tick.
                            const status: Status[] = !pairing
                                ? []
                                : pairing.paired
                                  ? [
                                        {
                                            text:
                                                (equipped ? 'Paired with ' : 'Pairs with ') +
                                                pairing.partner,
                                            ...(equipped ? { kind: 'met' as const } : {}),
                                        },
                                    ]
                                  : pairing.inert
                                    ? [{ text: 'Needs ' + pairing.partner, kind: 'need' }]
                                    : [{ text: 'Stronger with ' + pairing.partner }];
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
                                    notes={[
                                        { text: weapon.slot + ' ' + weaponType(weapon) },
                                        { text: weapon.ammoType },
                                        ...status,
                                    ]}
                                >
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
                                        Held
                                    </button>
                                </Option>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
}
