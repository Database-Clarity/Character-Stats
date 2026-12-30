import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FieldExtra } from './FieldInput';
import { type EntitySpec, type StatSource, type StatSpec } from '../../core';
import { EntityForm } from './EntityForm';
import { AssociatedEntryText } from './AssociatedEntryText';
import { HashIdentity } from './ManifestUI';
import { ItemMenu, type ItemAction } from './ItemMenu';
import type { ManifestTable } from '../manifest';
import { collectionLabel, plural } from './textFormat';
import { focusDraftError } from '../state/draftValidation';
import { DraftValidationContext } from './draftValidation';
import { useStickyHeaderOffset } from './useStickyHeader';

export function ItemEditorPane({
    spec,
    stat,
    statSpec,
    source,
    collection,
    file,
    selected,
    editorValue,
    saved,
    abilities,
    supers,
    overrides,
    hash,
    manifestName,
    manifestTable,
    deleted,
    isDraft,
    formKey,
    contextSummary,
    contextOpen,
    contextId,
    errors,
    duplicate,
    draftReady,
    actions,
    onToggleContext,
    onBack,
    onAddDraft,
    onDiscardDraft,
    onRestoreDeleted,
    onUseManifestName,
    itemCount,
    query,
    queryMatches,
    onAddBlank,
    onAddFromManifest,
    onClearFilter,
    onStep,
    onChange,
}: {
    spec: EntitySpec;
    stat: string;
    statSpec: StatSpec;
    source: StatSource;
    collection: string;
    file: string;
    selected: string | null;
    editorValue?: Record<string, unknown> | undefined;
    saved: Record<string, unknown>;
    abilities: Record<string, unknown>[];
    supers?: readonly Record<string, unknown>[] | undefined;
    overrides?: readonly Record<string, unknown>[] | undefined;
    hash: number;
    manifestName?: string | undefined;
    manifestTable?: ManifestTable | undefined;
    deleted: boolean;
    isDraft: boolean;
    formKey: number;
    /** One-line context result; shown in the header below 1024px, where it opens the sheet. */
    contextSummary?: ReactNode;
    contextOpen: boolean;
    contextId: string;
    errors: number;
    duplicate: boolean;
    draftReady: boolean;
    actions: ItemAction[];
    onToggleContext(): void;
    /** Returns to the item list where list and editor share one column (phones). */
    onBack(): void;
    onAddDraft(): void;
    onDiscardDraft(): void;
    onRestoreDeleted(): void;
    onUseManifestName(): void;
    /** Items in the collection (drafts and deleted items excluded), for the empty state. */
    itemCount: number;
    /** The list filter and how many items it matches, for the empty state. */
    query: string;
    queryMatches: number;
    onAddBlank(): void;
    onAddFromManifest(): void;
    onClearFilter(): void;
    /** Previous/next item in list order (‹ › in the header at every width, Alt+PageUp/PageDown). */
    onStep?: { previous?: (() => void) | undefined; next?: (() => void) | undefined } | undefined;
    onChange(value: Record<string, unknown>): void;
}) {
    const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
    const [attempts, setAttempts] = useState(0);
    const errorSummary = useRef<HTMLSpanElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const header = useRef<HTMLElement>(null);
    useStickyHeaderOffset(header);
    useEffect(() => {
        if (!isDraft) {
            setTouched(new Set());
            setAttempts(0);
        }
    }, [isDraft]);
    useEffect(() => {
        if (!attempts || !body.current) return;
        if (!focusDraftError(body.current)) errorSummary.current?.focus();
    }, [attempts]);
    const validation = useMemo(
        () => (isDraft ? { attempted: attempts > 0, touched } : null),
        [isDraft, attempts, touched],
    );
    function touch(event: { target: EventTarget }) {
        const path =
            event.target instanceof Element
                ? event.target.closest<HTMLElement>('[data-field]')?.dataset.field
                : undefined;
        if (isDraft && path && !touched.has(path)) setTouched(new Set(touched).add(path));
    }
    const draftStatus =
        isDraft && editorValue && (duplicate || errors > 0 || attempts > 0)
            ? duplicate
                ? 'Hash already in list'
                : errors > 0
                  ? plural(errors, 'validation error')
                  : 'Check the highlighted fields.'
            : undefined;
    const name = String(editorValue?.Name ?? '');
    const nameMismatch =
        !!manifestName && !name.toLowerCase().startsWith(manifestName.toLowerCase());
    // The action exists only while the name differs from the manifest, so a matching name keeps
    // the whole value cell (no disabled text squeezing it on phones).
    const fieldExtras: Record<string, FieldExtra> | undefined =
        editorValue && nameMismatch && spec.fields.some((field) => field.key === 'Name')
            ? {
                  Name: {
                      meta: {
                          text: `Manifest name: ${manifestName}`,
                          severity: 'warning' as const,
                      },
                      action: (
                          <button
                              type="button"
                              className="field-action"
                              onClick={onUseManifestName}
                          >
                              Use manifest name
                          </button>
                      ),
                  },
              }
            : undefined;
    return (
        <section className="item-editor">
            {/* Hidden (not removed) with nothing selected, so the sticky offset keeps measuring. */}
            <header className="pane-header editor-header" ref={header} hidden={!editorValue}>
                <button className="list-back" type="button" onClick={onBack}>
                    ‹ List
                </button>
                <div className={`editor-heading${draftStatus ? ' has-status' : ''}`}>
                    <h3 className="editor-title" tabIndex={-1} data-field="">
                        {editorValue ? (
                            Number.isFinite(hash) ? (
                                <HashIdentity
                                    hash={hash}
                                    name={String(editorValue.Name)}
                                    table={manifestTable}
                                />
                            ) : (
                                <strong>{name || 'New draft'}</strong>
                            )
                        ) : (
                            <strong>Item editor</strong>
                        )}
                    </h3>
                    <span
                        className="editor-status error"
                        role="status"
                        tabIndex={-1}
                        ref={errorSummary}
                    >
                        {draftStatus}
                    </span>
                    {contextSummary && !isDraft && (
                        <button
                            type="button"
                            className="context-summary"
                            aria-expanded={contextOpen}
                            aria-controls={contextId}
                            onClick={onToggleContext}
                        >
                            {contextSummary}
                        </button>
                    )}
                </div>
                <div className="toolbar editor-actions">
                    {isDraft && editorValue ? (
                        <>
                            <span className="badge">DRAFT</span>
                            <button
                                className="primary"
                                onClick={() => {
                                    if (
                                        errors > 0 ||
                                        duplicate ||
                                        !draftReady ||
                                        body.current?.querySelector('[data-numeric-draft-invalid]')
                                    ) {
                                        setAttempts(attempts + 1);
                                    } else onAddDraft();
                                }}
                            >
                                Add to list
                            </button>
                            <button onClick={onDiscardDraft}>Discard</button>
                        </>
                    ) : (
                        editorValue && (
                            <>
                                {onStep && (
                                    <span className="item-step" role="group" aria-label="Items">
                                        <button
                                            type="button"
                                            className="icon-button"
                                            aria-label="Previous item"
                                            aria-keyshortcuts="Alt+PageUp"
                                            disabled={!onStep.previous}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={onStep.previous}
                                        >
                                            ‹
                                        </button>
                                        <button
                                            type="button"
                                            className="icon-button"
                                            aria-label="Next item"
                                            aria-keyshortcuts="Alt+PageDown"
                                            disabled={!onStep.next}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={onStep.next}
                                        >
                                            ›
                                        </button>
                                    </span>
                                )}
                                <ItemMenu label="Selected item actions" actions={actions} />
                            </>
                        )
                    )}
                </div>
            </header>
            <div className="scroll-pane editor-body" ref={body} onBlur={touch}>
                {editorValue ? (
                    deleted ? (
                        <div className="empty-state" data-field="">
                            <p className="warning">This item is deleted.</p>
                            <button onClick={onRestoreDeleted}>Restore item</button>
                        </div>
                    ) : (
                        <>
                            <div data-field="" />
                            <DraftValidationContext.Provider value={validation}>
                                <EntityForm
                                    key={formKey}
                                    spec={spec}
                                    value={editorValue}
                                    saved={saved}
                                    file={file}
                                    path={`${collection}:${selected}`}
                                    abilities={abilities}
                                    supers={supers ?? []}
                                    overrides={overrides ?? []}
                                    {...(fieldExtras ? { fieldExtras } : {})}
                                    onChange={onChange}
                                />
                            </DraftValidationContext.Provider>
                            {!isDraft && (
                                <AssociatedEntryText
                                    stat={stat}
                                    collection={collection}
                                    entitySpec={spec}
                                    entry={editorValue}
                                    statSpec={statSpec}
                                    source={source}
                                />
                            )}
                        </>
                    )
                ) : (
                    <div className="editor-empty">
                        {itemCount === 0 ? (
                            <>
                                <h3>No {collectionLabel(collection)} yet</h3>
                                <div className="editor-empty-actions">
                                    <button
                                        type="button"
                                        aria-label={`Add a blank ${spec.name} draft`}
                                        onClick={onAddBlank}
                                    >
                                        + Blank
                                    </button>
                                    <button
                                        type="button"
                                        aria-label="Add from manifest"
                                        onClick={onAddFromManifest}
                                    >
                                        + Manifest
                                    </button>
                                </div>
                            </>
                        ) : query.trim() && queryMatches === 0 ? (
                            <>
                                <h3>No items match “{query.trim()}”</h3>
                                <div className="editor-empty-actions">
                                    <button type="button" onClick={onClearFilter}>
                                        Clear filter
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <h3>Select an item from the list.</h3>
                                <p className="editor-empty-hints">
                                    <span>
                                        <kbd>/</kbd> search
                                    </span>
                                    <span>
                                        <kbd>Alt</kbd>+<kbd>PgUp</kbd>/<kbd>PgDn</kbd> step
                                    </span>
                                    <span>Right-click a row for actions</span>
                                </p>
                            </>
                        )}
                    </div>
                )}
            </div>
        </section>
    );
}
