import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import type { FieldSpec } from '../../core';
import { ManifestIcon, useManifest } from '../manifest';
import { Modal } from './Modal';
import { filterSelectorOptions, resolveSelectorText, type SelectorOption } from './selectorOptions';

const coarsePointer = () =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

/**
 * A selector over a closed set (abilities of this stat, registered Supers, playable subclasses).
 * At rest the box shows the chosen name; on focus the same box filters, and the listbox opens as
 * an overlay of fixed height, so nothing around it moves. Empty means "any". A pasted hash that is
 * not in the set stays an invalid draft and is never written.
 */
export function SelectorCombobox({
    id,
    label,
    value,
    options,
    itemRef,
    invalid = false,
    describedBy,
    inputRef,
    onCommit,
    onDraftChange,
}: {
    id?: string;
    label: string;
    value: unknown;
    options: readonly SelectorOption[];
    itemRef: FieldSpec['itemRef'];
    invalid?: boolean;
    describedBy?: string | undefined;
    inputRef?: Ref<HTMLInputElement> | undefined;
    onCommit(value: number | undefined): void;
    onDraftChange?(message: string | undefined): void;
}) {
    const generated = useId();
    const inputId = id ?? generated;
    const listId = `${inputId}-list`;
    const { lookup } = useManifest();
    const [query, setQuery] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const [sheet, setSheet] = useState(false);
    const [draftText, setDraftText] = useState<string>();
    const input = useRef<HTMLInputElement | null>(null);
    const table = itemRef === 'subclass' ? 'item' : undefined;
    const nameOf = (option: SelectorOption) =>
        itemRef === 'subclass'
            ? (lookup(option.hash)?.name ?? `${option.note ?? ''} ${option.name}`.trim())
            : option.name;
    const noteOf = (option: SelectorOption) =>
        itemRef === 'subclass' ? `${option.note ?? ''} ${option.name}`.trim() : undefined;
    const selected =
        typeof value === 'number' ? options.find((option) => option.hash === value) : undefined;
    const display = selected
        ? nameOf(selected)
        : typeof value === 'number'
          ? `#${value} (not registered)`
          : '';
    const filtered = useMemo(
        () => filterSelectorOptions(options, query ?? '', nameOf),
        [options, query, lookup],
    );
    const lowerLabel = label.toLowerCase();
    const draft =
        draftText === undefined
            ? undefined
            : `Not a registered ${lowerLabel}: ${draftText.trim()} · Esc restores`;
    useEffect(() => {
        onDraftChange?.(draft);
    }, [draft]);
    function setRefs(element: HTMLInputElement | null) {
        input.current = element;
        if (typeof inputRef === 'function') inputRef(element);
        else if (inputRef) inputRef.current = element;
    }
    function commit(next: number | undefined) {
        setQuery(null);
        setOpen(false);
        setDraftText(undefined);
        if (next !== value) onCommit(next);
    }
    function resolveTyped(text: string) {
        const exact = filterSelectorOptions(options, text, nameOf).find(
            (option) => nameOf(option).toLowerCase() === text.trim().toLowerCase(),
        );
        if (exact) return commit(exact.hash);
        const resolved = resolveSelectorText(options, text);
        if (resolved.kind === 'any') return commit(undefined);
        if (resolved.kind === 'option') return commit(resolved.option.hash);
        setOpen(false);
        setQuery(null);
        setDraftText(text);
    }
    const listbox = (inSheet: boolean) => (
        <ul
            id={inSheet ? `${listId}-sheet` : listId}
            role="listbox"
            aria-label={`${label} options`}
            className={inSheet ? 'selector-sheet-list' : 'selector-listbox'}
        >
            <li
                role="option"
                aria-selected={value === undefined}
                data-active={active === 0 || undefined}
                className="selector-option selector-any"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                    commit(undefined);
                    setSheet(false);
                }}
            >
                Any {lowerLabel}
            </li>
            {filtered.map((option, index) => (
                <li
                    key={option.hash}
                    role="option"
                    id={`${listId}-${option.hash}`}
                    aria-selected={option.hash === value}
                    data-active={active === index + 1 || undefined}
                    className="selector-option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        commit(option.hash);
                        setSheet(false);
                    }}
                >
                    <ManifestIcon
                        hash={option.hash}
                        {...(table ? { table } : {})}
                        size={20}
                        decorative
                    />
                    <span className="selector-option-name">{nameOf(option)}</span>
                    {noteOf(option) && (
                        <span className="muted selector-option-note">{noteOf(option)}</span>
                    )}
                    <span className="mono muted selector-option-hash">{option.hash}</span>
                </li>
            ))}
            {!filtered.length && (
                <li className="muted selector-empty" role="presentation">
                    No registered {lowerLabel} matches
                </li>
            )}
        </ul>
    );
    const activeOption = active > 0 ? filtered[active - 1] : undefined;
    return (
        <div className={`selector-combobox${open ? ' is-open' : ''}`}>
            <span className="selector-icon" aria-hidden="true">
                {selected && (
                    <ManifestIcon
                        hash={selected.hash}
                        {...(table ? { table } : {})}
                        size={20}
                        decorative
                    />
                )}
            </span>
            <input
                ref={setRefs}
                id={inputId}
                type="text"
                role="combobox"
                autoComplete="off"
                spellCheck={false}
                aria-label={label}
                aria-expanded={open}
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={
                    open && activeOption ? `${listId}-${activeOption.hash}` : undefined
                }
                aria-invalid={
                    invalid || !!draft || (typeof value === 'number' && !selected) || undefined
                }
                aria-describedby={describedBy}
                className={selected ? 'has-icon' : undefined}
                placeholder={`Any ${lowerLabel}`}
                value={query ?? draftText ?? display}
                readOnly={sheet}
                onPointerDown={(event) => {
                    if (event.pointerType !== 'mouse' && coarsePointer()) {
                        event.preventDefault();
                        setSheet(true);
                    }
                }}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setDraftText(undefined);
                    setOpen(true);
                    setActive(event.target.value.trim() ? 1 : 0);
                }}
                onBlur={() => {
                    if (query !== null) resolveTyped(query);
                    else setOpen(false);
                }}
                onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    const count = filtered.length + 1;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        if (!open) {
                            setOpen(true);
                            setActive(selected ? filtered.indexOf(selected) + 1 : 0);
                            return;
                        }
                        setActive(
                            (current) =>
                                (current + (event.key === 'ArrowDown' ? 1 : -1) + count) % count,
                        );
                    } else if (event.key === 'Enter') {
                        if (open) {
                            event.preventDefault();
                            commit(active === 0 ? undefined : filtered[active - 1]?.hash);
                        } else if (query !== null) {
                            event.preventDefault();
                            resolveTyped(query);
                        }
                    } else if (event.key === 'Escape') {
                        if (open || query !== null || draft) {
                            event.preventDefault();
                            event.stopPropagation();
                            setQuery(null);
                            setDraftText(undefined);
                            setOpen(false);
                        }
                    } else if (
                        event.key === 'Backspace' &&
                        (event.currentTarget.value === '' ||
                            (event.currentTarget.selectionStart === 0 &&
                                event.currentTarget.selectionEnd ===
                                    event.currentTarget.value.length)) &&
                        query === null &&
                        value !== undefined
                    ) {
                        event.preventDefault();
                        commit(undefined);
                    }
                }}
            />
            {open && listbox(false)}
            {sheet && (
                <SelectorSheet
                    label={label}
                    onClose={() => {
                        setSheet(false);
                        setQuery(null);
                    }}
                    query={query ?? ''}
                    onQuery={(next) => {
                        setQuery(next);
                        setActive(0);
                    }}
                >
                    {listbox(true)}
                </SelectorSheet>
            )}
        </div>
    );
}

/** Touch: options open in a top-anchored sheet with its own search field above the keyboard. */
function SelectorSheet({
    label,
    query,
    onQuery,
    onClose,
    children,
}: {
    label: string;
    query: string;
    onQuery(query: string): void;
    onClose(): void;
    children: ReactNode;
}) {
    return (
        <Modal title={`Choose ${label.toLowerCase()}`} onClose={onClose} className="selector-sheet">
            <label className="picker-search">
                Search
                <input
                    data-autofocus
                    type="search"
                    value={query}
                    placeholder="Name or hash…"
                    onChange={(event) => onQuery(event.target.value)}
                />
            </label>
            <div className="picker-results">{children}</div>
        </Modal>
    );
}
