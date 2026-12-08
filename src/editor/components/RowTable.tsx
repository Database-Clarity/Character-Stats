import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { isRecord, validateField, type FieldSpec, type ValidationIssue } from '../../core';
import {
    equal,
    fieldDefault,
    savedNestedRow,
    updateNestedField,
    updateParallelArrays,
} from '../state/editing';
import { useIssuesVisible } from './draftValidation';
import { FieldHelp, fieldHelpText } from './EditorPrimitives';
import { FieldInput, NumberArrayInput, fieldHelpWithOptions } from './FieldInput';
import { ItemMenu } from './ItemMenu';
import { NumberInput } from './NumberInput';
import { Segmented } from './Segmented';
import { SelectorCombobox } from './SelectorCombobox';
import { selectorOptions } from './selectorOptions';
import { readPath, rowLayout, type SelectorCell } from './rowLayout';
import { draftMessage, isRequiredLeaf, leafState, numericInputMode } from './valueState';
import { numberStep } from './numberStep';
import { plural, sentenceCase, singular } from './textFormat';

/** A core issue path (`Rules[3].Match.Ability`) relative to its table: row index and sub-path. */
export function issueLocation(key: string, path: string): { index?: number; sub: string } {
    const rest = path.startsWith(key) ? path.slice(key.length) : path;
    const match = /^\[(\d+)\](?:\.(.*))?$/.exec(rest);
    return match ? { index: Number(match[1]), sub: match[2] ?? '' } : { sub: '' };
}

/** Readable label for a row-relative dotted path, from the entity spec. */
function subLabel(fields: readonly FieldSpec[], sub: string): string {
    const labels: string[] = [];
    let current: readonly FieldSpec[] | undefined = fields;
    for (const key of sub.split('.')) {
        const field: FieldSpec | undefined = current?.find((item) => item.key === key);
        if (!field) break;
        labels.push(field.label ?? field.key);
        current = field.entity?.fields;
    }
    return labels.join(' ');
}

const cellStyle = (vars: Record<string, number>): CSSProperties =>
    Object.fromEntries(Object.entries(vars).map(([key, value]) => [`--${key}`, value]));

/**
 * Every `objectArray` renders as a compact row table derived from its entity spec
 * (`rowLayout`): a selector line, an activity-value matrix (PvE and PvP rows under one column per
 * value; transposed by a container query in narrow panes) and full-width lines for arrays.
 * Row controls live in menus, the sticky header holds `+ {row}` and a reserved status line
 * (focused-cell error, then undo, then the first table issue), and every cell keeps its
 * `data-field` path for issue and change navigation.
 */
export function RowTable({
    spec,
    value,
    saved,
    siblings,
    fieldPath,
    abilities,
    supers,
    onChange,
}: {
    spec: FieldSpec;
    value: unknown;
    saved: unknown;
    siblings: Record<string, unknown>;
    fieldPath: string;
    abilities: readonly Record<string, unknown>[];
    supers: readonly Record<string, unknown>[];
    onChange(value: unknown): void;
}) {
    const entity = spec.entity!;
    const layout = useMemo(() => rowLayout(entity), [entity]);
    const rows: unknown[] = Array.isArray(value) ? value : [];
    const savedRows: unknown[] = Array.isArray(saved) ? saved : [];
    const label = spec.label ?? spec.key;
    const rowName = singular(label);
    const lowerRow = rowName.toLowerCase();
    const root = useRef<HTMLDivElement>(null);
    const focusedRow = useRef<number | null>(null);
    const [cellDraft, setCellDraft] = useState<string>();
    const [undo, setUndo] = useState<{ row: unknown; index: number; at: number } | null>(null);
    useEffect(() => {
        if (!undo) return;
        const timer = setTimeout(() => setUndo(null), 8000);
        return () => clearTimeout(timer);
    }, [undo]);
    const showIssues = useIssuesVisible(fieldPath);
    const issues: (ValidationIssue & { index?: number; sub: string })[] = showIssues
        ? validateField(spec, value, siblings).map((issue) => ({
              ...issue,
              ...issueLocation(spec.key, issue.path),
          }))
        : [];
    const describe = (issue: (typeof issues)[number]) =>
        issue.index === undefined
            ? issue.message
            : `${rowName} ${issue.index + 1}${issue.sub ? ` · ${subLabel(entity.fields, issue.sub)}` : ''}: ${issue.message}`;
    const firstIssue = issues.find((issue) => issue.severity === 'error') ?? issues[0];
    const status: { text: string; tone: string } = cellDraft
        ? { text: cellDraft, tone: 'error' }
        : undo
          ? { text: `Deleted ${lowerRow} ${undo.index + 1}`, tone: 'muted' }
          : firstIssue
            ? {
                  text:
                      describe(firstIssue) +
                      (issues.length > 1 ? ` (+${issues.length - 1} more)` : ''),
                  tone: firstIssue.severity,
              }
            : {
                  text: `${plural(rows.length, lowerRow)}${entity.orderSensitive ? ' · applied in order' : ''}`,
                  tone: 'muted',
              };
    const matrix = layout.matrix;
    const leafLabelChars = Math.max(
        3,
        ...(matrix?.rows.map((leaf) => (leaf.label ?? leaf.key).length) ?? []),
    );
    const tableHelp = [
        fieldHelpText(spec),
        ...layout.selectors.map(
            ({ field, parent }) =>
                `${parent ? `${parent.label ?? parent.key} › ` : ''}${field.label ?? field.key}: ${fieldHelpWithOptions(field)}`,
        ),
    ].join('\n\n');

    function focusRow(index: number, selector: string) {
        requestAnimationFrame(() => {
            const target = root.current?.querySelector<HTMLElement>(
                `[data-row-index="${index}"] ${selector}`,
            );
            target?.focus();
            if (target instanceof HTMLInputElement) target.select();
        });
    }
    function replaceRow(index: number, next: Record<string, unknown>) {
        onChange(rows.map((row, i) => (i === index ? next : row)));
    }
    function insertRow(at: number, row: unknown) {
        const next = [...rows];
        next.splice(at, 0, row);
        onChange(next);
        focusRow(at, '.rt-first');
    }
    function newRow() {
        const defaults = fieldDefault({ ...spec, kind: 'object' });
        const unique = entity.fields.find((field) => field.key === entity.uniqueKey);
        if (isRecord(defaults) && unique?.kind === 'enum')
            defaults[unique.key] =
                unique.values?.find(
                    (entry) =>
                        !rows.some((row) => isRecord(row) && row[unique.key] === entry.value),
                )?.value ?? defaults[unique.key];
        return defaults;
    }
    function move(index: number, target: number) {
        const next = [...rows];
        next.splice(target, 0, next.splice(index, 1)[0]);
        onChange(next);
        focusRow(target, '.rt-index');
    }
    function remove(index: number) {
        setUndo({ row: rows[index], index, at: Date.now() });
        onChange(rows.filter((_, i) => i !== index));
        requestAnimationFrame(() =>
            (
                root.current?.querySelector<HTMLElement>(
                    `[data-row-index="${Math.min(index, rows.length - 2)}"] .rt-index`,
                ) ?? root.current?.querySelector<HTMLElement>('.rt-add')
            )?.focus(),
        );
    }
    function restore() {
        if (!undo) return;
        const next = [...rows];
        next.splice(Math.min(undo.index, next.length), 0, undo.row);
        onChange(next);
        focusRow(Math.min(undo.index, next.length - 1), '.rt-index');
        setUndo(null);
    }

    return (
        <div
            className={`row-table${matrix ? ' has-matrix' : ''}`}
            ref={root}
            data-field={fieldPath}
            style={cellStyle({
                'rt-cols': matrix?.columns.length ?? 0,
                'rt-label-ch': leafLabelChars,
            })}
            onBlur={(event) => {
                if (!root.current?.contains(event.relatedTarget as Node | null))
                    focusedRow.current = null;
            }}
        >
            <div className="rt-head" data-cols={matrix?.columns.length ?? 0}>
                <div className="rt-title">
                    <strong>{label}</strong>
                    <span className="muted mono">{rows.length}</span>
                    <FieldHelp label={label} text={tableHelp} />
                    <button
                        type="button"
                        className="rt-add"
                        disabled={spec.maxItems !== undefined && rows.length >= spec.maxItems}
                        onClick={() =>
                            insertRow(
                                focusedRow.current === null
                                    ? rows.length
                                    : Math.min(focusedRow.current + 1, rows.length),
                                newRow(),
                            )
                        }
                    >
                        + {rowName}
                    </button>
                </div>
                {matrix && (
                    <div className="rt-columns">
                        <span className="rt-columns-gutter" aria-hidden="true" />
                        {matrix.columns.map((column) => (
                            <span className="rt-column" key={column.key}>
                                <span className="rt-column-name">{column.label ?? column.key}</span>
                                <FieldHelp
                                    label={column.label ?? column.key}
                                    text={fieldHelpText(column)}
                                />
                            </span>
                        ))}
                    </div>
                )}
                <div className={`rt-status ${status.tone}`} role="status" title={status.text}>
                    <span className="rt-status-text">{status.text}</span>
                    {undo && !cellDraft && (
                        <button type="button" className="rt-undo" onClick={restore}>
                            Undo
                        </button>
                    )}
                </div>
            </div>
            <ol className="rt-rows" data-cols={matrix?.columns.length ?? 0}>
                {rows.map((row, index) => {
                    if (!isRecord(row))
                        return (
                            <li className="rt-row" key={index} data-row-index={index}>
                                <p className="error">
                                    Expected an object. Remove this {lowerRow} and add a new one.
                                </p>
                                <button type="button" onClick={() => remove(index)}>
                                    Remove {lowerRow} {index + 1}
                                </button>
                            </li>
                        );
                    const original = savedNestedRow(
                        rows,
                        savedRows,
                        row,
                        entity.uniqueKey,
                        index,
                    ) as Record<string, unknown> | undefined;
                    const rowIssues = issues.filter((issue) => issue.index === index);
                    const cellIssue = (sub: string) =>
                        rowIssues.some(
                            (issue) =>
                                issue.severity === 'error' &&
                                (issue.sub === sub || issue.sub.startsWith(sub + '.')),
                        );
                    const changed = (path: string) =>
                        !!original && !equal(readPath(row, path), readPath(original, path));
                    const rowPath = `${fieldPath}.${index}`;
                    return (
                        <li
                            className="rt-row"
                            key={index}
                            data-row-index={index}
                            data-field={rowPath}
                            data-invalid={
                                rowIssues.some((issue) => issue.severity === 'error') || undefined
                            }
                            data-added={!original || undefined}
                            aria-label={`${rowName} ${index + 1}`}
                            onFocusCapture={() => (focusedRow.current = index)}
                        >
                            <div className="rt-selector-line">
                                <ItemMenu
                                    label={`Move ${lowerRow} ${index + 1}`}
                                    trigger={
                                        <>
                                            {index + 1}
                                            <span aria-hidden="true"> ▾</span>
                                        </>
                                    }
                                    triggerClassName="rt-index"
                                    actions={[
                                        {
                                            label: 'Move to top',
                                            disabled: index === 0,
                                            onSelect: () => move(index, 0),
                                        },
                                        {
                                            label: 'Move up',
                                            disabled: index === 0,
                                            onSelect: () => move(index, index - 1),
                                        },
                                        {
                                            label: 'Move down',
                                            disabled: index === rows.length - 1,
                                            onSelect: () => move(index, index + 1),
                                        },
                                        {
                                            label: 'Move to bottom',
                                            disabled: index === rows.length - 1,
                                            onSelect: () => move(index, rows.length - 1),
                                        },
                                    ]}
                                />
                                <div className="rt-selectors">
                                    {layout.selectors
                                        .filter(
                                            ({ field }) =>
                                                !field.onlyWhen ||
                                                row[field.onlyWhen.key] === field.onlyWhen.value,
                                        )
                                        .map((cell, position) => (
                                            <div
                                                className="rt-selector"
                                                key={cell.path}
                                                data-field={`${rowPath}.${cell.path}`}
                                                data-modified={changed(cell.path) || undefined}
                                            >
                                                <SelectorCellControl
                                                    cell={cell}
                                                    first={position === 0}
                                                    value={readPath(row, cell.path)}
                                                    rowLabel={`${rowName} ${index + 1}`}
                                                    invalid={cellIssue(cell.path)}
                                                    abilities={abilities}
                                                    supers={supers}
                                                    onDraftChange={setCellDraft}
                                                    onChange={(next) =>
                                                        replaceRow(
                                                            index,
                                                            updateNestedField(row, cell.path, next),
                                                        )
                                                    }
                                                />
                                            </div>
                                        ))}
                                </div>
                                <ItemMenu
                                    label={`${rowName} ${index + 1} actions`}
                                    actions={[
                                        {
                                            label: `Duplicate ${lowerRow}`,
                                            onSelect: () =>
                                                insertRow(index + 1, structuredClone(row)),
                                        },
                                        {
                                            label: `Revert ${lowerRow} ${index + 1}`,
                                            disabled: !original || equal(original, row),
                                            onSelect: () =>
                                                original &&
                                                replaceRow(index, structuredClone(original)),
                                        },
                                        {
                                            label: `Delete ${lowerRow}`,
                                            danger: true,
                                            onSelect: () => remove(index),
                                        },
                                    ]}
                                />
                            </div>
                            {matrix && (
                                <div className="rt-matrix">
                                    {matrix.rows.map((leaf, leafIndex) => (
                                        <span
                                            key={leaf.key}
                                            className="rt-leaf-label"
                                            aria-hidden="true"
                                            style={cellStyle({
                                                nr: leafIndex + 1,
                                                nc: 1,
                                                tr: 1,
                                                tc: leafIndex + 1,
                                            })}
                                        >
                                            {leaf.label ?? leaf.key}
                                        </span>
                                    ))}
                                    {matrix.columns.map((column, columnIndex) => {
                                        const activity = isRecord(row[column.key])
                                            ? row[column.key]
                                            : {};
                                        const leaves = column.entity!.fields;
                                        return [
                                            <span
                                                key={`${column.key}-label`}
                                                className="rt-col-label"
                                                aria-hidden="true"
                                                style={cellStyle({ tr: 2 * columnIndex + 2 })}
                                            >
                                                {column.label ?? column.key}
                                            </span>,
                                            ...matrix.rows.map((leaf, leafIndex) => {
                                                const leafSpec =
                                                    leaves.find((item) => item.key === leaf.key) ??
                                                    leaf;
                                                const cellValue = (
                                                    activity as Record<string, unknown>
                                                )[leaf.key];
                                                const state = leafState(
                                                    leafSpec,
                                                    cellValue,
                                                    activity as Record<string, unknown>,
                                                    leaves,
                                                );
                                                const path = `${column.key}.${leaf.key}`;
                                                const name = `${column.label ?? column.key} ${leaf.label ?? leaf.key}`;
                                                return (
                                                    <div
                                                        key={path}
                                                        className="rt-cell"
                                                        data-field={`${rowPath}.${path}`}
                                                        data-modified={changed(path) || undefined}
                                                        style={cellStyle({
                                                            nr: leafIndex + 1,
                                                            nc: columnIndex + 2,
                                                            tr: 2 * columnIndex + 3,
                                                            tc: leafIndex + 1,
                                                        })}
                                                    >
                                                        <NumberInput
                                                            aria-label={name}
                                                            aria-invalid={
                                                                cellIssue(path) ||
                                                                cellIssue(column.key) ||
                                                                undefined
                                                            }
                                                            {...(state.inherited !== undefined
                                                                ? {
                                                                      'aria-description': `${state.note}: ${state.inherited}`,
                                                                  }
                                                                : {})}
                                                            placeholder={state.placeholder}
                                                            clearable={!isRequiredLeaf(leafSpec)}
                                                            inherited={state.inherited}
                                                            steppers={false}
                                                            allowEmpty={!isRequiredLeaf(leafSpec)}
                                                            inputMode={numericInputMode(
                                                                leafSpec,
                                                                leafSpec.kind === 'int',
                                                            )}
                                                            step={numberStep(
                                                                cellValue ?? state.inherited,
                                                                leafSpec,
                                                                leafSpec.kind !== 'number',
                                                            )}
                                                            constraints={leafSpec}
                                                            value={
                                                                typeof cellValue === 'number' &&
                                                                Number.isFinite(cellValue)
                                                                    ? cellValue
                                                                    : ''
                                                            }
                                                            onDraftChange={(raw) =>
                                                                setCellDraft(
                                                                    raw === undefined
                                                                        ? undefined
                                                                        : `${rowName} ${index + 1} · ${name}: ${draftMessage(cellValue)}`,
                                                                )
                                                            }
                                                            onCommit={(next) => {
                                                                const nextActivity =
                                                                    updateNestedField(
                                                                        activity as Record<
                                                                            string,
                                                                            unknown
                                                                        >,
                                                                        leaf.key,
                                                                        next,
                                                                    );
                                                                replaceRow(
                                                                    index,
                                                                    updateNestedField(
                                                                        row,
                                                                        column.key,
                                                                        Object.keys(nextActivity)
                                                                            .length ||
                                                                            column.required
                                                                            ? nextActivity
                                                                            : undefined,
                                                                    ),
                                                                );
                                                            }}
                                                        />
                                                    </div>
                                                );
                                            }),
                                        ];
                                    })}
                                </div>
                            )}
                            {layout.lines
                                .filter(
                                    ({ field }) =>
                                        !field.onlyWhen ||
                                        row[field.onlyWhen.key] === field.onlyWhen.value,
                                )
                                .map(({ field, path }) => (
                                    <RowLine
                                        key={path}
                                        field={field}
                                        fields={entity.fields}
                                        row={row}
                                        original={original}
                                        rowPath={rowPath}
                                        rowLabel={`${rowName} ${index + 1}`}
                                        invalid={cellIssue(path)}
                                        modified={changed(path)}
                                        abilities={abilities}
                                        supers={supers}
                                        onChange={(next) => replaceRow(index, next)}
                                    />
                                ))}
                        </li>
                    );
                })}
            </ol>
            {!rows.length && (
                <p className="empty-state rt-empty">
                    No {label.toLowerCase()}. Use + {rowName} to add one.
                </p>
            )}
        </div>
    );
}

function SelectorCellControl({
    cell,
    first,
    value,
    rowLabel,
    invalid,
    abilities,
    supers,
    onDraftChange,
    onChange,
}: {
    cell: SelectorCell;
    first: boolean;
    value: unknown;
    rowLabel: string;
    invalid: boolean;
    abilities: readonly Record<string, unknown>[];
    supers: readonly Record<string, unknown>[];
    onDraftChange(message: string | undefined): void;
    onChange(next: unknown): void;
}) {
    const { field } = cell;
    const label = field.label ?? field.key;
    const options = selectorOptions(field, abilities, supers);
    if (field.kind === 'hash' && options)
        return (
            <SelectorCombobox
                label={label}
                value={value}
                options={options}
                itemRef={field.itemRef}
                invalid={invalid}
                inputRef={(input) => {
                    input?.classList.toggle('rt-first', first);
                }}
                onDraftChange={(message) =>
                    onDraftChange(message === undefined ? undefined : `${rowLabel} · ${message}`)
                }
                onCommit={onChange}
            />
        );
    if (field.kind === 'enum') {
        const values = field.values ?? [];
        const choices = [
            ...(field.required ? [] : [{ value: '', label: 'Not set' }]),
            ...values.map((entry) => ({ value: entry.value, label: sentenceCase(entry.value) })),
        ];
        if (choices.length <= 4)
            return (
                <Segmented
                    label={`${rowLabel} ${label}`}
                    value={value === undefined ? '' : String(value)}
                    options={choices}
                    fallbackSelect
                    invalid={invalid}
                    className={first ? 'rt-first-choice' : ''}
                    onChange={(next) => onChange(next || undefined)}
                />
            );
        return (
            <select
                className={first ? 'rt-first' : undefined}
                aria-label={`${rowLabel} ${label}`}
                aria-invalid={invalid || undefined}
                value={String(value ?? '')}
                onChange={(event) => onChange(event.target.value || undefined)}
            >
                {(!field.required || !values.some((entry) => entry.value === value)) && (
                    <option value={String(value ?? '')}>
                        {value === undefined ? `Any ${label.toLowerCase()}` : String(value)}
                    </option>
                )}
                {values.map((entry) => (
                    <option key={entry.value} value={entry.value}>
                        {sentenceCase(entry.value)}
                    </option>
                ))}
            </select>
        );
    }
    return (
        <input
            className={`mono${first ? ' rt-first' : ''}`}
            inputMode="numeric"
            aria-label={`${rowLabel} ${label}`}
            aria-invalid={invalid || undefined}
            placeholder={`Any ${label.toLowerCase()}`}
            value={typeof value === 'number' ? value : ''}
            onChange={(event) => {
                const raw = event.target.value.trim();
                if (raw === '') onChange(undefined);
                else if (/^\d{1,10}$/.test(raw)) onChange(Number(raw));
            }}
        />
    );
}

function RowLine({
    field,
    fields,
    row,
    original,
    rowPath,
    rowLabel,
    invalid,
    modified,
    abilities,
    supers,
    onChange,
}: {
    field: FieldSpec;
    fields: readonly FieldSpec[];
    row: Record<string, unknown>;
    original: Record<string, unknown> | undefined;
    rowPath: string;
    rowLabel: string;
    invalid: boolean;
    modified: boolean;
    abilities: readonly Record<string, unknown>[];
    supers: readonly Record<string, unknown>[];
    onChange(next: Record<string, unknown>): void;
}): ReactNode {
    const label = field.label ?? field.key;
    if (field.kind === 'numberArray' || (field.kind === 'intArray' && !field.itemRef)) {
        const hasParallel = fields.some((candidate) => candidate.lengthOf === field.key);
        return (
            <div
                className="rt-line"
                data-field={`${rowPath}.${field.key}`}
                data-modified={modified || undefined}
            >
                <span className="rt-line-label">
                    {label}
                    <FieldHelp label={label} text={fieldHelpText(field)} />
                </span>
                <NumberArrayInput
                    compact
                    spec={field}
                    value={row[field.key]}
                    invalid={invalid}
                    labelPrefix={label}
                    seed={
                        field.lengthOf && Array.isArray(row[field.lengthOf])
                            ? (row[field.lengthOf] as number[])
                            : undefined
                    }
                    integerValues={
                        !!field.integerWhen &&
                        row[field.integerWhen.key] === field.integerWhen.value
                    }
                    stackCounts={!!field.stackCounts}
                    onChange={(next) =>
                        onChange(
                            hasParallel && Array.isArray(next)
                                ? updateParallelArrays(row, fields, field.key, next as number[])
                                : updateNestedField(row, field.key, next),
                        )
                    }
                    onResize={(next, removedIndex) =>
                        onChange(
                            next === undefined
                                ? updateNestedField(row, field.key, undefined)
                                : updateParallelArrays(row, fields, field.key, next, removedIndex),
                        )
                    }
                />
            </div>
        );
    }
    return (
        <div className="rt-line rt-line-field" aria-label={`${rowLabel} ${label}`}>
            <FieldInput
                spec={field}
                value={row[field.key]}
                saved={original?.[field.key]}
                siblings={row}
                siblingSpecs={fields}
                file=""
                path={`${rowPath}.${field.key}`}
                fieldPath={`${rowPath}.${field.key}`}
                abilities={abilities}
                supers={supers}
                onChange={(next) => onChange(updateNestedField(row, field.key, next))}
            />
        </div>
    );
}
