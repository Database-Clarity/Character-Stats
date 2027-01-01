import { useId, useMemo, useState } from 'react';
import { contextSelectorFields, subclassOptions } from './selectorOptions';
import { Segmented } from './Segmented';
import {
    effectiveCooldown,
    isRecord,
    isAbilityRole,
    type ActivityMode,
    type Ability,
    type SuperAbility,
    type Override,
    type SuperOverride,
    type RuleContext,
    type EntitySpec,
    type StatSource,
} from '../../core';
import { structuralStatIssues } from '../state/structuralValidation';
import { entityRowKey, entityRowKeys } from '../state/editing';
import { Collapse, StatControl } from './EditorPrimitives';
import { HashIdentity } from './ManifestUI';
import { MemberDetailIcon } from './MemberDetailIcon';
import {
    isPreviewAbility,
    isPreviewOverride,
    previewCollections,
    previewEntityIssue,
    formatDelta,
} from './previewData';

/** Preview settings shared by the docked panel, its sheet and the one-line header summary. */
/** Cooldown Δ at the precision of the seconds beside it (up to 3 decimals), neutral in colour. */
function cooldownDelta(delta: number) {
    const formatted = formatDelta(delta, 3, { trim: true, baseline: 'the base cooldown' });
    return <span aria-label={formatted.accessibleLabel}>{formatted.text}</span>;
}

export function useCooldownContextState() {
    const [statValue, setStatValue] = useState(100);
    const [activity, setActivity] = useState<ActivityMode>('PVE');
    const [selectorValues, setSelectorValues] = useState<Readonly<Record<string, string>>>({});
    return {
        statValue,
        setStatValue,
        activity,
        setActivity,
        selectorValues,
        setSelectorValue: (itemRef: string, value: string) =>
            setSelectorValues((current) => ({ ...current, [itemRef]: value })),
    };
}
export type CooldownContextState = ReturnType<typeof useCooldownContextState>;

/** Rule-context key for each selector `itemRef` the preview can set. */
const ruleContextKeys: Partial<Record<string, keyof RuleContext>> = {
    subclass: 'subclassHash',
    super: 'superHash',
};

interface CooldownPreviewInput {
    source: StatSource;
    collection: string;
    selected: Record<string, unknown> | undefined;
    groupMembers?: readonly Record<string, unknown>[] | undefined;
    state: Pick<CooldownContextState, 'statValue' | 'activity' | 'selectorValues'>;
}

/** One-line result for the editor header below 1024px, where the panel opens as a sheet. */
export function cooldownSummaryText(input: CooldownPreviewInput): string {
    const { source, collection, selected, groupMembers, state } = input;
    const { collections, overrides, abilities } = previewCollections(source);
    const role = collections[collection]?.role;
    const activity = state.activity === 'PVP' ? 'PvP' : 'PvE';
    const fields = isRecord(source.Fields) ? source.Fields : {};
    const previewSource = fields === source.Fields ? source : { ...source, Fields: fields };
    const context = selectorContext(state.selectorValues);
    const { without, withAlso } = alsoEquipped(state.selectorValues, overrides);
    const cooldown = (ability: Ability | SuperAbility, applied: (Override | SuperOverride)[]) => {
        try {
            const result = effectiveCooldown(
                previewSource,
                ability,
                state.statValue,
                applied,
                state.activity,
                context,
            );
            return Number.isFinite(result.cooldown) ? result : undefined;
        } catch {
            return undefined;
        }
    };
    const scaled = fields.CooldownScalars !== undefined;
    const at = scaled ? ` · ${source.Name} ${state.statValue}` : '';
    if (groupMembers !== undefined)
        return `${activity}${at} · ${groupMembers.length} grouped entries`;
    if (!selected) return `${activity}${at} · select an entry`;
    if (isAbilityRole(role) && isPreviewAbility(selected)) {
        const base = cooldown(selected, without());
        const applying = overrides.filter((override) =>
            cooldown(selected, withAlso(override))?.appliedOverrides.includes(override.Hash),
        ).length;
        return `${activity}${at} · ${base ? `${base.cooldown} s` : 'invalid data'} · ${applying} override${applying === 1 ? '' : 's'}`;
    }
    const spec = collections[collection];
    if (
        role === 'override' &&
        spec &&
        !previewEntityIssue(spec, selected) &&
        isPreviewOverride(selected)
    ) {
        const affected = abilities
            .filter(isPreviewAbility)
            .filter((ability) =>
                cooldown(ability, withAlso(selected))?.appliedOverrides.includes(selected.Hash),
            ).length;
        return `${activity}${at} · affects ${affected} abilit${affected === 1 ? 'y' : 'ies'}`;
    }
    return `${activity} · fix validation errors to preview`;
}

/**
 * What the preview equips beside the override it looks at: the "Also equipped" choice, if this
 * stat has it. `withAlso` keeps the source order that rules are evaluated in.
 */
function alsoEquipped<T extends Override | SuperOverride>(
    values: Readonly<Record<string, string>>,
    overrides: readonly T[],
) {
    const also = overrides.find(({ Hash }) => String(Hash) === values.override);
    const without = (override?: T) => (also && also.Hash !== override?.Hash ? [also] : []);
    const withAlso = (override: T) =>
        also && also.Hash !== override.Hash
            ? overrides.filter(({ Hash }) => Hash === also.Hash || Hash === override.Hash)
            : [override];
    return { also, without, withAlso };
}

function selectorContext(values: Readonly<Record<string, string>>): RuleContext {
    const context: RuleContext = {};
    for (const [itemRef, value] of Object.entries(values)) {
        const key = ruleContextKeys[itemRef];
        if (key && value) context[key] = Number(value);
    }
    return context;
}

export function CooldownContextSummary(props: CooldownPreviewInput) {
    return (
        <>
            <span className="context-summary-label">Context</span>
            <span className="context-summary-text">{cooldownSummaryText(props)}</span>
        </>
    );
}

export function ContextPanel({
    source,
    collection,
    selected,
    groupMembers,
    supers = [],
    state: sharedState,
    onOpenMember,
}: {
    source: StatSource;
    collection: string;
    selected: Record<string, unknown> | undefined;
    groupMembers?: readonly Record<string, unknown>[] | undefined;
    supers?: readonly Record<string, unknown>[];
    state?: CooldownContextState;
    onOpenMember?(collection: string, member: Record<string, unknown>): void;
}) {
    const localState = useCooldownContextState();
    const { statValue, setStatValue, activity, setActivity, selectorValues, setSelectorValue } =
        sharedState ?? localState;
    const {
        abilities: allAbilities,
        overrides,
        invalidOverrides,
        collections,
    } = useMemo(() => previewCollections(source), [source]);
    const selectorFields = useMemo(() => contextSelectorFields(collections), [collections]);
    const effectsHeadingId = useId();
    const role = collections[collection]?.role;
    const selectedAbility =
        isAbilityRole(role) && isPreviewAbility(selected) ? selected : undefined;
    const collectionSpec = collections[collection];
    const selectedIssue =
        selected && collectionSpec ? previewEntityIssue(collectionSpec, selected) : undefined;
    const selectedOverride =
        role === 'override' && !selectedIssue && isPreviewOverride(selected) ? selected : undefined;
    const context = selectorContext(selectorValues);
    const { also, without, withAlso } = alsoEquipped(selectorValues, overrides);
    const abilities = useMemo(() => allAbilities.filter(isPreviewAbility), [allAbilities]);
    const abilityCollectionSpecs = Object.entries(collections).filter(([, spec]) =>
        isAbilityRole(spec.role),
    );
    const fields = isRecord(source.Fields) ? source.Fields : {};
    const previewSource = fields === source.Fields ? source : { ...source, Fields: fields };
    const scaled = fields.CooldownScalars !== undefined;
    const curvePath = 'stats[0].Fields.CooldownScalars';
    const curveIssue = structuralStatIssues(source).find(
        ({ path, severity }) =>
            severity === 'error' && (path === curvePath || path.startsWith(curvePath + '[')),
    );
    const failures = new Set<string>();
    const selectedGroup = groupMembers?.filter(isPreviewAbility) ?? [];
    const invalidGroupMembers = (groupMembers?.length ?? 0) - selectedGroup.length;
    if (!allAbilities.length && !selected && groupMembers === undefined)
        return (
            <aside className="context">
                <div className="pane-header">
                    <strong>Context</strong>
                </div>
                <p className="empty-state">No cooldown context for this collection.</p>
            </aside>
        );
    function result(ability: Ability | SuperAbility, applied: (Override | SuperOverride)[]) {
        if (curveIssue && !('ActiveRegenScalar' in ability)) return undefined;
        try {
            const calculated = effectiveCooldown(
                previewSource,
                ability,
                statValue,
                applied,
                activity,
                context,
            );
            if (Number.isFinite(calculated.cooldown)) return calculated;
            failures.add('The calculated cooldown is not finite.');
        } catch (error) {
            failures.add(
                error instanceof Error ? error.message : 'The cooldown could not be calculated.',
            );
        }
        return undefined;
    }
    function memberSpecFor(member: Record<string, unknown>): [string, EntitySpec] | undefined {
        const byIdentity = abilityCollectionSpecs.find(([key]) => {
            const items = isRecord(source) ? source[key] : undefined;
            return Array.isArray(items) && items.some((item) => item === member);
        });
        if (byIdentity) return byIdentity;
        const byHash = abilityCollectionSpecs.find(([key]) => {
            const items = isRecord(source) ? source[key] : undefined;
            return (
                Array.isArray(items) &&
                items.some((item) => isRecord(item) && item.Hash === member.Hash)
            );
        });
        if (byHash) return byHash;
        const selectedCollectionSpec = collections[collection];
        if (selectedCollectionSpec && isAbilityRole(selectedCollectionSpec.role))
            return [collection, selectedCollectionSpec];
        return undefined;
    }
    function memberIconGrid(
        members: readonly Record<string, unknown>[],
        label: string,
    ): React.JSX.Element {
        if (!members.every(memberSpecFor)) {
            return (
                <span className="warning">
                    Ability details are unavailable because this stat has no ability schema.
                </span>
            );
        }
        return (
            <div
                className="member-detail-icon-grid context-member-icon-grid"
                role="group"
                aria-label={label}
                data-min-columns={Math.min(members.length, 3)}
            >
                {Array.from(entityRowKeys(members, 'Hash'), ([key, member]) => {
                    const memberCollection = memberSpecFor(member);
                    if (!memberCollection) return null;
                    const [memberCollectionKey, spec] = memberCollection;
                    return (
                        <MemberDetailIcon
                            key={key}
                            spec={spec}
                            member={member}
                            {...(onOpenMember
                                ? { onOpen: () => onOpenMember(memberCollectionKey, member) }
                                : {})}
                        />
                    );
                })}
            </div>
        );
    }
    entityRowKeys(overrides, 'Hash');
    entityRowKeys(abilities, 'Hash');
    const selectedBase = selectedAbility ? result(selectedAbility, without()) : undefined;
    const groupOverrideEffects = selectedGroup.flatMap((ability) => {
        return overrides.flatMap((override) => {
            const base = result(ability, without(override));
            const applied = result(ability, withAlso(override));
            return applied?.appliedOverrides.includes(override.Hash)
                ? [{ ability, override, before: base?.cooldown, after: applied.cooldown }]
                : [];
        });
    });
    const groupedOverrideEffects = Array.from(
        groupOverrideEffects.reduce(
            (groups, row) => {
                const key = JSON.stringify([
                    entityRowKey(row.override, 'Hash'),
                    row.before ?? null,
                    row.after,
                ]);
                const group = groups.get(key) ?? { ...row, members: [] };
                group.members.push(row.ability);
                groups.set(key, group);
                return groups;
            },
            new Map<
                string,
                (typeof groupOverrideEffects)[number] & {
                    members: (typeof selectedGroup)[number][];
                }
            >(),
        ),
    ).map(([, group]) => group);
    const rows = selectedAbility
        ? overrides.flatMap((override) => {
              const base = result(selectedAbility, without(override)),
                  applied = result(selectedAbility, withAlso(override));
              return applied?.appliedOverrides.includes(override.Hash)
                  ? [
                        {
                            key: entityRowKey(override, 'Hash'),
                            hash: override.Hash,
                            name: override.Name,
                            member: undefined,
                            before: base?.cooldown,
                            after: applied.cooldown,
                        },
                    ]
                  : [];
          })
        : selectedOverride
          ? abilities.flatMap((ability) => {
                const base = result(ability, without(selectedOverride)),
                    applied = result(ability, withAlso(selectedOverride));
                return applied?.appliedOverrides.includes(selectedOverride.Hash)
                    ? [
                          {
                              key: entityRowKey(ability, 'Hash'),
                              hash: ability.Hash,
                              name: ability.Name,
                              member: ability,
                              before: base?.cooldown,
                              after: applied.cooldown,
                          },
                      ]
                    : [];
            })
          : [];
    return (
        <aside className="context">
            <div className="pane-header">
                <h2>Cooldown context</h2>
                <span className="muted">seconds</span>
            </div>
            <div className="pinned-controls">
                <div className="context-control">
                    <span className="context-control-label" aria-hidden="true">
                        Activity
                    </span>
                    <Segmented
                        label="Activity"
                        value={activity}
                        options={[
                            { value: 'PVE', label: 'PvE' },
                            { value: 'PVP', label: 'PvP' },
                        ]}
                        onChange={(next) => setActivity(next === 'PVP' ? 'PVP' : 'PVE')}
                    />
                </div>
                {selectorFields.map((field) => {
                    const hashes = (entries: readonly Record<string, unknown>[]) =>
                        entries
                            .filter((entry) => typeof entry.Hash === 'number')
                            .map((entry) => ({
                                value: String(entry.Hash),
                                label: String(entry.Name),
                            }));
                    const other = field.itemRef === 'override';
                    const options = other
                        ? hashes(overrides)
                        : field.itemRef === 'subclass'
                          ? subclassOptions.map((option) => ({
                                value: String(option.hash),
                                label: `${option.note} ${option.name}`,
                            }))
                          : hashes(supers);
                    const label = other ? 'Also equipped' : (field.label ?? field.key);
                    // Another stat's override stays chosen, but this stat does not have it.
                    const value = other
                        ? also && String(also.Hash)
                        : selectorValues[field.itemRef!];
                    return (
                        <label className="inline context-control" key={field.itemRef}>
                            {label}
                            <select
                                value={value ?? ''}
                                onChange={(event) =>
                                    setSelectorValue(field.itemRef!, event.target.value)
                                }
                            >
                                <option value="">
                                    {other ? 'Nothing else' : `Any ${label.toLowerCase()}`}
                                </option>
                                {options.map((option) => (
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    );
                })}
                {scaled && (
                    <StatControl
                        className="context-control"
                        label={`${source.Name} value`}
                        help="Stat above 100 counts as 100."
                        value={statValue}
                        onChange={setStatValue}
                    />
                )}
            </div>
            <div
                className={`scroll-pane context-body${groupMembers !== undefined ? ' context-body-with-group' : ''}`}
            >
                {!selected && groupMembers === undefined ? (
                    <p className="empty-state">
                        Select an ability, cooldown group, or override to inspect its effects.
                    </p>
                ) : (
                    <>
                        {curveIssue && (
                            <p className="warning">Cooldown scalars: {curveIssue.message}</p>
                        )}
                        {[...failures].map((message) => (
                            <p className="warning" key={message}>
                                {message}
                            </p>
                        ))}
                        {(selectedAbility || groupMembers !== undefined) &&
                            invalidOverrides.map((override, index) => (
                                <p className="warning" key={index}>
                                    {override.name} has an invalid override field. {override.reason}
                                </p>
                            ))}
                        {!selectedAbility && !selectedOverride && groupMembers === undefined && (
                            <p className="warning">
                                {role === 'override' ? 'Invalid override' : 'Invalid ability'}.{' '}
                                {selectedIssue ?? 'Fix its validation errors to preview cooldowns.'}
                            </p>
                        )}
                        {invalidGroupMembers > 0 && (
                            <p className="warning">
                                {invalidGroupMembers} group{' '}
                                {invalidGroupMembers === 1 ? 'entry is' : 'entries are'} invalid;
                                valid members are shown below.
                            </p>
                        )}
                        {groupMembers !== undefined && (
                            <>
                                {!selectedGroup.length && (
                                    <p className="empty-state">
                                        No valid group members for override context.
                                    </p>
                                )}
                                <Collapse
                                    storageKey={`${source.Name}:${collection}:context-group`}
                                    title="Applicable overrides"
                                    className="context-group-overrides-collapse"
                                >
                                    <div className="table-scroll context-table">
                                        <table className="context-group-overrides-table">
                                            <thead>
                                                <tr>
                                                    <th>Override</th>
                                                    <th>Abilities</th>
                                                    <th>
                                                        Before <span className="mono">→</span> after
                                                    </th>
                                                    <th>Δ (s)</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {groupedOverrideEffects.map((row) => (
                                                    <tr
                                                        key={JSON.stringify([
                                                            entityRowKey(row.override, 'Hash'),
                                                            row.before ?? null,
                                                            row.after,
                                                        ])}
                                                    >
                                                        <th title={`Hash ${row.override.Hash}`}>
                                                            <HashIdentity
                                                                hash={row.override.Hash}
                                                                name={row.override.Name}
                                                                compact
                                                            />
                                                        </th>
                                                        <td>
                                                            {memberIconGrid(
                                                                row.members,
                                                                `Abilities affected by ${row.override.Name}`,
                                                            )}
                                                        </td>
                                                        <td className="mono">
                                                            {row.before ?? '—'} → {row.after}
                                                        </td>
                                                        <td className="mono delta-cell">
                                                            {row.before === undefined
                                                                ? '—'
                                                                : cooldownDelta(
                                                                      row.after - row.before,
                                                                  )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        {!groupedOverrideEffects.length &&
                                            !curveIssue &&
                                            !failures.size &&
                                            !invalidOverrides.length && (
                                                <p className="help">
                                                    No effects match the current context.
                                                </p>
                                            )}
                                    </div>
                                </Collapse>
                            </>
                        )}
                        {selectedAbility && (
                            <div className="context-base">
                                <div className="context-base-text">
                                    <HashIdentity
                                        hash={selectedAbility.Hash}
                                        name={selectedAbility.Name}
                                    />
                                    <small className="context-base-caption">
                                        {scaled
                                            ? `Cooldown at ${statValue} ${source.Name}`
                                            : 'Base cooldown'}
                                        {` · ${activity === 'PVP' ? 'PvP' : 'PvE'}`}
                                    </small>
                                </div>
                                <strong className="mono context-base-value">
                                    {selectedBase ? `${selectedBase.cooldown} s` : 'Invalid data'}
                                </strong>
                            </div>
                        )}
                        {(selectedAbility || selectedOverride) &&
                            (rows.length ? (
                                <section
                                    className="context-effects"
                                    aria-labelledby={effectsHeadingId}
                                >
                                    <h3 className="context-section-heading" id={effectsHeadingId}>
                                        {selectedAbility
                                            ? 'Applicable overrides'
                                            : 'Affected abilities'}{' '}
                                        · {rows.length}
                                    </h3>
                                    <div className="table-scroll context-table">
                                        <table className="context-effects-table">
                                            <thead>
                                                <tr>
                                                    <th scope="col">
                                                        {selectedAbility ? 'Override' : 'Ability'}
                                                    </th>
                                                    <th scope="col" className="context-num">
                                                        Base
                                                    </th>
                                                    <th scope="col" className="context-num">
                                                        With
                                                    </th>
                                                    <th scope="col" className="context-num">
                                                        Δ s
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {rows.map((row) => (
                                                    <tr key={row.key}>
                                                        <th scope="row" title={`Hash ${row.hash}`}>
                                                            {row.member ? (
                                                                <span className="context-ability">
                                                                    {memberIconGrid(
                                                                        [row.member],
                                                                        `Ability affected by ${selectedOverride?.Name ?? 'selected override'}`,
                                                                    )}
                                                                    <span className="context-ability-name">
                                                                        {row.name}
                                                                    </span>
                                                                </span>
                                                            ) : (
                                                                <HashIdentity
                                                                    hash={row.hash}
                                                                    name={row.name}
                                                                    compact
                                                                />
                                                            )}
                                                        </th>
                                                        <td className="mono context-num">
                                                            {row.before}
                                                        </td>
                                                        <td className="mono context-num">
                                                            {row.after}
                                                        </td>
                                                        <td className="mono context-num delta-cell">
                                                            {row.before === undefined
                                                                ? null
                                                                : cooldownDelta(
                                                                      row.after - row.before,
                                                                  )}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>
                            ) : (
                                !curveIssue &&
                                !failures.size &&
                                !(selectedAbility && invalidOverrides.length) && (
                                    <p className="muted context-empty">
                                        {selectedAbility
                                            ? 'No overrides apply in this context.'
                                            : 'No abilities affected in this context.'}
                                    </p>
                                )
                            ))}
                    </>
                )}
            </div>
        </aside>
    );
}
