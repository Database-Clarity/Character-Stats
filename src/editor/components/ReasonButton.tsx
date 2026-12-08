import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/**
 * A button that explains why it is unavailable. When `reason` is set it is `aria-disabled` rather
 * than `disabled`, so a click or tap opens the reason as text instead of hiding it in a tooltip.
 */
export function ReasonButton({
    reason,
    onClick,
    className = '',
    children,
}: {
    reason: string | undefined;
    onClick(): void;
    className?: string;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLSpanElement>(null);
    const noteId = useId();
    useEffect(() => {
        if (!open) return;
        const close = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [open]);
    useEffect(() => {
        if (!reason) setOpen(false);
    }, [reason]);
    return (
        <span className="reason-button" ref={root}>
            <button
                type="button"
                className={`${className}${reason ? ' is-unavailable' : ''}`}
                aria-disabled={reason ? true : undefined}
                aria-describedby={reason ? noteId : undefined}
                onClick={() => {
                    if (reason) setOpen(!open);
                    else onClick();
                }}
                onKeyDown={(event) => {
                    if (event.key === 'Escape' && open) {
                        event.stopPropagation();
                        setOpen(false);
                    }
                }}
            >
                {children}
            </button>
            <span id={noteId} role="note" className="reason-popover" hidden={!open}>
                {reason}
            </span>
        </span>
    );
}
