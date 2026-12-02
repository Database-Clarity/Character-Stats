import { useId, useState } from 'react';
import { isRecord, validateField, type FieldSpec } from '../../core';
import { CurveEditor } from './CurveEditor';
import type { ManifestEntry, ManifestTable } from '../manifest';
import { HashIdentity, ManifestPicker } from './ManifestUI';
import { Modified, Collapse, FieldHelp, FieldName, fieldHelpText } from './EditorPrimitives';
import {
    equal,
    fieldDefault,
    numericDefault,
    savedNestedRow,
    updateNestedField,
    updateParallelArrays,
} from '../state/editing';
import { EntityForm } from './EntityForm';
import { numberStep } from './numberStep';
import { ReferenceArrayInput } from './ReferenceArrayInput';
import { NumberInput } from './NumberInput';
import { HashInput } from './HashInput';
import { useIssuesVisible } from './draftValidation';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { sentenceCase, singular } from './textFormat';

export function NumberArrayInput({
    spec,
    value,
    onChange,
    stackCounts = false,
    integerValues = false,
    seed,
    onResize,
    invalid,
}: {
    spec: FieldSpec;
    value: unknown;
    onChange(value: unknown): void;
    stackCounts?: boolean;
    integerValues?: boolean;
    seed?: number[] | undefined;
    onResize?: ((next: number[], removedIndex?: number) => void) | undefined;
    invalid?: boolean;
}) {
    const array = Array.isArray(value) ? (value as number[]) : [];
    return (
        <div className={`number-array${stackCounts ? ' number-array-stacks' : ''}`}>
            {!spec.required && (
                <label className="check">
                    <input
                        type="checkbox"
                        checked={value !== undefined}
                        onChange={(e) =>
                            onChange(
                                e.target.checked
                                    ? seed
                                        ? [...seed]
                                        : Array.from({ length: spec.minItems ?? 1 }, () =>
                                              numericDefault(spec, true),
                                          )
                                    : undefined,
                            )
                        }
                        aria-label={`Enable ${spec.label ?? spec.key}`}
                    />
                    Enabled
                </label>
            )}
            {(spec.required || value !== undefined) && (
                <>
                    <div className="array-elements">
                        {array.map((number, i) => (
                            <div className="array-element" key={i}>
                                <label>
                                    {stackCounts ? 'Stacks' : (spec.indexLabel ?? 'Index')}:{' '}
                                    {stackCounts ? i + 1 : i}
                                    <NumberInput
                                        inputMode={
                                            integerValues ||
                                            spec.kind === 'intArray' ||
                                            spec.items?.integer
                                                ? 'numeric'
                                                : 'decimal'
                                        }
                                        aria-label={`${spec.label ?? spec.key} ${stackCounts ? 'stacks' : (spec.indexLabel ?? 'index')} ${stackCounts ? i + 1 : i}`}
                                        step={numberStep(
                                            number,
                                            spec.items,
                                            integerValues ||
                                                spec.kind === 'intArray' ||
                                                spec.items?.integer,
                                        )}
                                        aria-invalid={invalid}
                                        constraints={spec.items}
                                        value={Number.isFinite(number) ? number : ''}
                                        onChangeValue={(raw) =>
                                            onChange(
                                                array.map((n, index) =>
                                                    index === i ? Number(raw) : n,
                                                ),
                                            )
                                        }
                                    />
                                </label>
                                {!spec.lengthOf && (
                                    <button
                                        className="icon-button danger"
                                        aria-label={`Remove ${spec.label ?? spec.key} ${stackCounts ? 'stacks' : (spec.indexLabel ?? 'index')} ${stackCounts ? i + 1 : i}`}
                                        onClick={() => {
                                            const next = array.filter((_, index) => i !== index);
                                            if (onResize) onResize(next, i);
                                            else onChange(next);
                                        }}
                                    >
                                        ×
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>
                    {!spec.lengthOf && (
                        <button
                            disabled={spec.maxItems !== undefined && array.length >= spec.maxItems}
                            onClick={() => {
                                const next = [...array, numericDefault(spec, true)];
                                if (onResize) onResize(next);
                                else onChange(next);
                            }}
                        >
                            + Add value
                        </button>
                    )}
                </>
            )}
        </div>
    );
}
export function FieldInput({
    spec,
    value,
    saved,
    siblings,
    file,
    path,
    fieldPath = spec.key,
    modified,
    revertTitle,
    onRevert,
    onChange,
    onPickEntry,
    onResize,
    manifestTable,
}: {
    spec: FieldSpec;
    value: unknown;
    saved?: unknown;
    siblings: Record<string, unknown>;
    file: string;
    path: string;
    fieldPath?: string;
    modified?: boolean | undefined;
    revertTitle?: string | undefined;
    onRevert?(): void;
    onChange(value: unknown): void;
    /** Replaces the default pick behaviour (setting only this hash). */
    onPickEntry?(entry: ManifestEntry): void;
    onResize?: ((next: number[], removedIndex?: number) => void) | undefined;
    manifestTable?: ManifestTable | undefined;
}) {
    const id = useId();
    const [picker, setPicker] = useState(false);
    const showIssues = useIssuesVisible(fieldPath);
    const issues = showIssues && spec.kind !== 'curve' ? validateField(spec, value, siblings) : [];
    const label = spec.label ?? spec.key;
    const errorId = (index: number) => `${id}-error-${index}`;
    const describedBy = [`${id}-help`, ...issues.map((_, index) => errorId(index))].join(' ');
    const rowName = singular(label);
    const table =
        manifestTable ??
        (siblings.RefType === 'itemCategory'
            ? 'itemCategory'
            : siblings.RefType === 'item'
              ? 'item'
              : undefined);
    const nested = spec.entity;
    const rows: unknown[] = Array.isArray(value) ? value : [];
    return (
        <Modified
            field={fieldPath}
            label={label}
            value={value}
            saved={saved}
            modified={modified}
            revertTitle={revertTitle}
            onRevert={onRevert ?? (() => onChange(structuredClone(saved)))}
        >
            {(spec.kind === 'object' || spec.kind === 'objectArray') && nested ? (
                <Collapse
                    storageKey={`${file}:${path}`}
                    title={
                        <>
                            <FieldName spec={spec} markOptional />
                            <FieldHelp label={label} text={fieldHelpText(spec)} />
                        </>
                    }
                    className="nested-object"
                >
                    {!spec.required && (
                        <label className="check">
                            <input
                                type="checkbox"
                                checked={value !== undefined}
                                onChange={(e) =>
                                    onChange(e.target.checked ? fieldDefault(spec) : undefined)
                                }
                                aria-label={`Enable ${label}`}
                            />
                            Enabled
                        </label>
                    )}
                    {spec.kind === 'object' && isRecord(value) && (
                        <EntityForm
                            spec={nested}
                            value={value}
                            saved={isRecord(saved) ? saved : {}}
                            file={file}
                            path={path}
                            fieldPrefix={`${fieldPath}.`}
                            abilities={[]}
                            onChange={onChange}
                        />
                    )}
                    {spec.kind === 'objectArray' && (spec.required || value !== undefined) && (
                        <>
                            {rows.map((row, index) => (
                                <div
                                    className="nested-row"
                                    key={index}
                                    data-field={`${fieldPath}.${index}`}
                                >
                                    <div className="section-bar">
                                        <strong>
                                            {rowName} {index + 1}
                                        </strong>
                                        <div className="toolbar">
                                            <button
                                                className="icon-button"
                                                aria-label={`Move ${rowName.toLowerCase()} ${index + 1} up`}
                                                disabled={index === 0}
                                                onClick={() => {
                                                    const next = [...rows];
                                                    next.splice(
                                                        index - 1,
                                                        0,
                                                        next.splice(index, 1)[0],
                                                    );
                                                    onChange(next);
                                                }}
                                            >
                                                ↑
                                            </button>
                                            <button
                                                className="icon-button"
                                                aria-label={`Move ${rowName.toLowerCase()} ${index + 1} down`}
                                                disabled={index === rows.length - 1}
                                                onClick={() => {
                                                    const next = [...rows];
                                                    next.splice(
                                                        index + 1,
                                                        0,
                                                        next.splice(index, 1)[0],
                                                    );
                                                    onChange(next);
                                                }}
                                            >
                                                ↓
                                            </button>
                                            <button
                                                className="icon-button danger"
                                                aria-label={`Remove ${rowName.toLowerCase()} ${index + 1}`}
                                                onClick={() =>
                                                    onChange(rows.filter((_, i) => i !== index))
                                                }
                                            >
                                                ×
                                            </button>
                                        </div>
                                    </div>
                                    {isRecord(row) ? (
                                        nested.fields.map((field) => {
                                            const originalRow = savedNestedRow(
                                                rows,
                                                Array.isArray(saved) ? saved : [],
                                                row,
                                                nested.uniqueKey,
                                                index,
                                            );
                                            const replaceRow = (next: Record<string, unknown>) =>
                                                onChange(
                                                    rows.map((item, i) =>
                                                        i === index ? next : item,
                                                    ),
                                                );
                                            function update(next: unknown) {
                                                const hasParallel = nested!.fields.some(
                                                    (candidate) => candidate.lengthOf === field.key,
                                                );
                                                replaceRow(
                                                    hasParallel && Array.isArray(next)
                                                        ? updateParallelArrays(
                                                              row as Record<string, unknown>,
                                                              nested!.fields,
                                                              field.key,
                                                              next,
                                                          )
                                                        : updateNestedField(
                                                              row as Record<string, unknown>,
                                                              field.key,
                                                              next,
                                                          ),
                                                );
                                            }
                                            return (
                                                <FieldInput
                                                    key={field.key}
                                                    spec={field}
                                                    value={row[field.key]}
                                                    saved={originalRow?.[field.key]}
                                                    siblings={row}
                                                    file={file}
                                                    path={path + '.' + index + '.' + field.key}
                                                    fieldPath={
                                                        fieldPath + '.' + index + '.' + field.key
                                                    }
                                                    modified={
                                                        nested.uniqueKey && !originalRow
                                                            ? !equal(saved, rows)
                                                            : undefined
                                                    }
                                                    revertTitle={
                                                        nested.uniqueKey && !originalRow
                                                            ? 'Restore the saved array'
                                                            : undefined
                                                    }
                                                    onRevert={() =>
                                                        originalRow || !nested.uniqueKey
                                                            ? update(originalRow?.[field.key])
                                                            : onChange(structuredClone(saved))
                                                    }
                                                    onResize={(next, removedIndex) =>
                                                        replaceRow(
                                                            updateParallelArrays(
                                                                row,
                                                                nested.fields,
                                                                field.key,
                                                                next,
                                                                removedIndex,
                                                            ),
                                                        )
                                                    }
                                                    onChange={update}
                                                />
                                            );
                                        })
                                    ) : (
                                        <p className="error">
                                            Expected an object. Remove this row and add a new one.
                                        </p>
                                    )}
                                </div>
                            ))}
                            <button
                                disabled={
                                    spec.maxItems !== undefined && rows.length >= spec.maxItems
                                }
                                onClick={() => {
                                    const defaults = fieldDefault({ ...spec, kind: 'object' });
                                    const unique = nested.fields.find(
                                        (f) => f.key === nested.uniqueKey,
                                    );
                                    if (isRecord(defaults) && unique?.kind === 'enum') {
                                        defaults[unique.key] =
                                            unique.values?.find(
                                                (entry) =>
                                                    !rows.some(
                                                        (row) =>
                                                            isRecord(row) &&
                                                            row[unique.key] === entry.value,
                                                    ),
                                            )?.value ?? defaults[unique.key];
                                    }
                                    onChange([...rows, defaults]);
                                }}
                            >
                                + Add row
                            </button>
                        </>
                    )}
                    {issues.map((issue, index) => (
                        <p className={issue.severity} key={index}>
                            {issue.path}: {issue.message}
                        </p>
                    ))}
                </Collapse>
            ) : spec.kind === 'curve' && spec.domain ? (
                <CurveEditor
                    spec={spec}
                    value={value}
                    saved={saved}
                    file={file}
                    path={path}
                    onChange={onChange}
                />
            ) : (
                <div className="field">
                    <div className="field-label">
                        <label htmlFor={id}>
                            <FieldName spec={spec} markOptional />
                        </label>
                        <FieldHelp label={label} text={fieldHelpText(spec)} />
                    </div>
                    <div
                        className={`field-value ${spec.kind === 'hash' ? 'hash-field-value' : ''}`}
                    >
                        {spec.kind === 'enum' ? (
                            <select
                                id={id}
                                value={String(value ?? '')}
                                aria-invalid={issues.some((i) => i.severity === 'error')}
                                aria-describedby={describedBy}
                                title={
                                    spec.values?.find((entry) => entry.value === value)?.description
                                }
                                onChange={(e) => onChange(e.target.value || undefined)}
                            >
                                {(!spec.required ||
                                    !spec.values?.some((entry) => entry.value === value)) && (
                                    <option value={String(value ?? '')} title={String(value ?? '')}>
                                        {value === undefined
                                            ? 'Not set'
                                            : sentenceCase(String(value))}
                                    </option>
                                )}
                                {spec.values?.map((entry) => (
                                    <option
                                        key={entry.value}
                                        value={entry.value}
                                        title={`${entry.value}: ${entry.description}`}
                                    >
                                        {sentenceCase(entry.value)}
                                    </option>
                                ))}
                            </select>
                        ) : spec.kind === 'intArray' && spec.itemRef ? (
                            <ReferenceArrayInput
                                spec={spec}
                                value={value}
                                table={spec.itemRef === 'any' ? undefined : 'item'}
                                onChange={onChange}
                            />
                        ) : spec.kind === 'numberArray' || spec.kind === 'intArray' ? (
                            <NumberArrayInput
                                spec={spec}
                                value={value}
                                onChange={onChange}
                                onResize={onResize}
                                seed={
                                    spec.lengthOf && Array.isArray(siblings[spec.lengthOf])
                                        ? (siblings[spec.lengthOf] as number[])
                                        : undefined
                                }
                                invalid={issues.some((issue) => issue.severity === 'error')}
                                integerValues={
                                    siblings.Type === 'Mobility' &&
                                    (spec.key === 'Values' || spec.key === 'BoostedValues')
                                }
                                stackCounts={
                                    typeof siblings.Type === 'string' &&
                                    (spec.key === 'Values' || spec.key === 'BoostedValues')
                                }
                            />
                        ) : spec.kind === 'string' || spec.kind === 'localeRef' ? (
                            spec.multiline ? (
                                <AutoResizeTextarea
                                    id={id}
                                    aria-required={!!spec.required}
                                    aria-invalid={issues.length > 0}
                                    rows={2}
                                    value={String(value ?? '')}
                                    aria-describedby={describedBy}
                                    onChange={(e) =>
                                        onChange(
                                            !spec.required && !e.target.value
                                                ? undefined
                                                : e.target.value,
                                        )
                                    }
                                />
                            ) : (
                                <input
                                    id={id}
                                    aria-required={!!spec.required}
                                    aria-invalid={issues.length > 0}
                                    aria-describedby={describedBy}
                                    value={String(value ?? '')}
                                    onChange={(e) =>
                                        onChange(
                                            !spec.required && !e.target.value
                                                ? undefined
                                                : e.target.value,
                                        )
                                    }
                                />
                            )
                        ) : (
                            <>
                                {spec.kind === 'hash' ? (
                                    <HashInput
                                        id={id}
                                        aria-label={label}
                                        aria-required={!!spec.required}
                                        aria-invalid={issues.length > 0}
                                        value={
                                            typeof value === 'number' && Number.isFinite(value)
                                                ? value
                                                : ''
                                        }
                                        aria-describedby={describedBy}
                                        onChangeValue={(raw) =>
                                            onChange(raw === '' ? undefined : Number(raw))
                                        }
                                    />
                                ) : (
                                    <NumberInput
                                        id={id}
                                        aria-label={label}
                                        aria-required={!!spec.required}
                                        aria-invalid={issues.length > 0}
                                        inputMode={spec.kind === 'number' ? 'decimal' : 'numeric'}
                                        allowEmpty={!spec.required}
                                        step={numberStep(value, spec, spec.kind !== 'number')}
                                        constraints={spec}
                                        value={
                                            typeof value === 'number' && Number.isFinite(value)
                                                ? value
                                                : ''
                                        }
                                        aria-describedby={describedBy}
                                        onChangeValue={(raw) =>
                                            onChange(raw === '' ? undefined : Number(raw))
                                        }
                                    />
                                )}
                                {spec.kind === 'hash' && typeof value === 'number' && (
                                    <div className="hash-resolution">
                                        <HashIdentity hash={value} table={table} />
                                    </div>
                                )}
                                {spec.kind === 'hash' && (
                                    <button onClick={() => setPicker(true)}>
                                        Pick{' '}
                                        {table === 'class'
                                            ? 'class'
                                            : table === 'itemCategory'
                                              ? 'category'
                                              : 'item'}
                                    </button>
                                )}
                            </>
                        )}
                        <span className="sr-only" id={`${id}-help`}>
                            {fieldHelpText(spec)}
                        </span>
                        {issues.map((issue, i) => (
                            <p key={i} id={errorId(i)} className={issue.severity}>
                                {issue.message}
                            </p>
                        ))}
                    </div>
                </div>
            )}
            {picker && (
                <ManifestPicker
                    title={`Choose ${spec.label ?? spec.key}`}
                    table={table}
                    onClose={() => setPicker(false)}
                    onPick={(entry) => {
                        if (onPickEntry) onPickEntry(entry);
                        else onChange(entry.hash);
                        setPicker(false);
                    }}
                />
            )}
        </Modified>
    );
}
