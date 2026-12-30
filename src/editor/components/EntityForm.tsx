import { useContext } from 'react';
import { validateEntity, type EntitySpec } from '../../core';
import { identityKey } from '../state/editing';
import { updateProperty } from '../state/store';
import { FieldInput, type FieldExtra } from './FieldInput';
import { Collapse } from './EditorPrimitives';
import { pickedEntry } from './manifestHelpers';
import { DraftValidationContext, issuesVisible } from './draftValidation';

export function EntityForm({
    spec,
    value,
    saved,
    file,
    path,
    abilities,
    supers = [],
    overrides = [],
    fieldPrefix = '',
    fieldExtras,
    onChange,
}: {
    spec: EntitySpec;
    value: Record<string, unknown>;
    saved: Record<string, unknown>;
    file: string;
    path: string;
    abilities: readonly Record<string, unknown>[];
    supers?: readonly Record<string, unknown>[];
    overrides?: readonly Record<string, unknown>[];
    fieldPrefix?: string;
    /** Per-field meta messages and action slots, keyed by field key. */
    fieldExtras?: Readonly<Record<string, FieldExtra>> | undefined;
    onChange(next: Record<string, unknown>): void;
}) {
    const visible = spec.fields.filter(
        (field) => !field.onlyWhen || value[field.onlyWhen.key] === field.onlyWhen.value,
    );
    const groups = [...new Set(visible.map((field) => field.group ?? 'Properties'))];
    // A form with one group renders flat: no lone "Properties" disclosure around every item.
    const flat = groups.length <= 1;
    function update(key: string, next: unknown) {
        let result = updateProperty(value, key, next);
        for (const field of spec.fields) {
            if (field.onlyWhen?.key === key && field.onlyWhen.value !== next)
                result = updateProperty(result, field.key, undefined);
        }
        onChange(result);
    }
    const draftValidation = useContext(DraftValidationContext);
    const issues = issuesVisible(draftValidation, spec.name) ? validateEntity(spec, value) : [];
    return (
        <div className="entity-form">
            {groups.map((group) => {
                const fields = visible
                    .filter((f) => (f.group ?? 'Properties') === group)
                    .map((field) => (
                        <FieldInput
                            key={field.key}
                            spec={field}
                            value={value[field.key]}
                            saved={saved[field.key]}
                            siblings={value}
                            siblingSpecs={spec.fields}
                            extra={fieldExtras?.[field.key]}
                            abilities={abilities}
                            supers={supers}
                            overrides={overrides}
                            manifestTable={
                                spec.role === 'movementClass' && field.key === identityKey(spec)
                                    ? 'class'
                                    : undefined
                            }
                            file={file}
                            path={`${path}.${field.key}`}
                            fieldPath={`${fieldPrefix}${field.key}`}
                            onChange={(next) => update(field.key, next)}
                            onPickEntry={(entry) =>
                                onChange(pickedEntry(spec, value, field.key, entry))
                            }
                        />
                    ));
                return flat ? (
                    <div className="entity-fields" key={group}>
                        {fields}
                    </div>
                ) : (
                    <Collapse key={group} storageKey={`${file}:${path}:${group}`} title={group}>
                        {fields}
                    </Collapse>
                );
            })}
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
