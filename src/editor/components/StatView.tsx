import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    isRecord,
    movementRulesSpec,
    movementSpec,
    type FieldSpec,
    type StatSource,
    type StatSpec,
} from '../../core';
import { updateProperty, useEditorFile, useEditorSelector } from '../state/store';
import { changeAffectsStat, equal, type ChangeTarget } from '../state/editing';
import { EntityList } from './EntityList';
import { FieldInput } from './FieldInput';
import { LongPage, Collapse, TabRowSlotContext, useDockedContext } from './EditorPrimitives';
import { TextEditor } from './TextEditor';
import { MovementContext, MovementSummary, useMovementScenario } from './MovementContext';
import type { EditorNavigationSelection, NavigationMode } from './navigationHistory';
import { collectionLabel, plural } from './textFormat';
import { useStickyHeaderOffset } from './useStickyHeader';
import { fieldBlocks, isSheetField, outlineCaptioned, outlineSection } from './fieldBlocks';
const emptyFields: Record<string, unknown> = {};

export interface NavigationRequest extends ChangeTarget {
    sequence: number;
    /** Set only when navigating to a pending change (Alt+Up/Down, Changes dock Go to). */
    id?: string;
}
export function StatView({
    spec,
    file,
    movement = false,
    request,
    selection,
    onNavigate,
}: {
    spec: StatSpec;
    file: string;
    movement?: boolean;
    request: NavigationRequest | null;
    selection: EditorNavigationSelection;
    onNavigate(selection: EditorNavigationSelection, mode: NavigationMode): void;
}) {
    const dispatch = useEditorSelector((state) => state.dispatch),
        changes = useEditorSelector(
            (state) => state.changes.filter((change) => changeAffectsStat(change, spec.name)),
            (previous, next) =>
                previous.length === next.length &&
                previous.every((change, i) => change === next[i]),
        ),
        tab = selection.tab,
        selected = selection.itemKey,
        root = useRef<HTMLElement>(null);
    const [tabRowSlot, setTabRowSlot] = useState<HTMLElement | null>(null);
    const working = useEditorFile(file),
        value = isRecord(working) ? working : emptyFields,
        original = useEditorSelector((state) => state.originalValues[file]),
        saved: Record<string, unknown> = isRecord(original) ? original : emptyFields;
    const fields = movement ? value : editableStatFields(value),
        originalFields = movement ? saved : editableStatFields(saved);
    const collectionSpec = spec.collections[tab],
        rawItems = value[tab];
    const items = useMemo(
        () => (Array.isArray(rawItems) ? rawItems.filter(isRecord) : []),
        [rawItems],
    );
    const movementScenario = useMovementScenario();
    const [movementPreviewOpen, setMovementPreviewOpen] = useState(false);
    const movementContext = movement ? (
        <MovementContext value={working} scenario={movementScenario} />
    ) : null;
    const movementSummary = movement ? (
        <MovementSummary value={working} scenario={movementScenario} />
    ) : null;
    function setValue(next: unknown) {
        dispatch({ type: 'set', file, value: next });
    }
    const source = useMemo(
        () =>
            movement
                ? ({
                      Hash: 0,
                      Name: spec.name,
                      Fields: Object.fromEntries(
                          spec.fields.map((field) => [field.key, value[field.key]]),
                      ),
                  } as StatSource)
                : ((value.Fields === fields
                      ? value
                      : { ...value, Fields: fields }) as unknown as StatSource),
        [movement, spec, value, fields],
    );
    useEffect(() => {
        if (!request || request.stat !== spec.name || tab !== request.tab) return;
        // A jump to a whole stat or tab names no item, so it lands whatever the list has selected
        // (desktop selects the first item of a collection tab on its own).
        const wholeTab = !request.field && request.itemKey === undefined;
        if (!wholeTab && selected !== (request.itemKey ?? null)) return;
        const timer = setTimeout(() => {
            if (wholeTab) {
                // Jumping to a whole stat or tab: land on its tab.
                root.current
                    ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
                    ?.focus({ preventScroll: true });
                return;
            }
            // Validation paths can point below the deepest control, so use the closest ancestor.
            const field = Array.from(
                root.current?.querySelectorAll<HTMLElement>('[data-field]') ?? [],
            )
                .filter(
                    (el) =>
                        el.dataset.field === request.field ||
                        (!!el.dataset.field && request.field.startsWith(el.dataset.field + '.')),
                )
                .sort((a, b) => b.dataset.field!.length - a.dataset.field!.length)[0];
            if (!field) return;
            let ancestor: HTMLElement | null = field;
            while (ancestor) {
                if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
                ancestor = ancestor.parentElement;
            }
            // Change navigation lands on the curve input that differs from the saved value.
            const changed =
                request.id !== undefined
                    ? field.querySelector<HTMLElement>('[data-changed]')
                    : null;
            for (let el = changed?.parentElement; el && el !== field; el = el.parentElement)
                if (el instanceof HTMLDetailsElement) el.open = true;
            const section = field.querySelector('details');
            if (section) section.open = true;
            (changed ?? field).scrollIntoView({
                block: 'center',
                behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
            });
            field.classList.remove('change-highlight');
            void field.offsetWidth;
            field.classList.add('change-highlight');
            const input =
                changed ??
                field.querySelector<HTMLElement>('input,textarea,select') ??
                field.querySelector<HTMLElement>('button:not(.revert-field)') ??
                (field.tabIndex === -1 ? field : null);
            input?.focus({ preventScroll: true });
        }, 80);
        return () => clearTimeout(timer);
    }, [request, tab, selected, spec.name]);
    useEffect(() => {
        const tabs = root.current?.querySelector<HTMLElement>('.tabs');
        const active = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (!tabs || !active) return;
        const viewport = tabs.getBoundingClientRect();
        const button = active.getBoundingClientRect();
        if (button.left < viewport.left) tabs.scrollLeft -= viewport.left - button.left;
        else if (button.right > viewport.right) tabs.scrollLeft += button.right - viewport.right;
    }, [tab]);
    const visible = spec.fields.filter((f) => f.kind !== 'localeRef');
    return (
        <section className="stat-view" ref={root}>
            <TabRowSlotContext.Provider value={tabRowSlot}>
                <div className="tab-row">
                    <h1 className="tab-row-title">{spec.name}</h1>
                    <div
                        className="tabs"
                        role="tablist"
                        aria-label={`${spec.name} sections`}
                        onKeyDown={(e) => {
                            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                                e.preventDefault();
                                const buttons = Array.from(
                                    e.currentTarget.querySelectorAll<HTMLButtonElement>(
                                        '[role="tab"]',
                                    ),
                                );
                                const index = buttons.indexOf(
                                    document.activeElement as HTMLButtonElement,
                                );
                                const next =
                                    buttons[
                                        e.key === 'Home'
                                            ? 0
                                            : e.key === 'End'
                                              ? buttons.length - 1
                                              : (index +
                                                    (e.key === 'ArrowRight' ? 1 : -1) +
                                                    buttons.length) %
                                                buttons.length
                                    ];
                                next?.click();
                                next?.focus();
                            }
                        }}
                    >
                        {['Fields', ...Object.keys(spec.collections), 'Text'].map((name) => {
                            const count = changes.filter((change) => change.tab === name).length;
                            return (
                                <button
                                    role="tab"
                                    aria-selected={tab === name}
                                    tabIndex={tab === name ? 0 : -1}
                                    id={`tab-${name}`}
                                    aria-controls={`panel-${name}`}
                                    data-changed={count > 0 || undefined}
                                    key={name}
                                    onClick={() => {
                                        onNavigate(
                                            { stat: spec.name, tab: name, itemKey: null },
                                            'click',
                                        );
                                    }}
                                >
                                    {movement && name === 'Fields'
                                        ? 'Rules'
                                        : collectionLabel(name)}
                                    {count > 0 && (
                                        <span className="sr-only">, {plural(count, 'change')}</span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                    <div className="tab-row-slot" ref={setTabRowSlot} />
                    <span className="tab-row-meta mono muted">
                        {file}
                        {!movement && <> · Hash {spec.hash}</>}
                    </span>
                </div>
                <div
                    className="tab-panel"
                    role="tabpanel"
                    id={`panel-${tab}`}
                    aria-labelledby={`tab-${tab}`}
                >
                    {tab === 'Fields' &&
                        (movement ? (
                            <MovementRules
                                value={value}
                                saved={saved}
                                file={file}
                                onChange={setValue}
                                context={movementContext}
                                summary={movementSummary}
                                contextOpen={movementPreviewOpen}
                                setContextOpen={setMovementPreviewOpen}
                            />
                        ) : (
                            <FieldsPage
                                fields={visible}
                                values={fields}
                                saved={originalFields}
                                file={file}
                                pathPrefix="Fields."
                                onChange={(next) => setValue({ ...value, Fields: next })}
                            />
                        ))}
                    {collectionSpec && (
                        <EntityList
                            key={tab}
                            spec={collectionSpec}
                            items={items}
                            file={file}
                            collection={tab}
                            stat={spec.name}
                            statSpec={spec}
                            source={source}
                            entrySource={value}
                            {...(movement
                                ? {
                                      context: movementContext,
                                      contextSummary: movementSummary,
                                      previewOpen: movementPreviewOpen,
                                      onPreviewOpenChange: setMovementPreviewOpen,
                                  }
                                : {})}
                            selected={selected}
                            groupMembers={selection.groupMembers}
                            onSelect={(key) =>
                                onNavigate({ stat: spec.name, tab, itemKey: key }, 'sync')
                            }
                            onNavigate={(key, mode) =>
                                onNavigate({ stat: spec.name, tab, itemKey: key }, mode)
                            }
                            onNavigateGroup={(memberIds) =>
                                onNavigate(
                                    {
                                        stat: spec.name,
                                        tab,
                                        itemKey: null,
                                        groupMembers: memberIds,
                                    },
                                    'click',
                                )
                            }
                            onOpenMember={(collection, key) => {
                                onNavigate(
                                    { stat: spec.name, tab: collection, itemKey: key },
                                    'click',
                                );
                            }}
                            onChange={(next) => setValue({ ...value, [tab]: next })}
                        />
                    )}
                    {tab === 'Text' && (
                        <TextEditor
                            spec={spec}
                            source={source}
                            entrySource={value}
                            {...(movement ? { movementKeys: movementSpec.localeKeys } : {})}
                        />
                    )}
                </div>
            </TabRowSlotContext.Provider>
        </section>
    );
}
/**
 * Top-level field list with an outline. Curves render directly, grouped fields in their section,
 * and each run of consecutive scalar fields as one "Values" sheet (a lone scalar keeps its card).
 * Every field keeps its own `data-outline` element, so the outline, scroll tracking and jumps work
 * the same inside a sheet.
 */
function FieldsPage({
    fields,
    values,
    saved,
    file,
    pathPrefix,
    fieldPathPrefix = '',
    onChange,
}: {
    fields: readonly FieldSpec[];
    values: Record<string, unknown>;
    saved: Record<string, unknown>;
    file: string;
    pathPrefix: string;
    fieldPathPrefix?: string;
    onChange(values: Record<string, unknown>): void;
}) {
    const input = (field: FieldSpec) => (
        <FieldInput
            spec={field}
            value={values[field.key]}
            saved={saved[field.key]}
            siblings={values}
            file={file}
            path={`${pathPrefix}${field.key}`}
            fieldPath={`${fieldPathPrefix}${field.key}`}
            onChange={(next) => onChange(updateProperty(values, field.key, next))}
        />
    );
    // Captions only help when the page reads as two blocks ("Curves" then "Values").
    const sections = fields.map((field) => outlineSection(field));
    const captioned = outlineCaptioned(sections);
    return (
        <LongPage
            label="Fields"
            items={fields.map((f, index) => ({
                id: f.key,
                label: f.label ?? f.key,
                changed: !equal(values[f.key], saved[f.key]),
                ...(captioned ? { section: sections[index] } : {}),
            }))}
        >
            {fieldBlocks(fields).map((block) => {
                const first = block[0]!;
                if (block.length > 1)
                    return (
                        <Collapse
                            key={first.key}
                            className="field-sheet"
                            storageKey={`${file}:sheet:${first.key}`}
                            title={
                                <>
                                    Values <span className="mono muted">{block.length}</span>
                                </>
                            }
                        >
                            {block.map((field) => (
                                <div key={field.key} data-outline={field.key}>
                                    {input(field)}
                                </div>
                            ))}
                        </Collapse>
                    );
                return (
                    <div key={first.key} data-outline={first.key}>
                        {first.kind === 'curve' ? (
                            input(first)
                        ) : first.group ? (
                            <Collapse storageKey={`${file}:${first.group}`} title={first.group}>
                                {input(first)}
                            </Collapse>
                        ) : (
                            <div
                                className={`field-card${isSheetField(first) ? ' field-sheet' : ''}`}
                            >
                                {input(first)}
                            </div>
                        )}
                    </div>
                );
            })}
        </LongPage>
    );
}
function MovementRules({
    value,
    saved,
    file,
    context,
    summary,
    contextOpen,
    setContextOpen,
    onChange,
}: {
    value: Record<string, unknown>;
    saved: Record<string, unknown>;
    file: string;
    context: ReactNode;
    summary: ReactNode;
    contextOpen: boolean;
    setContextOpen(open: boolean): void;
    onChange(value: unknown): void;
}) {
    const toggle = useRef<HTMLButtonElement>(null);
    const close = useRef<HTMLButtonElement>(null);
    const header = useRef<HTMLElement>(null);
    useStickyHeaderOffset(header);
    const contextDocked = useDockedContext();
    function closeContext() {
        setContextOpen(false);
        toggle.current?.focus();
    }
    const rules = isRecord(value.Rules) ? value.Rules : {},
        savedRules = isRecord(saved.Rules) ? saved.Rules : {};
    return (
        <div
            className={`entity-layout movement-rules-layout${contextOpen && !contextDocked ? ' context-open' : ''}`}
        >
            <section className="item-editor">
                {/* Docked, the Speed preview sits beside the page and the active tab already
                    says Rules, so the header band would only repeat it. */}
                <header
                    className="pane-header editor-header movement-rules-header"
                    ref={header}
                    hidden={contextDocked}
                >
                    <div className="editor-heading">
                        <h2 className="editor-title">Rules</h2>
                        <button
                            type="button"
                            className="context-summary"
                            ref={toggle}
                            aria-expanded={contextOpen}
                            aria-controls="movement-rules-preview"
                            onClick={() => {
                                if (contextOpen) closeContext();
                                else {
                                    setContextOpen(true);
                                    requestAnimationFrame(() => close.current?.focus());
                                }
                            }}
                        >
                            {summary}
                        </button>
                    </div>
                </header>
                <FieldsPage
                    fields={movementRulesSpec.fields}
                    values={rules}
                    saved={savedRules}
                    file={file}
                    pathPrefix="Rules."
                    fieldPathPrefix="Rules."
                    onChange={(next) => onChange(updateProperty(value, 'Rules', next))}
                />
            </section>
            <div
                className="context-slot"
                id="movement-rules-preview"
                onKeyDown={(event) => {
                    if (!contextDocked && contextOpen && event.key === 'Escape') closeContext();
                }}
            >
                <button
                    className="context-close icon-button"
                    ref={close}
                    aria-label="Close speed preview"
                    onClick={closeContext}
                >
                    ×
                </button>
                {(contextOpen || contextDocked) && context}
            </div>
        </div>
    );
}
function editableStatFields(value: unknown): Record<string, unknown> {
    return isRecord(value) && isRecord(value.Fields) ? value.Fields : emptyFields;
}
