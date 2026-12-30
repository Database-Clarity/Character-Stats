import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from './Modal';
import { PHONE_LAYOUT_QUERY, useMediaMatch } from './useMediaMatch';

export interface ItemAction {
    label: string;
    onSelect(): void;
    danger?: boolean;
    disabled?: boolean;
}
/** A ⋯ menu: anchored to its trigger, or an action sheet in the phone layout. */
export function ItemMenu({
    actions,
    label,
    openSignal = 0,
    onSignalHandled,
    tabStop = true,
    focusOnClose,
    trigger: triggerContent = '⋯',
    triggerClassName = 'icon-button',
}: {
    actions: ItemAction[];
    label: string;
    openSignal?: number;
    /** Called once a non-zero `openSignal` has opened the menu, so the owner can clear it. */
    onSignalHandled?: () => void;
    /** False takes the trigger out of the Tab order (a roving list opens it from the keyboard). */
    tabStop?: boolean;
    /** Where focus goes when the menu closes; defaults to the trigger. */
    focusOnClose?: () => HTMLElement | null | undefined;
    /** Visible trigger content; the accessible name is always `label`. */
    trigger?: ReactNode;
    triggerClassName?: string;
}) {
    const menuId = useId();
    const phone = useMediaMatch(PHONE_LAYOUT_QUERY);
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const popup = useRef<HTMLDivElement>(null);
    const [position, setPosition] = useState({ top: 0, left: 0 });
    const trigger = useRef<HTMLButtonElement>(null);
    const refocus = () => (focusOnClose?.() ?? trigger.current)?.focus();
    useEffect(() => {
        if (!openSignal) return;
        setOpen(true);
        onSignalHandled?.();
    }, [openSignal]);
    useEffect(() => {
        if (!open || phone) return;
        const menu = popup.current!;
        const box = trigger.current!.getBoundingClientRect();
        const height = menu.offsetHeight;
        setPosition({
            left: Math.max(
                8,
                Math.min(
                    document.documentElement.clientWidth - menu.offsetWidth - 8,
                    box.right - menu.offsetWidth,
                ),
            ),
            top:
                box.bottom + height + 4 > window.innerHeight
                    ? Math.max(8, box.top - height - 4)
                    : box.bottom + 4,
        });
        menu.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
        function close(event: PointerEvent) {
            if (
                !menu.contains(event.target as Node) &&
                !root.current?.contains(event.target as Node)
            )
                setOpen(false);
        }
        function dismissOnScroll(event: Event) {
            if (event.target instanceof Node && menu.contains(event.target)) return;
            if (menu.contains(document.activeElement)) refocus();
            setOpen(false);
        }
        document.addEventListener('pointerdown', close);
        window.addEventListener('scroll', dismissOnScroll, true);
        window.addEventListener('resize', dismissOnScroll);
        return () => {
            document.removeEventListener('pointerdown', close);
            window.removeEventListener('scroll', dismissOnScroll, true);
            window.removeEventListener('resize', dismissOnScroll);
        };
    }, [open, phone]);
    const choose = (action: ItemAction) => {
        setOpen(false);
        action.onSelect();
        refocus();
    };
    if (phone)
        return (
            <div className="item-menu" ref={root}>
                <button
                    ref={trigger}
                    className={`${triggerClassName} menu-trigger`}
                    aria-label={label}
                    tabIndex={tabStop ? undefined : -1}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    onClick={() => setOpen(true)}
                >
                    {triggerContent}
                </button>
                {open && (
                    <Modal
                        title={label}
                        sheet
                        className="action-sheet"
                        focusInput={false}
                        onClose={() => {
                            setOpen(false);
                            refocus();
                        }}
                    >
                        <div className="sheet-body">
                            {actions.map((action) => (
                                <button
                                    key={action.label}
                                    type="button"
                                    disabled={action.disabled}
                                    className={`sheet-action${action.danger ? ' danger' : ''}`}
                                    onClick={() => choose(action)}
                                >
                                    {action.label}
                                </button>
                            ))}
                        </div>
                    </Modal>
                )}
            </div>
        );
    return (
        <div
            className="item-menu"
            ref={root}
            onKeyDown={(e) => {
                if (e.key === 'Escape' || (e.key === 'ArrowLeft' && open && focusOnClose)) {
                    setOpen(false);
                    refocus();
                    e.stopPropagation();
                }
                if (e.key === 'Tab') setOpen(false);
                if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
                    e.preventDefault();
                    if (!open) {
                        setOpen(true);
                        return;
                    }
                    const buttons = Array.from(
                        popup.current!.querySelectorAll<HTMLButtonElement>(
                            '[role="menuitem"]:not(:disabled)',
                        ),
                    );
                    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                    buttons[
                        e.key === 'Home'
                            ? 0
                            : e.key === 'End'
                              ? buttons.length - 1
                              : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) %
                                buttons.length
                    ]?.focus();
                }
            }}
        >
            <button
                ref={trigger}
                className={`${triggerClassName} menu-trigger`}
                aria-label={label}
                tabIndex={tabStop ? undefined : -1}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                onClick={() => setOpen(!open)}
            >
                {triggerContent}
            </button>
            {open &&
                createPortal(
                    <div
                        ref={popup}
                        role="menu"
                        id={menuId}
                        aria-label={label}
                        className="menu-popup"
                        style={{ position: 'fixed', top: position.top, left: position.left }}
                    >
                        {actions.map((action) => (
                            <button
                                key={action.label}
                                role="menuitem"
                                disabled={action.disabled}
                                className={action.danger ? 'danger' : ''}
                                onClick={() => choose(action)}
                            >
                                {action.label}
                            </button>
                        ))}
                    </div>,
                    document.body,
                )}
        </div>
    );
}
