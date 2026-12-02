import { useContext } from 'react';
import { validateEntity, type EntitySpec } from '../../core';
import { identityKey } from '../state/editing';
import { updateProperty } from '../state/store';
import { FieldInput } from './FieldInput';
import { Collapse, FieldName } from './EditorPrimitives';
import { RequirementEditor } from './RequirementEditor';
import { pickedEntry } from './manifestHelpers';
import { DraftValidationContext, issuesVisible } from './draftValidation';

export function EntityForm({
    spec,
    value,
    saved,
    file,
    path,
    abilities,
    fieldPrefix = '',
    onChange,
}: {
    spec: EntitySpec;
    value: Record<string, unknown>;
    saved: Record<string, unknown>;
    file: string;
    path: string;
    abilities: Record<string, unknown>[];
    fieldPrefix?: string;
    onChange(next: Record<string, unknown>): void;
}) {
    const requirements = spec.fields.filter(
        (f) =>
            f.itemRef &&
            f.kind === 'intArray' &&
            (f.refSubclassFilters || spec.fields.some((column) => column.lengthOf === f.key)),
    );
    const normal = spec.fields.filter(
        (f) => !requirements.includes(f) && !requirements.some((r) => f.lengthOf === r.key),
    );
    const groups = [...new Set(normal.map((f) => f.group ?? 'Properties'))];
    const draftValidation = useContext(DraftValidationContext);
    const issues = issuesVisible(draftValidation, spec.name) ? validateEntity(spec, value) : [];
    return (
        <div className="entity-form">
            {groups.map((group) => (
                <Collapse key={group} storageKey={`${file}:${path}:${group}`} title={group}>
                    {normal
                        .filter((f) => (f.group ?? 'Properties') === group)
                        .map((field) => (
                            <FieldInput
                                key={field.key}
                                spec={field}
                                value={value[field.key]}
                                saved={saved[field.key]}
                                siblings={value}
                                manifestTable={
                                    spec.role === 'movementClass' && field.key === identityKey(spec)
                                        ? 'class'
                                        : undefined
                                }
                                file={file}
                                path={`${path}.${field.key}`}
                                fieldPath={`${fieldPrefix}${field.key}`}
                                onChange={(next) =>
                                    onChange(updateProperty(value, field.key, next))
                                }
                                onPickEntry={(entry) =>
                                    onChange(pickedEntry(spec, value, field.key, entry))
                                }
                            />
                        ))}
                </Collapse>
            ))}
            {requirements.map((field) => (
                <Collapse
                    key={field.key}
                    storageKey={`${file}:${path}:${field.key}`}
                    title={<FieldName spec={field} />}
                >
                    <RequirementEditor
                        field={field}
                        fields={spec.fields}
                        value={value}
                        saved={saved}
                        abilities={abilities}
                        fieldPrefix={fieldPrefix}
                        scope={file + ':' + path + ':' + field.key}
                        onChange={onChange}
                    />
                </Collapse>
            ))}
            {issues
                .filter((i) => i.path === spec.name)
                .map((issue, i) => (
                    <p className="error" key={i}>
                        {issue.message}
                    </p>
                ))}
        </div>
    );
}
