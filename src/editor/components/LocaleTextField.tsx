import { useId, useMemo, useRef, useState } from 'react';
import {
    renderTooltip,
    resolveLocale,
    validatePlaceholders,
    type Ability,
    type StatSource,
    type StatSpec,
    type SuperAbility,
} from '../../core';
import { useEditor } from '../state/store';
import { LOCALE_FILE } from '../state/paths';
import { updateLocaleText } from '../state/localeText';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { StatusText } from './EditorPrimitives';
import { useAnchoredPopup } from './useAnchoredPopup';
import { Modal } from './Modal';
import {
    findMatchingPreviewAbility,
    findUnresolvedPlaceholders,
    splitUnresolvedPlaceholders,
} from './previewData';
import {
    insertPlaceholder,
    placeholderMatches,
    placeholderQuery,
    type PlaceholderQuery,
} from './placeholderComplete';

/** The shared preview ability of a text page, so an entry can offer a better match. */
export interface LocalePreviewAbilities {
    abilityName: string | undefined;
    abilities: readonly (Ability | SuperAbility)[];
    abilityNameOf(ability: Ability | SuperAbility): string | undefined;
    onSelectAbility(index: number): void;
}

/** True when a stat value changes what this stat's text renders (curves or cooldown scalars). */
export function previewUsesStat(spec: StatSpec, source: StatSource): boolean {
    return (
        spec.fields.some((field) => field.kind === 'curve') ||
        source.Fields.CooldownScalars !== undefined
    );
}

const coarsePointer = () =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export function LocaleTextField({
    id,
    label,
    source,
    spec,
    statValue,
    context,
    preview,
}: {
    id: string;
    /** Readable title for the textarea's accessible name; defaults to the locale ID. */
    label?: string;
    source: StatSource;
    spec: StatSpec;
    statValue: number;
    context: Record<string, string | number>;
    preview?: LocalePreviewAbilities | undefined;
}) {
    const errorId = useId();
    const listId = useId();
    const { locale, dispatch } = useEditor();
    const text = resolveLocale(locale, id) ?? '';
    const names = spec.fields.map((field) => field.key);
    const issues = validatePlaceholders(text, names, `locale.${id}`);
    const area = useRef<HTMLTextAreaElement | null>(null);
    // `{{` opens a fixed-height suggestion list over the preview; nothing in the page moves.
    const [open, setOpen] = useState<PlaceholderQuery>();
    const [active, setActive] = useState(0);
    const [sheet, setSheet] = useState(false);
    const matches = open ? placeholderMatches(names, open.query) : [];
    const showMatches = !!open && matches.length > 0;
    const popup = useAnchoredPopup<HTMLUListElement>(showMatches, `${listId}-${active}`);
    const rendered = renderTooltip(text, source, spec, statValue, context);
    const unresolved = findUnresolvedPlaceholders(rendered).length;
    // Only searched when this entry has gaps and no errors (the footer then offers a switch).
    const match = useMemo(
        () =>
            preview && unresolved > 0 && issues.length === 0
                ? findMatchingPreviewAbility(
                      text,
                      source,
                      spec,
                      statValue,
                      preview.abilities,
                      preview.abilityNameOf,
                  )
                : -1,
        [preview, unresolved, issues.length, text, source, spec, statValue],
    );
    const matchAbility = match >= 0 ? preview?.abilities[match] : undefined;
    const contextName = typeof context.AbilityName === 'string' ? context.AbilityName : undefined;
    const previewName = preview?.abilityName ?? contextName ?? 'This preview';
    // The caption names what the preview is computed from ("Towering Barricade · Class 100"):
    // the ability, and the stat value only where it changes the text.
    const caption = [
        preview?.abilityName ?? contextName,
        previewUsesStat(spec, source) ? `${spec.name} ${statValue}` : undefined,
    ]
        .filter(Boolean)
        .join(' · ');
    const setText = (next: string) =>
        dispatch({ type: 'set', file: LOCALE_FILE, value: updateLocaleText(locale, id, next) });
    function track(element: HTMLTextAreaElement) {
        const query = placeholderQuery(element.value, element.selectionStart ?? 0);
        setOpen(query);
        if (!query) setActive(0);
    }
    function complete(name: string) {
        const element = area.current;
        const caret = element?.selectionStart ?? text.length;
        const query = open ?? { start: caret, query: '' };
        const next = insertPlaceholder(text, query.start, caret, name);
        setText(next.text);
        setOpen(undefined);
        setActive(0);
        requestAnimationFrame(() => {
            element?.focus();
            element?.setSelectionRange(next.caret, next.caret);
        });
    }
    return (
        <>
            <div className="text-entry">
                <div className="text-source">
                    <span className="text-source-head">
                        <label htmlFor={`${errorId}-text`}>English source</label>
                        {/* The picker also works without a keyboard. */}
                        <button
                            type="button"
                            className="placeholder-insert"
                            onMouseDown={(event) => event.preventDefault()}
                            aria-label="Insert placeholder"
                            onClick={() => setSheet(true)}
                        >
                            <span className="mono" aria-hidden="true">
                                {'{{ }}'}
                            </span>
                            Insert
                        </button>
                    </span>
                    <span className="placeholder-anchor">
                        <AutoResizeTextarea
                            ref={area}
                            id={`${errorId}-text`}
                            aria-label={label ?? id}
                            rows={2}
                            value={text}
                            role="combobox"
                            aria-autocomplete="list"
                            aria-expanded={showMatches}
                            aria-controls={open && matches.length ? listId : undefined}
                            aria-activedescendant={
                                open && matches[active] ? `${listId}-${active}` : undefined
                            }
                            aria-invalid={issues.length > 0}
                            aria-describedby={errorId}
                            onChange={(event) => {
                                setText(event.target.value);
                                if (!coarsePointer()) track(event.currentTarget);
                            }}
                            onClick={(event) => {
                                if (!coarsePointer()) track(event.currentTarget);
                            }}
                            onBlur={() => setOpen(undefined)}
                            onKeyDown={(event) => {
                                if (!open || !matches.length) return;
                                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                                    event.preventDefault();
                                    const step = event.key === 'ArrowDown' ? 1 : -1;
                                    setActive((active + step + matches.length) % matches.length);
                                } else if (event.key === 'Enter' || event.key === 'Tab') {
                                    event.preventDefault();
                                    complete(matches[active] ?? matches[0]!);
                                } else if (event.key === 'Escape') {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setOpen(undefined);
                                }
                            }}
                        />
                        {showMatches && (
                            <ul
                                ref={popup}
                                popover="manual"
                                id={listId}
                                role="listbox"
                                aria-label="Placeholders"
                                className="placeholder-list"
                            >
                                {matches.map((name, index) => (
                                    <li
                                        key={name}
                                        id={`${listId}-${index}`}
                                        role="option"
                                        aria-selected={index === active}
                                        data-active={index === active || undefined}
                                        className="selector-option mono"
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={() => complete(name)}
                                    >
                                        {`{{${name}}}`}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </span>
                </div>
                <div className="preview-column">
                    <h4>
                        Live preview
                        {caption && <span className="preview-caption-context">· {caption}</span>}
                    </h4>
                    <div className="tooltip-preview">
                        {splitUnresolvedPlaceholders(rendered).map((part, index) =>
                            part.unresolved ? (
                                <span key={index} className="preview-unresolved">
                                    {part.text}
                                </span>
                            ) : (
                                part.text
                            ),
                        )}
                    </div>
                </div>
            </div>
            {/* Reserved footer: placeholder errors replace the resting count in place (J17). */}
            {sheet && (
                <Modal
                    title="Insert placeholder"
                    sheet
                    className="selector-sheet"
                    focusInput={false}
                    onClose={() => setSheet(false)}
                >
                    <ul className="sheet-body selector-sheet-list" aria-label="Placeholders">
                        {names.map((name) => (
                            <li key={name}>
                                <button
                                    type="button"
                                    className="selector-option mono placeholder-sheet-option"
                                    onClick={() => {
                                        setSheet(false);
                                        complete(name);
                                    }}
                                >
                                    {`{{${name}}}`}
                                </button>
                            </li>
                        ))}
                    </ul>
                </Modal>
            )}
            <p
                id={errorId}
                className={`text-entry-footer ${issues.length ? 'error' : 'muted'}${
                    !issues.length && unresolved > 0 ? ' has-unresolved' : ''
                }`}
                role="status"
            >
                <StatusText
                    tone={issues.length ? 'error' : undefined}
                    text={
                        issues.length
                            ? issues.map((issue) => issue.message).join(' · ')
                            : unresolved > 0
                              ? `${previewName} has no data for ${unresolved} placeholder${unresolved === 1 ? '' : 's'}`
                              : placeholderSummary(text)
                    }
                />
                {!issues.length && matchAbility && preview && (
                    <button
                        type="button"
                        className="preview-switch"
                        onClick={() => preview.onSelectAbility(match)}
                    >
                        Preview with {preview.abilityNameOf(matchAbility) ?? matchAbility.Name}
                    </button>
                )}
            </p>
        </>
    );
}

/** Resting footer text: how many placeholders the entry uses (all of them valid). */
function placeholderSummary(text: string): string {
    const count = text.match(/{{[^}]*}}/g)?.length ?? 0;
    return count === 0
        ? 'No placeholders'
        : `${count} placeholder${count === 1 ? '' : 's'}, all valid`;
}
