import { useEffect, useRef, useState } from 'react';

interface InlineEditProps {
    value: string;
    onCommit: (next: string) => void;
    ariaLabel: string;
    className?: string;
    placeholder?: string;
    multiline?: boolean;
    modified?: boolean;
    /** Allows committing an empty string (used for optional hints). */
    allowEmpty?: boolean;
}

/**
 * Click-to-edit inline text field for WYSIWYG-lite editing. Keeps normal tooltip typography
 * intact until clicked, then swaps into a focused input/textarea with Enter/Escape handling.
 */
export function InlineEdit({
    value,
    onCommit,
    ariaLabel,
    className = '',
    placeholder,
    multiline = false,
    modified = false,
    allowEmpty = false,
}: InlineEditProps) {
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(value);
    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

    useEffect(() => {
        if (!editing) setText(value);
    }, [value, editing]);

    useEffect(() => {
        if (!editing) return;
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        el.select();
    }, [editing]);

    const commit = () => {
        setEditing(false);
        const trimmed = text.trim();
        if (!allowEmpty && !trimmed) {
            setText(value);
            return;
        }
        if (trimmed !== value) onCommit(trimmed);
    };

    const cancel = () => {
        setEditing(false);
        setText(value);
    };

    if (editing) {
        if (multiline) {
            return (
                <textarea
                    ref={(node) => {
                        inputRef.current = node;
                    }}
                    className={`inline-input multiline ${className}`.trim()}
                    aria-label={ariaLabel}
                    value={text}
                    rows={3}
                    onChange={(event) => setText(event.target.value)}
                    onBlur={commit}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            cancel();
                        } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                            event.preventDefault();
                            commit();
                        }
                    }}
                />
            );
        }
        return (
            <input
                ref={(node) => {
                    inputRef.current = node;
                }}
                type="text"
                className={`inline-input ${className}`.trim()}
                aria-label={ariaLabel}
                value={text}
                size={Math.max(8, Math.min(34, text.length + 2))}
                onChange={(event) => setText(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                        event.preventDefault();
                        commit();
                    } else if (event.key === 'Escape') {
                        event.preventDefault();
                        cancel();
                    }
                }}
            />
        );
    }

    const empty = value.length === 0;
    return (
        <button
            type="button"
            className={
                `inline-trigger ${className}` +
                (modified ? ' modified' : '') +
                (empty ? ' empty' : '')
            }
            aria-label={ariaLabel}
            title="Click to edit"
            onClick={() => {
                setText(value);
                setEditing(true);
            }}
        >
            {empty ? (placeholder ?? 'Edit') : value}
        </button>
    );
}
