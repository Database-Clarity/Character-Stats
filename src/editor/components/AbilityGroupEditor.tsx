import { useState } from 'react';
import type { EntitySpec } from '../../core';
import {
    updateEntityGroupField,
    equal,
    entityRowKey,
    groupByField,
    labelParts,
    sharedEntityFields,
} from '../state/editing';
import { FieldInput } from './FieldInput';
import { MemberDetailIcon } from './MemberDetailIcon';

export function AbilityGroupEditor({
    spec,
    items,
    members,
    memberIds,
    idKey,
    collection,
    file,
    savedById,
    getManifestName,
    hasContext,
    contextOpen,
    contextId,
    onToggleContext,
    onBack,
    onOpenMember,
    onChange,
}: {
    spec: EntitySpec;
    items: Record<string, unknown>[];
    members: Record<string, unknown>[];
    memberIds: string[];
    idKey: string;
    collection: string;
    file: string;
    savedById: Map<string, Record<string, unknown>>;
    getManifestName(hash: number, member: Record<string, unknown>): string | undefined;
    hasContext: boolean;
    contextOpen: boolean;
    contextId?: string;
    onToggleContext(): void;
    onBack(): void;
    onOpenMember(member: Record<string, unknown>): void;
    onChange(next: Record<string, unknown>[]): void;
}) {
    const [revert, setRevert] = useState<{
        field: string;
        label: string;
        values: Map<string, { before: unknown; after: unknown }>;
    }>();
    const rowKey = (member: Record<string, unknown>) => entityRowKey(member, idKey);
    function undoRevert() {
        if (!revert) return;
        const eligible = items.filter((item) => {
            const change = revert.values.get(rowKey(item));
            return !!change && equal(item[revert.field], change.after);
        });
        if (eligible.length)
            onChange(
                updateEntityGroupField(
                    items,
                    idKey,
                    eligible.map(rowKey),
                    revert.field,
                    (item) => revert.values.get(rowKey(item))?.before,
                ),
            );
        setRevert(undefined);
    }
    const first = members[0]!;
    const fields = sharedEntityFields(spec, members, idKey);
    const groupField = groupByField(spec);
    const group = groupField ? labelParts(groupField) : { name: 'Shared value', unit: '' };
    const value = groupField ? String(first[groupField.key]) : '';
    return (
        <section className="item-editor" aria-label={`Edit ${group.name.toLowerCase()} group`}>
            <header className="pane-header editor-header">
                <button className="list-back" type="button" onClick={onBack}>
                    ← List
                </button>
                <div className="cooldown-group-title">
                    <strong className="editor-title" tabIndex={-1}>
                        {group.name} group
                    </strong>
                    <span className="muted">
                        {members.length} entries · {value}
                        {group.unit && ` ${group.unit}`}
                    </span>
                </div>
                <div className="toolbar">
                    {hasContext && (
                        <button
                            className="context-toggle"
                            aria-expanded={contextOpen}
                            aria-controls={contextId}
                            onClick={onToggleContext}
                        >
                            Context
                        </button>
                    )}
                </div>
            </header>
            <div className="scroll-pane editor-body">
                <p className="help">
                    Changes apply to every entry. Only shared fields appear. Hash identities and
                    Overrides remain unchanged.
                </p>
                {fields.map((field) => {
                    const affected = members.flatMap((member) => {
                        const id = rowKey(member);
                        const saved = savedById.get(id);
                        return saved && !equal(member[field.key], saved[field.key])
                            ? [
                                  [
                                      id,
                                      { before: member[field.key], after: saved[field.key] },
                                  ] as const,
                              ]
                            : [];
                    });
                    const changes = new Map(affected);
                    return (
                        <FieldInput
                            key={field.key}
                            spec={field}
                            value={first[field.key]}
                            saved={savedById.get(rowKey(first))?.[field.key]}
                            modified={changes.size > 0}
                            revertTitle={
                                'Restore saved values for ' +
                                changes.size +
                                (changes.size === 1 ? ' entry' : ' entries')
                            }
                            siblings={first}
                            file={file}
                            path={`${collection}:group:${memberIds.join(',')}.${field.key}`}
                            fieldPath={`${collection} group.${field.key}`}
                            onChange={(value) =>
                                onChange(
                                    updateEntityGroupField(
                                        items,
                                        idKey,
                                        memberIds,
                                        field.key,
                                        () => value,
                                    ),
                                )
                            }
                            onRevert={() => {
                                onChange(
                                    updateEntityGroupField(
                                        items,
                                        idKey,
                                        [...changes.keys()],
                                        field.key,
                                        (member) => changes.get(rowKey(member))?.after,
                                    ),
                                );
                                setRevert({
                                    field: field.key,
                                    label: field.label ?? field.key,
                                    values: changes,
                                });
                            }}
                        />
                    );
                })}
                {revert && (
                    <div className="section-bar">
                        <span role="status">
                            Reverted {revert.label} on {revert.values.size}{' '}
                            {revert.values.size === 1 ? 'entry' : 'entries'}.
                        </span>
                        <button onClick={undoRevert}>Undo revert</button>
                    </div>
                )}
                {!fields.length && (
                    <p className="empty-state">No fields other than identity are shared.</p>
                )}
                <section className="cooldown-group-members" aria-label="Cooldown group members">
                    <strong>Members</strong>
                    <div className="member-detail-icon-grid" role="group">
                        {members.map((member) => {
                            const hash = Number(member[idKey]);
                            return (
                                <MemberDetailIcon
                                    key={rowKey(member)}
                                    spec={spec}
                                    member={member}
                                    name={getManifestName(hash, member)}
                                    presentation="card"
                                    onOpen={onOpenMember}
                                />
                            );
                        })}
                    </div>
                </section>
            </div>
        </section>
    );
}
