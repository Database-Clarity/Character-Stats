import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
    FORMATTING_TOKENS,
    optionFor,
    parseTemplate,
    searchOptions,
    type PlaceholderOption,
} from '../../core';
import {
    boxAt,
    caretOffset,
    offsetOf,
    placeCaret,
    readTemplate,
    replaceRange,
    typedQuery,
    writeTemplate,
    type TextRange,
} from './templateText';
import { useAnchoredPopup } from './useAnchoredPopup';
import './templateEditor.css';

interface TemplateEditorProps {
    /** The locale string, placeholders included. */
    value: string;
    onChange: (value: string) => void;
    /** What this string can insert. Without options it is plain text. */
    options: readonly PlaceholderOption[];
    /** What a placeholder currently renders as, such as `10%`. Unknown ones return undefined. */
    sampleOf: (token: string) => string | undefined;
    label: string;
    id?: string;
    invalid?: boolean;
    describedBy?: string;
}

interface Picker {
    /** The text the chosen value replaces. */
    range: TextRange;
    query: string;
    /** Opened by typing `{`: the keyboard stays in the text. */
    typed: boolean;
    /** Opened by clicking an inserted value, which can also be removed. */
    current?: string;
}

/**
 * Edits a locale string as people read it: inserted values are labeled blocks that show their
 * current value, never `{{code}}`. Typing `{` or pressing "Insert value" opens a searchable list,
 * and every value comes with its unit. Clicking a block swaps or removes it.
 */
export function TemplateEditor({
    value,
    onChange,
    options,
    sampleOf,
    label,
    id,
    invalid = false,
    describedBy,
}: TemplateEditorProps) {
    const listId = useId();
    const root = useRef<HTMLDivElement>(null);
    const search = useRef<HTMLInputElement>(null);
    /** The text the field currently shows, so only changes from outside rebuild it. */
    const shown = useRef<string | null>(null);
    const caret = useRef<TextRange>({ start: value.length, end: value.length });
    const history = useRef<{ past: string[]; future: string[] }>({ past: [], future: [] });
    const [raw, setRaw] = useState(false);
    const [picker, setPicker] = useState<Picker>();
    const [active, setActive] = useState(0);
    const matches = picker ? searchOptions(options, picker.query) : [];
    const opener = useRef<HTMLButtonElement>(null);
    /** The list opens where the value goes: at the typed brace, the clicked block or the button. */
    const popup = useAnchoredPopup<HTMLDivElement>(
        picker !== undefined,
        `${listId}-${active}`,
        () => {
            if (!picker || !root.current) return undefined;
            if (!picker.typed && !picker.current) return opener.current?.getBoundingClientRect();
            return boxAt(root.current, picker.range.start);
        },
    );

    const describe = (text: string, key: string) => {
        const option = optionFor(options, key, text);
        const sample = sampleOf(text);
        const known = option !== undefined || Object.hasOwn(FORMATTING_TOKENS, key);
        return {
            label: key === 'Enhancement' || (!option && known) ? '' : (option?.label ?? key),
            sample: known ? (sample ?? '') : 'unknown',
            state: !known ? 'unknown' : key === 'Enhancement' ? 'enhanced' : 'known',
        };
    };

    const draw = (text: string) => {
        if (!root.current) return;
        writeTemplate(root.current, parseTemplate(text), describe);
        shown.current = text;
    };

    useLayoutEffect(() => {
        if (raw) return;
        if (shown.current !== value || !root.current?.hasChildNodes()) draw(value);
        else {
            // Same text, but the loadout or stat may have changed what the values read as.
            for (const pill of root.current.querySelectorAll<HTMLElement>('[data-token]')) {
                const sample = pill.querySelector('b');
                const next = describe(pill.dataset.token!, pill.dataset.key!).sample;
                if (sample && sample.textContent !== next) sample.textContent = next;
            }
        }
    });

    useEffect(() => {
        if (picker && !picker.typed) search.current?.focus();
        // Only when it opens: typing must not move the keyboard.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [picker === undefined, picker?.typed]);

    const close = () => {
        setPicker(undefined);
        setActive(0);
    };

    /** Applies a change made here, keeps it undoable, and puts the caret after it. */
    const commit = (next: string, position: number, record = true) => {
        if (record && next !== value) {
            history.current.past.push(value);
            history.current.future = [];
        }
        draw(next);
        caret.current = { start: position, end: position };
        if (root.current) {
            root.current.focus();
            placeCaret(root.current, position);
        }
        if (next !== value) onChange(next);
    };

    const travel = (from: 'past' | 'future', to: 'past' | 'future') => {
        const next = history.current[from].pop();
        if (next === undefined) return;
        history.current[to].push(value);
        close();
        commit(next, Math.min(caret.current.start, next.length), false);
    };

    const insert = (text: string, range: TextRange = caret.current) => {
        const next = replaceRange(value, range, text);
        close();
        commit(next.text, next.caret);
    };

    const track = () => {
        const range = root.current && caretOffset(root.current);
        if (range) caret.current = range;
        return range;
    };

    const onInput = () => {
        if (!root.current) return;
        const text = readTemplate(root.current);
        const range = track();
        shown.current = text;
        if (text !== value) {
            history.current.past.push(value);
            history.current.future = [];
            onChange(text);
        }
        if (!range) return;
        // A placeholder typed or pasted in full becomes a block right away.
        const pills = root.current.querySelectorAll('[data-token]').length;
        if (parseTemplate(text).filter(({ kind }) => kind === 'token').length !== pills) {
            close();
            draw(text);
            placeCaret(root.current, range.start);
            return;
        }
        const query = options.length ? typedQuery(text, range.start) : undefined;
        if (query) {
            setActive(0);
            setPicker({ range: query.range, query: query.text, typed: true });
        } else if (picker?.typed) close();
    };

    const onPickerKey = (event: React.KeyboardEvent) => {
        if (!picker) return false;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            const step = event.key === 'ArrowDown' ? 1 : -1;
            if (matches.length) setActive((active + step + matches.length) % matches.length);
        } else if ((event.key === 'Enter' || event.key === 'Tab') && matches.length) {
            insert((matches[active] ?? matches[0]!).token, picker.range);
        } else if (event.key === 'Escape') {
            event.stopPropagation();
            const { end } = picker.range;
            close();
            if (root.current) {
                root.current.focus();
                placeCaret(root.current, end);
            }
        } else return false;
        event.preventDefault();
        return true;
    };

    return (
        <div
            className="template-editor"
            onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) close();
            }}
        >
            {(options.length > 0 || raw) && (
                <div className="template-tools">
                    {!raw && (
                        <button
                            type="button"
                            ref={opener}
                            aria-expanded={picker !== undefined}
                            // Keeps the selection, so the value lands where the caret was.
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() =>
                                picker
                                    ? close()
                                    : setPicker({ range: caret.current, query: '', typed: false })
                            }
                        >
                            + Insert value
                        </button>
                    )}
                    <button
                        type="button"
                        aria-pressed={raw}
                        onClick={() => {
                            close();
                            shown.current = null;
                            setRaw(!raw);
                        }}
                    >
                        Code
                    </button>
                </div>
            )}
            {raw ? (
                <textarea
                    id={id}
                    className="template-field template-raw"
                    aria-label={label}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
            ) : (
                <div
                    ref={root}
                    id={id}
                    className="template-field"
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-multiline
                    aria-label={label}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    aria-controls={picker ? listId : undefined}
                    aria-activedescendant={
                        picker?.typed && matches[active] ? `${listId}-${active}` : undefined
                    }
                    spellCheck
                    onInput={(event) => {
                        if (!(event.nativeEvent as InputEvent).isComposing) onInput();
                    }}
                    onCompositionEnd={onInput}
                    onSelect={track}
                    onKeyUp={track}
                    onMouseUp={track}
                    onPaste={(event) => {
                        event.preventDefault();
                        track();
                        insert(event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'));
                    }}
                    onCopy={(event) => {
                        const range = track();
                        if (!range || range.start === range.end) return;
                        event.preventDefault();
                        event.clipboardData.setData(
                            'text/plain',
                            value.slice(range.start, range.end),
                        );
                    }}
                    onCut={(event) => {
                        const range = track();
                        if (!range || range.start === range.end) return;
                        event.preventDefault();
                        event.clipboardData.setData(
                            'text/plain',
                            value.slice(range.start, range.end),
                        );
                        insert('', range);
                    }}
                    onDrop={(event) => event.preventDefault()}
                    onKeyDown={(event) => {
                        if (picker?.typed && onPickerKey(event)) return;
                        const mod = event.ctrlKey || event.metaKey;
                        const key = event.key.toLowerCase();
                        if (mod && (key === 'y' || (key === 'z' && event.shiftKey))) {
                            event.preventDefault();
                            travel('future', 'past');
                        } else if (mod && key === 'z') {
                            event.preventDefault();
                            travel('past', 'future');
                        } else if (mod && ['b', 'i', 'u'].includes(key)) {
                            event.preventDefault();
                        } else if (event.key === 'Enter') {
                            event.preventDefault();
                            track();
                            insert('\n');
                        }
                    }}
                    onClick={(event) => {
                        const pill = (event.target as HTMLElement).closest<HTMLElement>(
                            '[data-token]',
                        );
                        if (!pill || !root.current || !options.length) {
                            if (picker) close();
                            return;
                        }
                        const start = offsetOf(root.current, pill);
                        const token = pill.dataset.token!;
                        setActive(0);
                        setPicker({
                            range: { start, end: start + token.length },
                            query: '',
                            typed: false,
                            current: token,
                        });
                    }}
                />
            )}
            {picker && (
                <div ref={popup} popover="manual" className="template-picker">
                    {!picker.typed && (
                        <div className="template-search">
                            <input
                                ref={search}
                                type="text"
                                role="combobox"
                                aria-label="Search values"
                                aria-expanded
                                aria-controls={listId}
                                aria-activedescendant={
                                    matches[active] ? `${listId}-${active}` : undefined
                                }
                                placeholder={picker.current ? 'Replace with…' : 'Search values…'}
                                value={picker.query}
                                onChange={(event) => {
                                    setActive(0);
                                    setPicker({ ...picker, query: event.target.value });
                                }}
                                onKeyDown={onPickerKey}
                            />
                            {picker.current && (
                                <button type="button" onClick={() => insert('', picker.range)}>
                                    Remove
                                </button>
                            )}
                        </div>
                    )}
                    <ul id={listId} role="listbox" aria-label="Values">
                        {matches.map((option, index) => (
                            <li
                                key={option.key}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={index === active}
                                title={option.token}
                                onMouseDown={(event) => event.preventDefault()}
                                onPointerMove={() => setActive(index)}
                                onClick={() => insert(option.token, picker.range)}
                            >
                                <span>
                                    {option.label}
                                    {option.hint && <small>{option.hint}</small>}
                                </span>
                                <b>{sampleOf(option.token) ?? ''}</b>
                            </li>
                        ))}
                        {matches.length === 0 && (
                            <li className="template-none">No value matches “{picker.query}”</li>
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
}
