import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { isRecord, validateField, type FieldSpec, type ValidationIssue } from '../../core';
import {
    equal,
    fieldDefault,
    savedRowMatch,
    updateNestedField,
    updateParallelArrays,
} from '../state/editing';
import { useIssuesVisible } from './draftValidation';
import { FieldHelp, StatusText, fieldHelpText } from './EditorPrimitives';
import { FieldInput, NumberArrayInput, fieldHelpWithOptions } from './FieldInput';
import { ItemMenu } from './ItemMenu';
import { NumberInput } from './NumberInput';
import { Segmented } from './Segmented';
import { SelectorCombobox } from './SelectorCombobox';
import { selectorOptions } from './selectorOptions';
import { hasRareFields, readPath, rowLayout, visibleLayout, type SelectorCell } from './rowLayout';
import { draftMessage, isRequiredLeaf, leafState, numericInputMode } from './valueState';
import { numberStep } from './numberStep';
import { sentenceCase, singular } from './textFormat';
import { carryRowKey, createRowKeyState, rowKeys, type RowKeyState } from './rowKeys';
import { tableStatus, withDraft, type DraftMap } from './tableStatus';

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
 * (`rowLayout`). Each row is a card of two bands: what it matches (the selector line, on a raised
 * strip) and what it sets (an activity-value matrix with its column names directly above the PvE
 * and PvP cells, transposed by a container query in narrow panes, then labelled lines for arrays).
 * Row controls live in menus, the sticky header holds `+ {row}` beside the title and a reserved
 * status line (`tableStatus`: the focused cell's draft, any draft, undo, then the first table
 * issue), and every cell keeps its `data-field` path for issue and change navigation. Rows are
 * keyed by identity (`rowKeys`), never by position, so a draft never moves to a neighbouring row.
 */
export function RowTable({
    spec,
    value,
    saved,
    siblings,
    fieldPath,
    abilities,
    supers,
    overrides,
    onChange,
}: {
    spec: FieldSpec;
    value: unknown;
    saved: unknown;
    siblings: Record<string, unknown>;
    fieldPath: string;
    abilities: readonly Record<string, unknown>[];
    supers: readonly Record<string, unknown>[];
    overrides: readonly Record<string, unknown>[];
    onChange(value: unknown): void;
}) {
    const entity = spec.entity!;
    const layout = useMemo(() => rowLayout(entity), [entity]);
    const [showRare, setShowRare] = useState(false);
    // Rare fields that have had a value stay, so clearing one to retype it never removes the input.
    const usedRare = useRef(new Set<string>());
    // A rule names another override of the stat, never the one it belongs to.
    const others = useMemo(
        () => overrides.filter((entry) => entry.Hash !== siblings.Hash),
        [overrides, siblings.Hash],
    );
    const rows: unknown[] = Array.isArray(value) ? value : [];
    const savedRows: unknown[] = Array.isArray(saved) ? saved : [];
    const label = spec.label ?? spec.key;
    const rowName = singular(label);
    const lowerRow = rowName.toLowerCase();
    const root = useRef<HTMLDivElement>(null);
    const focusedRow = useRef<number | null>(null);
    const keyState = useRef<RowKeyState>(null);
    keyState.current ??= createRowKeyState();
    const keys = rowKeys(keyState.current, rows);
    const [drafts, setDrafts] = useState<DraftMap>(() => new Map());
    const [focusedCell, setFocusedCell] = useState<string>();
    const reportDraft = (cell: string, message: string | undefined) =>
        setDrafts((current) => withDraft(current, cell, message));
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
    // Messages are stored without their row number and labelled here, so a row that moves (a
    // delete or move above it) always shows its current number.
    const labelledDrafts: DraftMap = new Map(
        [...drafts].map(([cell, message]) => [
            cell,
            `${rowName} ${keys.indexOf(cell.slice(0, cell.indexOf(':'))) + 1} · ${message}`,
        ]),
    );
    const status = tableStatus({
        drafts: labelledDrafts,
        focused: focusedCell,
        undo: undo ? `Deleted ${lowerRow} ${undo.index + 1}` : undefined,
        issue: firstIssue
            ? {
                  text:
                      describe(firstIssue) +
                      (issues.length > 1 ? ` (+${issues.length - 1} more)` : ''),
                  tone: firstIssue.severity,
              }
            : undefined,
        idle: entity.orderSensitive && rows.length > 1 ? 'Applied in order' : '',
    });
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

    /**
     * Characters of a selector's stored name. Each selector's flex basis grows with it, so a long
     * stored name wraps the selector line instead of being cut off (V1). It depends on the stored
     * value only, never on the text being typed.
     */
    function selectorChars(cell: SelectorCell, stored: unknown): number {
        if (stored === undefined) return 0;
        const option = selectorOptions(cell.field, abilities, supers, others)?.find(
            (entry) => entry.hash === stored,
        );
        return option
            ? option.name.length + (option.note ? option.note.length + 1 : 0)
            : cell.field.kind === 'enum'
              ? sentenceCase(String(stored)).length
              : String(stored).length;
    }
    /** "Towering Barricade - Arc · Any subclass": the selectors of a saved row, for Revert labels. */
    function rowSummary(saved: Record<string, unknown>): string {
        const parts = layout.selectors.flatMap(({ field, path }) => {
            const stored = readPath(saved, path);
            if (stored === undefined) return [];
            const option = selectorOptions(field, abilities, supers, others)?.find(
                (entry) => entry.hash === stored,
            );
            const name = option
                ? `${option.name}${option.note ? ` ${option.note}` : ''}`
                : typeof stored === 'number'
                  ? `#${stored}`
                  : sentenceCase(String(stored));
            return [
                field.unsetLabel ? `${(field.label ?? field.key).toLowerCase()} ${name}` : name,
            ];
        });
        const first = layout.selectors[0]?.field;
        return parts.length
            ? parts.join(' · ')
            : `any ${(first?.label ?? first?.key ?? 'value').toLowerCase()}`;
    }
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
        carryRowKey(keyState.current!, rows[index], next);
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
    // Each column's help sits on the first row that shows it, so a malformed first row (a repair
    // card) or a row without a rare column never takes the help button with it.
    const parts = rows.map((row, index) => {
        if (!isRecord(row)) return undefined;
        const part = visibleLayout(
            layout,
            row,
            (path) => showRare || usedRare.current.has(`${keys[index]}:${path}`),
        );
        for (const { path, field } of [
            ...part.selectors,
            ...part.lines,
            ...(part.matrix?.columns ?? []).map((column) => ({ path: column.key, field: column })),
        ])
            if (field.rare && readPath(row, path) !== undefined)
                usedRare.current.add(`${keys[index]}:${path}`);
        return part;
    });
    const helpRow = (column: FieldSpec) =>
        parts.findIndex((part) => part?.matrix?.columns.includes(column));

    return (
        <div
            className={`row-table${matrix ? ' has-matrix' : ''}`}
            ref={root}
            data-field={fieldPath}
            style={cellStyle({ 'rt-label-ch': leafLabelChars })}
            onFocus={(event) => {
                const cell = (event.target as Element).closest<HTMLElement>('[data-cell]');
                setFocusedCell(cell?.dataset.cell);
            }}
            onBlur={(event) => {
                if (!root.current?.contains(event.relatedTarget as Node | null)) {
                    focusedRow.current = null;
                    setFocusedCell(undefined);
                }
            }}
        >
            <div className="rt-head">
                <div className="rt-title">
                    <strong>{label}</strong>
                    <span className="muted mono">{rows.length}</span>
                    <FieldHelp label={label} text={tableHelp} />
                </div>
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
                {hasRareFields(layout) && (
                    <button
                        type="button"
                        className="rt-more"
                        aria-pressed={showRare}
                        title={`Show the seldom used fields on every ${lowerRow}. Fields with a value always show.`}
                        onClick={() => setShowRare((current) => !current)}
                    >
                        More fields
                    </button>
                )}
                <div className={`rt-status ${status.tone}`} role="status">
                    <StatusText className="rt-status-text" text={status.text} tone={status.tone} />
                    <button
                        type="button"
                        className="rt-undo"
                        hidden={!undo}
                        aria-label={undo ? `Undo delete of ${lowerRow} ${undo.index + 1}` : 'Undo'}
                        onClick={restore}
                    >
                        Undo
                    </button>
                </div>
            </div>
            <ol className="rt-rows">
                {rows.map((row, index) => {
                    const rowKey = keys[index]!;
                    if (!isRecord(row))
                        return (
                            <li
                                className="rt-row rt-row-broken"
                                key={rowKey}
                                data-row-index={index}
                            >
                                <p className="error">
                                    Expected an object. Remove this {lowerRow} and add a new one.
                                </p>
                                <button type="button" onClick={() => remove(index)}>
                                    Remove {lowerRow} {index + 1}
                                </button>
                            </li>
                        );
                    const match = savedRowMatch(rows, savedRows, row, entity.uniqueKey, index);
                    const original = match?.row;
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
                    const { selectors, matrix, lines } = parts[index]!;
                    const columnCount = matrix?.columns.length ?? 0;
                    // Selectors flattened from a match object read as a condition ("When …").
                    const conditional = selectors.some((cell) => cell.parent !== undefined);
                    return (
                        <li
                            className="rt-row"
                            key={rowKey}
                            data-row-index={index}
                            data-cols={columnCount}
                            style={cellStyle({ 'rt-cols': columnCount })}
                            data-field={rowPath}
                            data-invalid={
                                rowIssues.some((issue) => issue.severity === 'error') || undefined
                            }
                            data-added={!original || undefined}
                            aria-label={`${rowName} ${index + 1}`}
                            onFocusCapture={() => (focusedRow.current = index)}
                        >
                            <div className={`rt-selector-line${conditional ? ' has-when' : ''}`}>
                                {/* One menu per row on its index: move, duplicate, revert and delete. */}
                                <ItemMenu
                                    label={`${rowName} ${index + 1} actions`}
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
                                        {
                                            label: `Duplicate ${lowerRow}`,
                                            onSelect: () =>
                                                insertRow(index + 1, structuredClone(row)),
                                        },
                                        {
                                            label:
                                                match?.fallback && original
                                                    ? `Revert ${lowerRow} ${index + 1} (restores ${rowSummary(original)})`
                                                    : `Revert ${lowerRow} ${index + 1}`,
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
                                {conditional && (
                                    <span className="rt-when" aria-hidden="true">
                                        When
                                    </span>
                                )}
                                <div className="rt-selectors">
                                    {selectors.map((cell, position) => (
                                        <div
                                            className={`rt-selector${cell.field.unsetLabel ? ' rt-selector-named' : ''}`}
                                            key={cell.path}
                                            style={cellStyle({
                                                'sel-ch': selectorChars(
                                                    cell,
                                                    readPath(row, cell.path),
                                                ),
                                            })}
                                            data-cell={`${rowKey}:${cell.path}`}
                                            data-field={`${rowPath}.${cell.path}`}
                                            data-modified={changed(cell.path) || undefined}
                                        >
                                            {cell.field.unsetLabel && (
                                                <span
                                                    className="rt-selector-name"
                                                    aria-hidden="true"
                                                >
                                                    {cell.field.label ?? cell.field.key}
                                                </span>
                                            )}
                                            <SelectorCellControl
                                                cell={cell}
                                                first={position === 0}
                                                value={readPath(row, cell.path)}
                                                rowLabel={`${rowName} ${index + 1}`}
                                                invalid={cellIssue(cell.path)}
                                                abilities={abilities}
                                                supers={supers}
                                                overrides={others}
                                                onDraftChange={(message) =>
                                                    reportDraft(`${rowKey}:${cell.path}`, message)
                                                }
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
                            </div>
                            {matrix && (
                                <div className="rt-matrix">
                                    {/* Transposed tables name the activity columns here, right
                                        above the first pair of cells (row 2 of the grid). */}
                                    <div className="rt-leaf-head" aria-hidden="true">
                                        {matrix.rows.map((leaf) => (
                                            <span key={leaf.key}>{leaf.label ?? leaf.key}</span>
                                        ))}
                                    </div>
                                    {matrix.rows.map((leaf, leafIndex) => (
                                        <span
                                            key={leaf.key}
                                            className="rt-leaf-label"
                                            aria-hidden="true"
                                            style={cellStyle({ nr: leafIndex + 2 })}
                                        >
                                            {leaf.label ?? leaf.key}
                                        </span>
                                    ))}
                                    {matrix.columns.map((column, columnIndex) => {
                                        const activity = isRecord(row[column.key])
                                            ? row[column.key]
                                            : {};
                                        const leaves = column.entity!.fields;
                                        // Each value is named in the row it belongs to, above
                                        // its cells; the first valid row also carries the help
                                        // buttons.
                                        return [
                                            <span
                                                key={`${column.key}-label`}
                                                className={`rt-col-label${columnIndex === 0 ? ' rt-col-first' : ''}`}
                                                style={cellStyle({
                                                    nc: columnIndex + 2,
                                                    tr: columnIndex === 0 ? 1 : 2 * columnIndex + 2,
                                                })}
                                            >
                                                <span className="rt-col-name" aria-hidden="true">
                                                    {column.label ?? column.key}
                                                </span>
                                                {index === helpRow(column) && (
                                                    <FieldHelp
                                                        label={column.label ?? column.key}
                                                        text={fieldHelpText(column)}
                                                    />
                                                )}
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
                                                        data-cell={`${rowKey}:${path}`}
                                                        data-field={`${rowPath}.${path}`}
                                                        data-modified={changed(path) || undefined}
                                                        style={cellStyle({
                                                            nr: leafIndex + 2,
                                                            nc: columnIndex + 2,
                                                            tr: 2 * columnIndex + 3,
                                                            tc: leafIndex + 1,
                                                        })}
                                                    >
                                                        <span
                                                            className="rt-cell-leaf"
                                                            aria-hidden="true"
                                                        >
                                                            {leaf.label ?? leaf.key}
                                                        </span>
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
                                                                reportDraft(
                                                                    `${rowKey}:${path}`,
                                                                    raw === undefined
                                                                        ? undefined
                                                                        : `${name}: ${draftMessage(cellValue)}`,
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
                            {lines.map(({ field, path }) => (
                                <RowLine
                                    key={path}
                                    cellKey={`${rowKey}:${path}`}
                                    onDraftChange={reportDraft}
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
                                    overrides={others}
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
    overrides,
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
    overrides: readonly Record<string, unknown>[];
    onDraftChange(message: string | undefined): void;
    onChange(next: unknown): void;
}) {
    const { field } = cell;
    const label = field.label ?? field.key;
    const options = selectorOptions(field, abilities, supers, overrides);
    if (field.kind === 'hash' && options)
        return (
            <SelectorCombobox
                label={label}
                value={value}
                options={options}
                itemRef={field.itemRef}
                unsetLabel={field.unsetLabel}
                invalid={invalid}
                inputRef={(input) => {
                    input?.classList.toggle('rt-first', first);
                }}
                onDraftChange={(message) => onDraftChange(message)}
                onCommit={onChange}
            />
        );
    if (field.kind === 'enum') {
        const values = field.values ?? [];
        const unset = field.unsetLabel ?? `Any ${label.toLowerCase()}`;
        const choices = [
            ...(field.required ? [] : [{ value: '', label: unset }]),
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
                        {value === undefined ? unset : String(value)}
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
    cellKey,
    onDraftChange,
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
    overrides,
    onChange,
}: {
    cellKey: string;
    onDraftChange(cell: string, message: string | undefined): void;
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
    overrides: readonly Record<string, unknown>[];
    onChange(next: Record<string, unknown>): void;
}): ReactNode {
    const label = field.label ?? field.key;
    if (field.kind === 'numberArray' || (field.kind === 'intArray' && !field.itemRef)) {
        const hasParallel = fields.some((candidate) => candidate.lengthOf === field.key);
        return (
            <div
                className="rt-line"
                data-cell={cellKey}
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
                    onDraftChange={(message) => onDraftChange(cellKey, message)}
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
                overrides={overrides}
                onChange={(next) => onChange(updateNestedField(row, field.key, next))}
            />
        </div>
    );
}
