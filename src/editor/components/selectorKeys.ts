/**
 * Keyboard model of `SelectorCombobox`, kept pure so it can be tested. Backspace, Delete and
 * typing always edit the filter text like any text box: nothing is committed until Enter, a
 * click on an option or blur. Escape restores the stored value.
 */
export interface SelectorKeyState {
    /** The listbox is open. */
    open: boolean;
    /** Filter text while editing, or `null` at rest. */
    query: string | null;
    /** An unresolved typed draft ("Not a registered ability") is showing. */
    draft: boolean;
    /** Active list position: 0 is "Any", n is the nth filtered option. */
    active: number;
    /** Positions in the list: the filtered options plus "Any". */
    count: number;
    /** List position of the stored value, 0 when unset or filtered out. */
    selected: number;
}

export type SelectorKeyAction =
    /** Let the input handle the key (typing, Backspace, Delete, Tab). */
    | { type: 'default' }
    | { type: 'open'; active: number }
    | { type: 'move'; active: number }
    /** Commit the option at `active` (0 is "Any"). */
    | { type: 'choose'; active: number }
    /** Resolve the typed text: an exact name, a hash, empty for "Any", or an invalid draft. */
    | { type: 'resolve' }
    /** Drop the filter text and any draft; the stored value is unchanged. */
    | { type: 'restore' };

export function selectorKeyAction(key: string, state: SelectorKeyState): SelectorKeyAction {
    switch (key) {
        case 'ArrowDown':
        case 'ArrowUp': {
            if (!state.open) return { type: 'open', active: state.selected };
            const count = Math.max(1, state.count);
            const step = key === 'ArrowDown' ? 1 : -1;
            return { type: 'move', active: (state.active + step + count) % count };
        }
        case 'Home':
        case 'End':
            if (!state.open) return { type: 'default' };
            return { type: 'move', active: key === 'Home' ? 0 : Math.max(0, state.count - 1) };
        case 'Enter':
            if (state.open) {
                // An active position past the list (typed text with no match) is resolved as text,
                // so a typo never commits "Any".
                if (state.active > 0 && state.active >= state.count)
                    return state.query !== null ? { type: 'resolve' } : { type: 'default' };
                return { type: 'choose', active: state.active };
            }
            return state.query !== null ? { type: 'resolve' } : { type: 'default' };
        case 'Escape':
            return state.open || state.query !== null || state.draft
                ? { type: 'restore' }
                : { type: 'default' };
        default:
            return { type: 'default' };
    }
}

/** Blur commits typed text (empty text means "Any"); untouched text just closes the list. */
export function selectorBlurAction(query: string | null): SelectorKeyAction {
    return query === null ? { type: 'default' } : { type: 'resolve' };
}
