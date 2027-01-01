import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
    isRecord,
    isSubclassHash,
    validateField,
    type FieldSpec,
    type ValidationIssue,
} from '../../core';
import { CurveEditor } from './CurveEditor';
import { useManifest, type ManifestEntry, type ManifestTable } from '../manifest';
import { manifestTableFor } from '../manifest/types';
import { HashIdentity, ManifestPicker } from './ManifestUI';
import { Modified, FieldHelp, StatusText, fieldHelpText } from './EditorPrimitives';
import { equal, numericDefault, updateNestedField } from '../state/editing';
import { EntityForm } from './EntityForm';
import { numberStep } from './numberStep';
import { ReferenceArrayInput } from './ReferenceArrayInput';
import { NumberInput } from './NumberInput';
import { HashInput } from './HashInput';
import { useIssuesVisible } from './draftValidation';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { sentenceCase } from './textFormat';
import { Segmented } from './Segmented';
import { RowTable } from './RowTable';
import { firstDraft, withDraft, type DraftMap } from './tableStatus';
import { SelectorCombobox } from './SelectorCombobox';
import { selectorOptions } from './selectorOptions';
import {
    canRemoveArrayElement,
    draftMessage,
    isRequiredLeaf,
    keyNote,
    leafState,
    numericInputMode,
    removeArrayElement,
} from './valueState';

/** Extra content a parent places in a field row: a meta-line message and a fixed action slot. */
export interface FieldExtra {
    meta?: { text: string; severity: 'warning' | 'error' } | undefined;
    action?: ReactNode;
}

type Meta = { text: string; severity?: 'warning' | 'error' | undefined };

const savedText = (saved: unknown) =>
    saved === undefined
        ? 'Saved: not set'
        : `Saved: ${typeof saved === 'string' ? saved : JSON.stringify(saved)}`;

/** Help text including enum option descriptions, so they never live only in a tooltip. */
export function fieldHelpWithOptions(spec: FieldSpec): string {
    const base = fieldHelpText(spec);
    if (spec.kind !== 'enum' || !spec.values?.length) return base;
    return `${base}\n\n${spec.values.map((entry) => `${sentenceCase(entry.value)}: ${entry.description}`).join('\n')}`;
}

/** Field labels share space with any key, draft, saved value or validation message. */
function FieldRow({
    id,
    spec,
    meta,
    labelFor = true,
    control,
    action,
    className = '',
}: {
    id: string;
    spec: FieldSpec;
    meta: Meta;
    labelFor?: boolean;
    control: ReactNode;
    action?: ReactNode;
    className?: string;
}) {
    const label = spec.label ?? spec.key;
    return (
        <div className={`field ${className}`}>
            <div className="field-label">
                <div className="field-label-line">
                    {labelFor ? (
                        <label htmlFor={id}>{label}</label>
                    ) : (
                        <span id={`${id}-label`}>{label}</span>
                    )}
                    {spec.published === false && (
                        <span className="field-unpublished">unpublished · not exported</span>
                    )}
                    <FieldHelp label={label} text={fieldHelpWithOptions(spec)} />
                </div>
                <div
                    className="field-meta"
                    id={`${id}-meta`}
                    data-severity={meta.severity}
                    data-empty={!meta.text ? '' : undefined}
                >
                    <StatusText text={meta.text} tone={meta.severity} />
                </div>
            </div>
            <div
                className={`field-value${spec.kind === 'hash' ? ' hash-field-value' : ''}${action ? ' has-action' : ''}`}
            >
                {control}
                {action}
            </div>
        </div>
    );
}

function firstMeta(
    issues: readonly ValidationIssue[],
    draft: string | undefined,
    extra: FieldExtra | undefined,
    modified: boolean,
    saved: unknown,
    note: string,
    prefix: (issue: ValidationIssue) => string = () => '',
): Meta {
    if (draft) return { text: draft, severity: 'error' };
    const issue =
        issues.find((item) => item.severity === 'error') ??
        issues.find((item) => item.severity === 'warning');
    if (issue) return { text: prefix(issue) + issue.message, severity: issue.severity };
    if (extra?.meta) return extra.meta;
    if (modified) return { text: savedText(saved) };
    return { text: note };
}

export function NumberArrayInput({
    spec,
    value,
    onChange,
    stackCounts = false,
    integerValues = false,
    seed,
    onResize,
    invalid,
    compact = false,
    labelPrefix,
    onDraftChange,
}: {
    spec: FieldSpec;
    value: unknown;
    onChange(value: unknown): void;
    /** The first invalid cell draft (`Values index 2: Enter a number…`), or undefined. */
    onDraftChange?(message: string | undefined): void;
    stackCounts?: boolean;
    integerValues?: boolean;
    seed?: number[] | undefined;
    onResize?: ((next: number[] | undefined, removedIndex?: number) => void) | undefined;
    invalid?: boolean;
    /** One inline line of cells, for row tables. */
    compact?: boolean;
    /** Accessible-name prefix for the cells (defaults to the field label). */
    labelPrefix?: string;
}) {
    const cells = useRef(new Map<number, HTMLInputElement>());
    const array = Array.isArray(value) ? (value as number[]) : [];
    const label = spec.label ?? spec.key;
    const name = labelPrefix ?? label;
    const integer = integerValues || spec.kind === 'intArray' || !!spec.items?.integer;
    const set = value !== undefined;
    const optional = !spec.required;
    const unit = stackCounts ? 'stacks' : (spec.indexLabel ?? 'index').toLowerCase();
    // Cells at fixed positions have names of their own, but only once every position is filled.
    const positions =
        spec.positionLabels?.length === array.length ? spec.positionLabels : undefined;
    const cellName = (i: number) =>
        spec.positionLabels
            ? [name, positions?.[i]].filter(Boolean).join(' ')
            : `${name} ${unit} ${stackCounts ? i + 1 : i}`;
    const [drafts, setDrafts] = useState<DraftMap>(() => new Map());
    const report = useRef(onDraftChange);
    report.current = onDraftChange;
    const draft = firstDraft(drafts);
    useEffect(() => {
        report.current?.(draft);
    }, [draft]);
    useEffect(() => () => report.current?.(undefined), []);
    function focusCell(index: number) {
        requestAnimationFrame(() => {
            const input = cells.current.get(index);
            input?.focus();
            input?.select();
        });
    }
    function resize(next: number[] | undefined, removedIndex?: number) {
        if (onResize) onResize(next, removedIndex);
        else onChange(next);
    }
    const addLabel = spec.lengthOf
        ? `+ ${label}`
        : compact && stackCounts
          ? '+ Stack'
          : '+ Add value';
    const removeLabel = `Remove ${label.toLowerCase()}`;
    return (
        <div
            className={`number-array${stackCounts ? ' number-array-stacks' : ''}${compact ? ' number-array-compact' : ''}`}
        >
            {set && (
                <div className="array-elements">
                    {array.map((number, i) => (
                        <div className="array-element" key={i}>
                            <span className="array-index" aria-hidden="true">
                                {spec.positionLabels
                                    ? positions?.[i]
                                    : stackCounts
                                      ? `${i + 1}×`
                                      : i}
                            </span>
                            <NumberInput
                                ref={(input) => {
                                    if (input) cells.current.set(i, input);
                                    else cells.current.delete(i);
                                }}
                                inputMode={numericInputMode(spec.items, integer)}
                                aria-label={cellName(i)}
                                step={numberStep(number, spec.items, integer)}
                                aria-invalid={invalid}
                                constraints={spec.items}
                                steppers={!compact}
                                value={Number.isFinite(number) ? number : ''}
                                onDraftChange={(raw) =>
                                    setDrafts((current) =>
                                        withDraft(
                                            current,
                                            String(i),
                                            raw === undefined
                                                ? undefined
                                                : `${cellName(i)}: ${draftMessage(number)}`,
                                        ),
                                    )
                                }
                                onCommit={(next) => {
                                    if (next === undefined) return;
                                    onChange(array.map((n, index) => (index === i ? next : n)));
                                }}
                            />
                            {!spec.lengthOf && (
                                <button
                                    type="button"
                                    className="icon-button array-remove"
                                    aria-label={`Remove ${cellName(i)}`}
                                    disabled={!canRemoveArrayElement(spec, array.length)}
                                    onClick={() => resize(removeArrayElement(spec, array, i), i)}
                                >
                                    ×
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}
            <div className="array-actions">
                {spec.lengthOf ? (
                    // A parallel array has no per-cell ×: one fixed slot adds or removes it whole.
                    optional && (
                        <button
                            type="button"
                            className="array-toggle"
                            // A form reserves the wider of the two labels so toggling moves
                            // nothing beside it; a row-table line ends at the button.
                            {...(compact
                                ? {}
                                : {
                                      style: {
                                          minInlineSize: `${Math.max(addLabel.length, removeLabel.length) + 3}ch`,
                                      },
                                  })}
                            onClick={() => {
                                if (set) resize(undefined);
                                else {
                                    const next = seed
                                        ? [...seed]
                                        : Array.from({ length: spec.minItems ?? 1 }, () =>
                                              numericDefault(spec, true),
                                          );
                                    onChange(next);
                                    focusCell(0);
                                }
                            }}
                        >
                            {set ? removeLabel : addLabel}
                        </button>
                    )
                ) : (
                    // Other arrays: removing the last cell (×) unsets an optional array.
                    <button
                        type="button"
                        disabled={spec.maxItems !== undefined && array.length >= spec.maxItems}
                        onClick={() => {
                            const next = set
                                ? [...array, numericDefault(spec, true)]
                                : [numericDefault(spec, true)];
                            resize(next);
                            focusCell(next.length - 1);
                        }}
                    >
                        {addLabel}
                    </button>
                )}
            </div>
        </div>
    );
}

/** `{ pve, pvp? }` in one row: PvE and PvP side by side, one help button and one meta line. */
function ActivityRow({
    id,
    spec,
    value,
    saved,
    fieldPath,
    issues,
    revertTogether,
    modified,
    onChange,
}: {
    id: string;
    spec: FieldSpec;
    value: unknown;
    saved: unknown;
    fieldPath: string;
    issues: ValidationIssue[];
    revertTogether: boolean;
    modified: boolean;
    onChange(value: unknown): void;
}) {
    const [drafts, setDrafts] = useState<DraftMap>(() => new Map());
    const draft = firstDraft(drafts);
    const leaves = spec.entity!.fields;
    const current = isRecord(value) ? value : {};
    const previous = isRecord(saved) ? saved : {};
    const note = keyNote(spec, !spec.required);
    const leafLabel = (path: string) => {
        const key = path.slice(spec.key.length + 1);
        const leaf = leaves.find((item) => item.key === key);
        return leaf ? `${leaf.label ?? leaf.key}: ` : '';
    };
    const meta = firstMeta(issues, draft, undefined, modified, saved, note, (issue) =>
        leafLabel(issue.path),
    );
    return (
        <FieldRow
            id={id}
            spec={spec}
            meta={meta}
            labelFor={false}
            className="activity-field"
            control={
                <div className="activity-pair" role="group" aria-labelledby={`${id}-label`}>
                    {leaves.map((leaf) => {
                        const leafValue = current[leaf.key];
                        const state = leafState(leaf, leafValue, current, leaves);
                        const leafId = `${id}-${leaf.key}`;
                        const leafIssues = issues.filter(
                            (issue) => issue.path === `${spec.key}.${leaf.key}`,
                        );
                        // An inherited leaf names its source ("= PvE") from fallbackTo metadata.
                        const inherits =
                            state.inherited !== undefined && leaf.fallbackTo !== undefined
                                ? (leaves.find((item) => item.key === leaf.fallbackTo)?.label ??
                                  leaf.fallbackTo)
                                : undefined;
                        return (
                            <span
                                className="activity-cell"
                                key={leaf.key}
                                data-field={`${fieldPath}.${leaf.key}`}
                                data-inherits={inherits}
                                {...(inherits !== undefined
                                    ? {
                                          style: {
                                              '--inherit-label': JSON.stringify(inherits),
                                              '--inherit-ch': inherits.length,
                                          } as CSSProperties,
                                      }
                                    : {})}
                                data-modified={
                                    !revertTogether && !equal(leafValue, previous[leaf.key])
                                        ? true
                                        : undefined
                                }
                            >
                                <label htmlFor={leafId}>{leaf.label ?? leaf.key}</label>
                                <NumberInput
                                    id={leafId}
                                    aria-label={`${spec.label ?? spec.key} ${leaf.label ?? leaf.key}`}
                                    aria-describedby={`${id}-meta`}
                                    aria-invalid={leafIssues.length > 0 || undefined}
                                    aria-required={isRequiredLeaf(leaf) || undefined}
                                    {...(state.inherited !== undefined
                                        ? {
                                              'aria-description': `Inherits ${inherits ?? leaf.fallbackTo}: ${state.inherited}`,
                                          }
                                        : {})}
                                    placeholder={state.placeholder}
                                    clearable={!isRequiredLeaf(leaf)}
                                    inherited={state.inherited}
                                    inputMode={numericInputMode(leaf, leaf.kind === 'int')}
                                    allowEmpty={!isRequiredLeaf(leaf)}
                                    step={numberStep(
                                        leafValue ?? state.inherited,
                                        leaf,
                                        leaf.kind !== 'number',
                                    )}
                                    constraints={leaf}
                                    value={
                                        typeof leafValue === 'number' && Number.isFinite(leafValue)
                                            ? leafValue
                                            : ''
                                    }
                                    onDraftChange={(raw) =>
                                        setDrafts((current) =>
                                            withDraft(
                                                current,
                                                leaf.key,
                                                raw === undefined
                                                    ? undefined
                                                    : `${leaf.label ?? leaf.key}: ${draftMessage(leafValue)}`,
                                            ),
                                        )
                                    }
                                    onCommit={(next) => {
                                        const result = updateNestedField(current, leaf.key, next);
                                        onChange(
                                            !spec.required && !Object.keys(result).length
                                                ? undefined
                                                : result,
                                        );
                                    }}
                                />
                            </span>
                        );
                    })}
                </div>
            }
        />
    );
}

/** Hash field: input, Pick button and an identity slot that is always rendered (no shifts). */
function HashRow({
    id,
    spec,
    value,
    table,
    referenceName,
    issues,
    onChange,
    onPick,
}: {
    id: string;
    spec: FieldSpec;
    value: unknown;
    table: ManifestTable | undefined;
    referenceName: string;
    issues: ValidationIssue[];
    onChange(value: unknown): void;
    onPick(): void;
}) {
    const { lookup, status } = useManifest();
    const label = spec.label ?? spec.key;
    const hash = typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    const entry = hash === undefined ? undefined : lookup(hash, table);
    return (
        <div className="hash-row">
            <HashInput
                id={id}
                aria-label={label}
                aria-required={isRequiredLeaf(spec)}
                aria-invalid={issues.length > 0}
                aria-describedby={`${id}-meta`}
                placeholder={isRequiredLeaf(spec) ? 'Required' : '—'}
                value={hash ?? ''}
                onChangeValue={(raw) => onChange(raw === '' ? undefined : Number(raw))}
            />
            <button type="button" onClick={onPick}>
                Pick {referenceName}
            </button>
            <div className="hash-identity-slot" aria-live="polite">
                {hash === undefined ? (
                    <span className="muted">Not set</span>
                ) : entry ? (
                    <HashIdentity hash={hash} table={table} compact />
                ) : status.state === 'loading' ? (
                    <span className="identity-skeleton" aria-label="Resolving hash" />
                ) : hash === 0 ? (
                    <span className="warning">Unset (0)</span>
                ) : (
                    <span className="muted">
                        {status.state === 'ready' ? 'Not in manifest' : 'Manifest unavailable'}
                    </span>
                )}
            </div>
        </div>
    );
}

export function FieldInput({
    spec,
    value,
    saved,
    siblings,
    siblingSpecs = [],
    file,
    path,
    fieldPath = spec.key,
    modified,
    revertTitle,
    onRevert,
    revertTogether = false,
    onChange,
    onPickEntry,
    onResize,
    manifestTable,
    abilities = [],
    supers = [],
    overrides = [],
    extra,
}: {
    spec: FieldSpec;
    value: unknown;
    saved?: unknown;
    siblings: Record<string, unknown>;
    /** The other fields of the same object, for `fallbackTo` labels and placeholders. */
    siblingSpecs?: readonly FieldSpec[];
    file: string;
    path: string;
    fieldPath?: string;
    modified?: boolean | undefined;
    revertTitle?: string | undefined;
    onRevert?(): void;
    revertTogether?: boolean;
    onChange(value: unknown): void;
    /** Replaces the default pick behaviour (setting only this hash). */
    onPickEntry?(entry: ManifestEntry): void;
    onResize?: ((next: number[] | undefined, removedIndex?: number) => void) | undefined;
    manifestTable?: ManifestTable | undefined;
    abilities?: readonly Record<string, unknown>[];
    supers?: readonly Record<string, unknown>[];
    /** The overrides registered in this stat, for selectors that name another override. */
    overrides?: readonly Record<string, unknown>[];
    extra?: FieldExtra | undefined;
}) {
    const id = useId();
    const [picker, setPicker] = useState(false);
    const [draft, setDraft] = useState<string>();
    const showIssues = useIssuesVisible(fieldPath);
    const issues =
        showIssues && spec.kind !== 'curve' && spec.kind !== 'objectArray'
            ? validateField(spec, value, siblings)
            : [];
    const changed = modified ?? !equal(value, saved);
    const label = spec.label ?? spec.key;
    const table =
        manifestTable ??
        manifestTableFor(spec.refTypeField ? siblings[spec.refTypeField] : spec.itemRef);
    const options = selectorOptions(spec, abilities, supers, overrides);
    const referenceName =
        table === 'equipableItemSet'
            ? 'armor set'
            : table === 'sandboxPerk'
              ? 'sandbox perk'
              : table === 'itemCategory'
                ? 'category'
                : table === 'class'
                  ? 'class'
                  : spec.itemRef === 'subclass'
                    ? 'subclass'
                    : 'item';
    const nested = spec.entity;
    const state = leafState(spec, value, siblings, siblingSpecs);
    const meta = firstMeta(issues, draft, extra, changed, saved, state.note);
    const errorIssues = issues.some((issue) => issue.severity === 'error');
    const enumValues = spec.kind === 'enum' ? (spec.values ?? []) : [];
    // Leaving an optional enum unset means no restriction, so the choice says so ("Any posture").
    const unsetLabel = spec.required ? 'Not set' : `Any ${label.toLowerCase()}`;
    const enumChoices = [
        ...(spec.required ? [] : [{ value: '', label: unsetLabel }]),
        ...enumValues.map((entry) => ({
            value: entry.value,
            label: sentenceCase(entry.value),
            description: entry.description,
        })),
    ];
    // Segmented (a labelled radio group) only when it has 2–4 choices and the stored value is one
    // of them; otherwise a <select> that the row label points at.
    const segmentedEnum =
        spec.kind === 'enum' &&
        enumChoices.length <= 4 &&
        (value === undefined || enumValues.some((entry) => entry.value === value));
    function leafControl(): ReactNode {
        if (spec.kind === 'enum') {
            const values = enumValues;
            const choices = enumChoices;
            if (segmentedEnum)
                return (
                    <Segmented
                        id={id}
                        label={label}
                        value={value === undefined ? '' : String(value)}
                        options={choices}
                        fallbackSelect
                        invalid={errorIssues}
                        describedBy={`${id}-meta`}
                        onChange={(next) => onChange(next || undefined)}
                    />
                );
            return (
                <select
                    id={id}
                    value={String(value ?? '')}
                    aria-invalid={errorIssues}
                    aria-describedby={`${id}-meta`}
                    onChange={(e) => onChange(e.target.value || undefined)}
                >
                    {(!spec.required || !values.some((entry) => entry.value === value)) && (
                        <option value={String(value ?? '')}>
                            {value === undefined ? unsetLabel : sentenceCase(String(value))}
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
        if (spec.kind === 'intArray' && spec.itemRef)
            return (
                <ReferenceArrayInput
                    spec={spec}
                    value={value}
                    table={
                        spec.itemRef === 'any'
                            ? undefined
                            : (manifestTableFor(spec.itemRef) ?? 'item')
                    }
                    describedBy={`${id}-meta`}
                    onNotice={setDraft}
                    onChange={onChange}
                />
            );
        if (spec.kind === 'numberArray' || spec.kind === 'intArray')
            return (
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
                    invalid={errorIssues}
                    integerValues={
                        !!spec.integerWhen &&
                        siblings[spec.integerWhen.key] === spec.integerWhen.value
                    }
                    stackCounts={!!spec.stackCounts}
                    onDraftChange={setDraft}
                />
            );
        if (spec.kind === 'string' || spec.kind === 'localeRef') {
            // Author-only text (never exported) is a quiet one-line note until it holds text.
            const authorNote = spec.exported === false;
            const props = {
                id,
                'aria-required': isRequiredLeaf(spec),
                'aria-invalid': issues.length > 0,
                'aria-describedby': `${id}-meta`,
                placeholder: isRequiredLeaf(spec)
                    ? ''
                    : authorNote
                      ? 'Add a note (not exported)'
                      : '—',
                value: String(value ?? ''),
            };
            const update = (text: string) => onChange(!spec.required && !text ? undefined : text);
            // Single-line values wrap instead of scrolling, so a long name or locale ID always
            // shows every character (V1); Enter never inserts a line break.
            return spec.multiline ? (
                <AutoResizeTextarea
                    {...props}
                    rows={authorNote ? 1 : 2}
                    {...(authorNote ? { className: 'author-note' } : {})}
                    onChange={(e) => update(e.target.value)}
                />
            ) : (
                <AutoResizeTextarea
                    {...props}
                    rows={1}
                    className={`single-line-text${authorNote ? ' author-note' : ''}`}
                    spellCheck={spec.kind !== 'localeRef'}
                    onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                    }}
                    onChange={(e) => update(e.target.value.replace(/[\r\n]+/g, ' '))}
                />
            );
        }
        if (spec.kind === 'hash' && options)
            return (
                <SelectorCombobox
                    id={id}
                    label={label}
                    value={value}
                    options={options}
                    itemRef={spec.itemRef}
                    unsetLabel={spec.unsetLabel}
                    invalid={errorIssues}
                    describedBy={`${id}-meta`}
                    onDraftChange={setDraft}
                    onCommit={onChange}
                />
            );
        if (spec.kind === 'hash')
            return (
                <HashRow
                    id={id}
                    spec={spec}
                    value={value}
                    table={table}
                    referenceName={referenceName}
                    issues={issues}
                    onChange={onChange}
                    onPick={() => setPicker(true)}
                />
            );
        return (
            <NumberInput
                id={id}
                aria-label={label}
                aria-required={isRequiredLeaf(spec)}
                aria-invalid={issues.length > 0}
                aria-describedby={`${id}-meta`}
                placeholder={state.placeholder}
                clearable={state.clearable || (!isRequiredLeaf(spec) && value !== undefined)}
                inherited={state.inherited}
                inputMode={numericInputMode(spec, spec.kind !== 'number')}
                allowEmpty={!isRequiredLeaf(spec)}
                step={numberStep(value, spec, spec.kind !== 'number')}
                constraints={spec}
                value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
                onDraftChange={(raw) =>
                    setDraft(raw === undefined ? undefined : draftMessage(value))
                }
                onCommit={onChange}
            />
        );
    }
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
            {spec.activityValue && nested ? (
                <ActivityRow
                    id={id}
                    spec={spec}
                    value={value}
                    saved={saved}
                    fieldPath={fieldPath}
                    issues={issues}
                    revertTogether={revertTogether}
                    modified={changed}
                    onChange={onChange}
                />
            ) : spec.kind === 'objectArray' && nested ? (
                <RowTable
                    spec={spec}
                    value={value}
                    saved={saved}
                    siblings={siblings}
                    fieldPath={fieldPath}
                    abilities={abilities}
                    supers={supers}
                    overrides={overrides}
                    onChange={onChange}
                />
            ) : spec.kind === 'object' && nested ? (
                <fieldset className="nested-group">
                    <legend>
                        <span className="field-label-line">
                            <span>{label}</span>
                            <FieldHelp label={label} text={fieldHelpText(spec)} />
                        </span>
                        <span className="field-meta">
                            {issues.find((issue) => issue.path === spec.key)?.message ??
                                keyNote(spec, !spec.required)}
                        </span>
                    </legend>
                    <EntityForm
                        spec={nested}
                        value={isRecord(value) ? value : {}}
                        saved={isRecord(saved) ? saved : {}}
                        file={file}
                        path={path}
                        fieldPrefix={`${fieldPath}.`}
                        abilities={abilities}
                        supers={supers}
                        overrides={overrides}
                        onChange={(next) =>
                            onChange(!spec.required && !Object.keys(next).length ? undefined : next)
                        }
                    />
                </fieldset>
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
                <FieldRow
                    id={id}
                    spec={spec}
                    meta={meta}
                    labelFor={!segmentedEnum}
                    control={leafControl()}
                    action={extra?.action}
                />
            )}
            {picker && (
                <ManifestPicker
                    title={`Choose ${label}`}
                    table={table}
                    filter={
                        spec.itemRef === 'subclass'
                            ? (entry) => !!entry.isSubclass && isSubclassHash(entry.hash)
                            : undefined
                    }
                    onlyMatching={spec.itemRef === 'subclass'}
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
