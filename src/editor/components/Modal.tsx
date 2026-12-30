import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Modal({
    title,
    onClose,
    children,
    busy = false,
    className = '',
    focusInput = true,
    sheet = false,
}: {
    title: string;
    onClose(): void;
    children: ReactNode;
    busy?: boolean;
    className?: string;
    /** Focus the first text input when nothing is marked `data-autofocus` (off on touch). */
    focusInput?: boolean;
    /** A picker or menu: docks to the bottom edge on phones, and a tap outside closes it. */
    sheet?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current!;
        const opener = document.activeElement as HTMLElement | null;
        dialog.showModal();
        // showModal() focuses the first focusable (the close button), so override it. Without a
        // field to focus the dialog itself takes it: no stray focus ring, no on-screen keyboard.
        (
            dialog.querySelector<HTMLElement>('[data-autofocus]') ??
            (focusInput
                ? dialog.querySelector<HTMLElement>('input:not([type=checkbox]),textarea,select')
                : null) ??
            dialog
        ).focus();
        return () => {
            dialog.close();
            // The opener is where the reader left it; focusing must not scroll the page under them.
            if (opener?.isConnected) opener.focus({ preventScroll: true });
        };
    }, []);
    const dialog = (
        <dialog
            ref={ref}
            className={`${className}${sheet ? ' sheet' : ''}`}
            aria-label={title}
            tabIndex={-1}
            onClick={(event) => {
                // The backdrop belongs to the dialog element; its own padding does not close it.
                if (!sheet) return;
                event.stopPropagation();
                if (busy || event.target !== event.currentTarget) return;
                const box = event.currentTarget.getBoundingClientRect();
                if (
                    event.clientX < box.left ||
                    event.clientX > box.right ||
                    event.clientY < box.top ||
                    event.clientY > box.bottom
                )
                    onClose();
            }}
            onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                if (!busy) onClose();
            }}
            onCancel={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!busy) onClose();
            }}
        >
            <header className="dialog-heading">
                <h2>{title}</h2>
                <button aria-label={`Close ${title}`} disabled={busy} onClick={onClose}>
                    ×
                </button>
            </header>
            {children}
        </dialog>
    );
    // A sheet opens from inside labels, rows and table cells: rendered on the body, it takes neither
    // their styles nor their clicks (a tap inside a label would activate its field again).
    return sheet && typeof document !== 'undefined' ? createPortal(dialog, document.body) : dialog;
}
