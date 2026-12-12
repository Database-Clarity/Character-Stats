import { useId, useRef, useState } from 'react';
import {
    renderTooltip,
    resolveLocale,
    validatePlaceholders,
    type StatSource,
    type StatSpec,
} from '../../core';
import { useEditor } from '../state/store';
import { LOCALE_FILE } from '../state/paths';
import { updateLocaleText } from '../state/localeText';
import { AutoResizeTextarea } from './AutoResizeTextarea';
import { StatusText } from './EditorPrimitives';
import { useAnchoredPopup } from './useAnchoredPopup';
import { Modal } from './Modal';
import {
    insertPlaceholder,
    placeholderMatches,
    placeholderQuery,
    type PlaceholderQuery,
} from './placeholderComplete';

const coarsePointer = () =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export function LocaleTextField({
    id,
    label,
    source,
    spec,
    statValue,
    context,
}: {
    id: string;
    /** Readable title for the textarea's accessible name; defaults to the locale ID. */
    label?: string;
    source: StatSource;
    spec: StatSpec;
    statValue: number;
    context: Record<string, string | number>;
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
                            onClick={() => setSheet(true)}
                        >
                            Insert placeholder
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
                    <h4>Live preview</h4>
                    <div className="tooltip-preview">
                        {renderTooltip(text, source, spec, statValue, context)}
                    </div>
                </div>
            </div>
            {/* Reserved footer: placeholder errors replace the resting count in place (J17). */}
            {sheet && (
                <Modal
                    title="Insert placeholder"
                    className="selector-sheet"
                    focusInput={false}
                    onClose={() => setSheet(false)}
                >
                    <ul className="selector-sheet-list" aria-label="Placeholders">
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
                className={`text-entry-footer ${issues.length ? 'error' : 'muted'}`}
                role="status"
            >
                <StatusText
                    tone={issues.length ? 'error' : undefined}
                    text={
                        issues.length
                            ? issues.map((issue) => issue.message).join(' · ')
                            : placeholderSummary(text)
                    }
                />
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
