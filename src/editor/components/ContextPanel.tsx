import { useMemo, useState } from 'react';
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
import { HashInput } from './HashInput';
import { MemberDetailIcon } from './MemberDetailIcon';
import {
    isPreviewAbility,
    isPreviewOverride,
    previewCollections,
    previewEntityIssue,
} from './previewData';

export function ContextPanel({
    source,
    collection,
    selected,
    groupMembers,
    supers = [],
    onOpenMember,
}: {
    source: StatSource;
    collection: string;
    selected: Record<string, unknown> | undefined;
    groupMembers?: readonly Record<string, unknown>[] | undefined;
    supers?: readonly Record<string, unknown>[];
    onOpenMember?(collection: string, member: Record<string, unknown>): void;
}) {
    const [statValue, setStatValue] = useState(100);
    const [activity, setActivity] = useState<ActivityMode>('PVE');
    const [subclass, setSubclass] = useState('');
    const [superHash, setSuperHash] = useState('');
    const {
        abilities: allAbilities,
        overrides,
        invalidOverrides,
        collections,
    } = useMemo(() => previewCollections(source), [source]);
    const role = collections[collection]?.role;
    const selectedAbility =
        isAbilityRole(role) && isPreviewAbility(selected) ? selected : undefined;
    const collectionSpec = collections[collection];
    const selectedIssue =
        selected && collectionSpec ? previewEntityIssue(collectionSpec, selected) : undefined;
    const selectedOverride =
        role === 'override' && !selectedIssue && isPreviewOverride(selected) ? selected : undefined;
    const previewOverrides = selectedOverride ? [...overrides, selectedOverride] : overrides;
    const selectors = previewOverrides.flatMap((override) =>
        override.Rules.map((rule) => rule.Match),
    );
    const hasSubclass = selectors.some((match) => match.Subclass !== undefined);
    const hasSuper = selectors.some((match) => match.Super !== undefined);
    const context: RuleContext = {
        ...(hasSubclass && subclass ? { subclassHash: Number(subclass) } : {}),
        ...(hasSuper && superHash ? { superHash: Number(superHash) } : {}),
    };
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
    const selectedBase = selectedAbility ? result(selectedAbility, []) : undefined;
    const groupOverrideEffects = selectedGroup.flatMap((ability) => {
        const base = result(ability, []);
        return overrides.flatMap((override) => {
            const applied = result(ability, [override]);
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
              const base = selectedBase,
                  applied = result(selectedAbility, [override]);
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
                const base = result(ability, []),
                    applied = result(ability, [selectedOverride]);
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
                <label className="inline">
                    Activity
                    <select
                        value={activity}
                        onChange={(e) => setActivity(e.target.value === 'PVP' ? 'PVP' : 'PVE')}
                    >
                        <option value="PVE">PvE</option>
                        <option value="PVP">PvP</option>
                    </select>
                </label>
                {hasSubclass && (
                    <label className="inline">
                        Subclass hash
                        <HashInput value={subclass} onChangeValue={setSubclass} />
                    </label>
                )}
                {hasSuper && (
                    <label className="inline">
                        Equipped Super
                        <select
                            value={superHash}
                            onChange={(event) => setSuperHash(event.target.value)}
                        >
                            <option value="">Unspecified</option>
                            {supers
                                .filter((entry) => typeof entry.Hash === 'number')
                                .map((entry) => (
                                    <option key={String(entry.Hash)} value={String(entry.Hash)}>
                                        {String(entry.Name)}
                                    </option>
                                ))}
                        </select>
                    </label>
                )}
                {scaled && (
                    <>
                        <StatControl
                            label={`${source.Name} value`}
                            value={statValue}
                            onChange={setStatValue}
                        />
                        <p className="help">Stat above 100 counts as 100.</p>
                    </>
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
                                                        <th>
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
                                                        <td className="mono info">
                                                            {row.before === undefined
                                                                ? '—'
                                                                : `${row.after - row.before > 0 ? '+' : ''}${Number((row.after - row.before).toFixed(3))}`}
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
                                <HashIdentity
                                    hash={selectedAbility.Hash}
                                    name={selectedAbility.Name}
                                />
                                <strong className="mono">
                                    {selectedBase ? `${selectedBase.cooldown} s` : 'Invalid data'}
                                </strong>
                                <small>
                                    {scaled
                                        ? `Cooldown at ${statValue} ${source.Name}`
                                        : 'Base cooldown'}
                                </small>
                            </div>
                        )}
                        {(selectedAbility || selectedOverride) && (
                            <Collapse
                                storageKey={`${source.Name}:${collection}:context`}
                                title={
                                    selectedAbility ? 'Applicable overrides' : 'Affected abilities'
                                }
                            >
                                <div className="table-scroll context-table">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th>{selectedAbility ? 'Override' : 'Ability'}</th>
                                                <th>
                                                    Before <span className="mono">→</span> after
                                                </th>
                                                <th>Δ (s)</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map((row) => (
                                                <tr key={row.key}>
                                                    <th>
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
                                                    <td className="mono">
                                                        {row.before ?? '—'} → {row.after ?? '—'}
                                                    </td>
                                                    <td className="mono info">
                                                        {row.before === undefined ||
                                                        row.after === undefined
                                                            ? '—'
                                                            : `${row.after - row.before > 0 ? '+' : ''}${Number((row.after - row.before).toFixed(3))}`}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {!rows.length &&
                                        !curveIssue &&
                                        !failures.size &&
                                        !(selectedAbility && invalidOverrides.length) && (
                                            <p className="help">
                                                No effects match the current context.
                                            </p>
                                        )}
                                </div>
                            </Collapse>
                        )}
                    </>
                )}
            </div>
        </aside>
    );
}
