import {
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
    type Ref,
} from 'react';
import type { FieldSpec } from '../../core';
import { ManifestIcon, useManifest } from '../manifest';
import { useAnchoredPopup } from './useAnchoredPopup';
import { Modal } from './Modal';
import { useMediaMatch } from './useMediaMatch';
import { filterSelectorOptions, resolveSelectorText, type SelectorOption } from './selectorOptions';
import { selectorBlurAction, selectorKeyAction, type SelectorKeyAction } from './selectorKeys';

/** A list this short is all visible at once, so its sheet has no search field. */
const SEARCHABLE_OPTIONS = 8;

/**
 * A selector over a closed set (abilities of this stat, registered Supers, playable subclasses).
 * At rest the box shows the chosen name; on focus the same box filters, and the listbox opens as
 * an overlay of fixed height, so nothing around it moves. Empty means "any". A pasted hash that is
 * not in the set stays an invalid draft and is never written. Backspace and Delete only edit the
 * filter text: nothing is written until Enter, an option click or blur (`selectorKeyAction`), and
 * Escape restores the stored value.
 *
 * On touch the box is a button in all but name: it never opens the keyboard, and a completed tap
 * (never the press that starts a scroll) opens the choices in a sheet.
 */
export function SelectorCombobox({
    id,
    label,
    value,
    options,
    itemRef,
    unsetLabel,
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
    /** What the empty selector means, when it is not "Any {label}". */
    unsetLabel?: string | undefined;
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
    const touch = useMediaMatch('(pointer: coarse)');
    // An unresolved typed draft belongs to the value it was typed over; a new value drops it.
    const [typed, setTyped] = useState<{ text: string; over: unknown }>();
    const draftText = typed && Object.is(typed.over, value) ? typed.text : undefined;
    const setDraftText = (text: string | undefined) =>
        setTyped(text === undefined ? undefined : { text, over: value });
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
    // What the options are: "ability" for Ability, but "override" for Together with.
    const noun = itemRef === 'override' ? 'override' : label.toLowerCase();
    const unset = unsetLabel ?? `Any ${noun}`;
    const draft =
        draftText === undefined
            ? undefined
            : `Not a registered ${noun}: ${draftText.trim()} · Esc restores`;
    const reportDraft = useRef(onDraftChange);
    reportDraft.current = onDraftChange;
    useEffect(() => {
        reportDraft.current?.(draft);
    }, [draft]);
    // A removed row's cell must not leave its message behind in the table status.
    useEffect(() => () => reportDraft.current?.(undefined), []);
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
    function openSheet(text: string | null = null) {
        setQuery(text);
        setActive(text ? 1 : selected ? filtered.indexOf(selected) + 1 : 0);
        setSheet(true);
    }
    const listbox = (inSheet: boolean) => (
        <ul
            ref={inSheet ? undefined : popup}
            popover={inSheet ? undefined : 'manual'}
            id={inSheet ? `${listId}-sheet` : listId}
            role="listbox"
            aria-label={`${label} options`}
            className={inSheet ? 'selector-sheet-list' : 'selector-listbox'}
        >
            <li
                role="option"
                id={`${inSheet ? `${listId}-sheet` : listId}-any`}
                aria-selected={value === undefined}
                data-active={active === 0 || undefined}
                className="selector-option selector-any"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                    commit(undefined);
                    setSheet(false);
                }}
            >
                <span className="selector-option-name">{unset}</span>
            </li>
            {filtered.map((option, index) => (
                <li
                    key={option.hash}
                    role="option"
                    id={`${inSheet ? `${listId}-sheet` : listId}-${option.hash}`}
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
                        size={inSheet ? 28 : 20}
                        decorative
                    />
                    <span className="selector-option-text">
                        <span className="selector-option-name">{nameOf(option)}</span>
                        {noteOf(option) && (
                            <span className="muted selector-option-note">{noteOf(option)}</span>
                        )}
                        <span className="mono muted selector-option-hash">{option.hash}</span>
                    </span>
                </li>
            ))}
            {!filtered.length && (
                <li className="muted selector-empty" role="presentation">
                    No registered {noun} matches
                </li>
            )}
        </ul>
    );
    const activeOption = active > 0 ? filtered[active - 1] : undefined;
    const activeId = (list: string) =>
        active === 0 ? `${list}-any` : activeOption ? `${list}-${activeOption.hash}` : undefined;
    const popup = useAnchoredPopup<HTMLUListElement>(open, activeId(listId));
    function run(
        action: SelectorKeyAction,
        event?: { preventDefault(): void; stopPropagation(): void },
    ) {
        if (action.type === 'default') return false;
        event?.preventDefault();
        switch (action.type) {
            case 'open':
                setOpen(true);
                setActive(action.active);
                break;
            case 'move':
                setActive(action.active);
                break;
            case 'choose':
                commit(action.active === 0 ? undefined : filtered[action.active - 1]?.hash);
                setSheet(false);
                break;
            case 'resolve':
                // The sheet stays open on a search without matches; it has no draft to keep.
                if (!sheet) resolveTyped(query ?? '');
                break;
            case 'restore':
                event?.stopPropagation();
                setQuery(null);
                setDraftText(undefined);
                setOpen(false);
                break;
        }
        return true;
    }
    const keyState = {
        open,
        query,
        draft: !!draft,
        active,
        count: filtered.length + 1,
        selected: selected ? filtered.indexOf(selected) + 1 : 0,
    };
    return (
        <div className={`selector-combobox${open ? ' is-open' : ''}${touch ? ' is-touch' : ''}`}>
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
                aria-expanded={open || sheet}
                aria-haspopup={touch ? 'dialog' : 'listbox'}
                aria-controls={open ? listId : undefined}
                aria-autocomplete={touch ? 'none' : 'list'}
                aria-activedescendant={open ? activeId(listId) : undefined}
                aria-invalid={
                    invalid || !!draft || (typeof value === 'number' && !selected) || undefined
                }
                aria-describedby={describedBy}
                className={selected ? 'has-icon' : undefined}
                placeholder={unset}
                value={(touch ? null : query) ?? draftText ?? display}
                readOnly={touch}
                inputMode={touch ? 'none' : undefined}
                onFocus={(event) => {
                    if (!touch) event.currentTarget.select();
                }}
                onClick={(event) => {
                    if (touch) openSheet();
                    else if (!open && event.nativeEvent.detail) {
                        setActive(keyState.selected);
                        setOpen(true);
                    }
                }}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setDraftText(undefined);
                    setOpen(true);
                    setActive(event.target.value.trim() ? 1 : 0);
                }}
                onBlur={() => {
                    if (touch) return;
                    if (!run(selectorBlurAction(query))) setOpen(false);
                }}
                onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (touch && !draft) {
                        // A keyboard attached to a tablet: the same keys open the sheet.
                        const typed =
                            event.key.length === 1 && !event.ctrlKey && !event.metaKey
                                ? event.key.trim()
                                : undefined;
                        if (typed === undefined && !/^(Enter|ArrowDown|ArrowUp)$/.test(event.key))
                            return;
                        event.preventDefault();
                        openSheet(typed || null);
                        return;
                    }
                    run(selectorKeyAction(event.key, keyState), event);
                }}
            />
            {open && listbox(false)}
            {sheet && (
                <SelectorSheet
                    label={noun}
                    searchable={options.length > SEARCHABLE_OPTIONS}
                    typing={!!query}
                    onClose={() => {
                        setSheet(false);
                        setQuery(null);
                    }}
                    query={query ?? ''}
                    listId={`${listId}-sheet`}
                    activeId={activeId(`${listId}-sheet`)}
                    onQuery={(next) => {
                        setQuery(next);
                        setActive(next.trim() ? 1 : 0);
                    }}
                    onKeyDown={(event) => {
                        // The sheet list is always open; Escape closes the sheet (Modal).
                        if (event.key === 'Escape') return;
                        run(selectorKeyAction(event.key, { ...keyState, open: true }), event);
                    }}
                >
                    {listbox(true)}
                </SelectorSheet>
            )}
        </div>
    );
}

/**
 * Touch: every choice in a sheet, opened at the current one. The search field waits for a tap, so
 * the keyboard never covers a list nobody asked to filter.
 */
function SelectorSheet({
    label,
    searchable,
    typing,
    query,
    listId,
    activeId,
    onQuery,
    onKeyDown,
    onClose,
    children,
}: {
    label: string;
    searchable: boolean;
    /** Opened by typing on an attached keyboard: the search field takes over at once. */
    typing: boolean;
    query: string;
    listId: string;
    activeId: string | undefined;
    onQuery(query: string): void;
    onKeyDown(event: KeyboardEvent<HTMLInputElement>): void;
    onClose(): void;
    children: ReactNode;
}) {
    const body = useRef<HTMLDivElement>(null);
    const [autoFocus] = useState(typing);
    // A plain effect: the list has a size only once Modal's own effect has shown the dialog.
    useEffect(() => {
        body.current
            ?.querySelector('[role="option"][aria-selected="true"]')
            ?.scrollIntoView({ block: 'center' });
    }, []);
    return (
        <Modal
            title={`Choose ${label.toLowerCase()}`}
            onClose={onClose}
            sheet
            className={`selector-sheet${searchable ? ' is-searchable' : ''}`}
            focusInput={false}
        >
            {searchable && (
                <input
                    {...(autoFocus ? { 'data-autofocus': true } : {})}
                    className="sheet-search"
                    type="search"
                    role="combobox"
                    aria-label={`Search ${label.toLowerCase()} by name or hash`}
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-autocomplete="list"
                    aria-activedescendant={activeId}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="done"
                    value={query}
                    placeholder="Search name or hash…"
                    onChange={(event) => onQuery(event.target.value)}
                    onKeyDown={onKeyDown}
                />
            )}
            <div className="sheet-body" ref={body}>
                {children}
            </div>
        </Modal>
    );
}
