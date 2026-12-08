import { useEffect, useRef, useState } from 'react';

/**
 * The ☰ menu at the right of the desktop top bar: the data source (first line, so it is never
 * hover-only), Recovery, Keyboard shortcuts and sign-out. Phones use the bottom bar's More sheet.
 */
export function RepositoryMenu({
    accountLabel,
    sourceLabel,
    readOnly,
    onRecovery,
    onShortcuts,
    exitLabel,
    onExit,
}: {
    accountLabel: string;
    sourceLabel: string;
    readOnly: boolean;
    onRecovery(): void;
    onShortcuts(): void;
    exitLabel: string;
    onExit(): void;
}) {
    const [open, setOpen] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    function focusItem(last = false) {
        requestAnimationFrame(() => {
            const items = panelRef.current?.querySelectorAll<HTMLButtonElement>(
                '[role="menuitem"]:not(:disabled)',
            );
            (last ? items?.[items.length - 1] : items?.[0])?.focus();
        });
    }
    function openMenu(last = false) {
        setOpen(true);
        focusItem(last);
    }
    useEffect(() => {
        if (!open) return;
        const closeOnOutsidePointer = (event: PointerEvent) => {
            if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', closeOnOutsidePointer);
        return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
    }, [open]);
    return (
        <div
            className="more-menu"
            ref={menuRef}
            onBlur={(event) => {
                const nextTarget = event.relatedTarget as Node | null;
                if (!menuRef.current?.contains(nextTarget) || nextTarget === triggerRef.current)
                    setOpen(false);
            }}
            onKeyDown={(event) => {
                if (event.key === 'Escape' && open) {
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(false);
                    triggerRef.current?.focus();
                    return;
                }
                if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
                if (
                    event.target === triggerRef.current &&
                    !open &&
                    (event.key === 'ArrowDown' || event.key === 'ArrowUp')
                ) {
                    event.preventDefault();
                    event.stopPropagation();
                    openMenu(event.key === 'ArrowUp');
                    return;
                }
                const items = Array.from(
                    panelRef.current?.querySelectorAll<HTMLButtonElement>(
                        '[role="menuitem"]:not(:disabled)',
                    ) ?? [],
                );
                if (!items.length) return;
                event.preventDefault();
                event.stopPropagation();
                const index = items.indexOf(event.target as HTMLButtonElement);
                const next =
                    event.key === 'Home'
                        ? 0
                        : event.key === 'End'
                          ? items.length - 1
                          : event.target === triggerRef.current
                            ? event.key === 'ArrowDown'
                                ? 0
                                : items.length - 1
                            : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) %
                              items.length;
                items[next]?.focus();
            }}
        >
            <button
                ref={triggerRef}
                className="more-menu-trigger"
                type="button"
                aria-label="Repository options"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? 'repository-options-menu' : undefined}
                onClick={() => {
                    if (open) setOpen(false);
                    else openMenu();
                }}
            >
                <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                >
                    <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
            </button>
            {open && (
                <div
                    ref={panelRef}
                    id="repository-options-menu"
                    className="more-menu-panel"
                    role="menu"
                    aria-label="Repository options"
                >
                    <div
                        className="more-menu-identity"
                        role="group"
                        aria-label="Repository identity"
                    >
                        <span>{readOnly ? 'Source' : 'Repository'}</span>
                        <strong className="account-repo">
                            {readOnly ? 'Local dev data (read-only)' : accountLabel}
                        </strong>
                        {!readOnly && sourceLabel !== accountLabel && (
                            <span className="account-source mono">{sourceLabel}</span>
                        )}
                    </div>
                    <div className="more-menu-actions" role="group" aria-label="Actions">
                        <button
                            role="menuitem"
                            tabIndex={-1}
                            type="button"
                            onClick={() => {
                                setOpen(false);
                                // The menu item unmounts; give the dialog a live opener to return focus to.
                                triggerRef.current?.focus();
                                onRecovery();
                            }}
                        >
                            Recovery
                        </button>
                        <button
                            role="menuitem"
                            tabIndex={-1}
                            type="button"
                            onClick={() => {
                                setOpen(false);
                                triggerRef.current?.focus();
                                onShortcuts();
                            }}
                        >
                            Keyboard shortcuts <kbd aria-hidden="true">?</kbd>
                        </button>
                        <button
                            role="menuitem"
                            tabIndex={-1}
                            type="button"
                            className="account-button"
                            onClick={() => {
                                setOpen(false);
                                // The menu item unmounts; give the dialog a live opener to return focus to.
                                triggerRef.current?.focus();
                                onExit();
                            }}
                        >
                            <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.7"
                                aria-hidden="true"
                            >
                                <path d="M10 4H4v16h6M10 12h11m-5-5 5 5-5 5" />
                            </svg>
                            {exitLabel}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
