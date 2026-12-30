import {
    createContext,
    Fragment,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { equal } from '../state/editing';
import { useAnchoredPopup } from './useAnchoredPopup';
import { NumberInput } from './NumberInput';
import { activeOutline, outlineTop } from './outlineSpy';
import { Modal } from './Modal';
import { PHONE_LAYOUT_QUERY, useMediaMatch } from './useMediaMatch';

export { PHONE_LAYOUT_QUERY, useMediaMatch };

/** Context (cooldown context, Speed preview) is a docked column from 1024px up (classes XL, L). */
export const DOCKED_CONTEXT_QUERY = '(min-width: 1024px)';
/** The outline is a fixed rail at XL; below that it opens as a popover from the tab row. */
export const OUTLINE_RAIL_QUERY = '(min-width: 1280px)';

export function useDockedContext(): boolean {
    return useMediaMatch(DOCKED_CONTEXT_QUERY);
}

/** Where a page can place controls in the stat's tab row (the outline popover trigger). */
export const TabRowSlotContext = createContext<HTMLElement | null>(null);

export function Collapse({
    storageKey,
    title,
    children,
    className = '',
    initiallyOpen = true,
}: {
    storageKey: string;
    title: ReactNode;
    children: ReactNode;
    className?: string;
    initiallyOpen?: boolean;
}) {
    const [open, setOpen] = useState(() => {
        try {
            const saved =
                typeof window !== 'undefined'
                    ? window.localStorage.getItem(`clarity:collapse:${storageKey}`)
                    : null;
            return saved === null ? initiallyOpen : saved === 'true';
        } catch {
            return initiallyOpen;
        }
    });
    return (
        <details
            className={`collapse ${className}`}
            open={open}
            onToggle={(e) => {
                const next = e.currentTarget.open;
                setOpen(next);
                try {
                    window.localStorage.setItem(`clarity:collapse:${storageKey}`, String(next));
                } catch {
                    /* Private browsing may disable storage. */
                }
            }}
        >
            <summary>{title}</summary>
            <div className="collapse-body">{children}</div>
        </details>
    );
}
export function Modified({
    value,
    saved,
    onRevert,
    children,
    field,
    label,
    modified,
    revertTitle,
}: {
    value: unknown;
    saved: unknown;
    onRevert(): void;
    children: ReactNode;
    field: string;
    /** Readable field name for the revert button; falls back to the raw `field` path. */
    label?: string | undefined;
    modified?: boolean | undefined;
    revertTitle?: string | undefined;
}) {
    const changed = modified ?? !equal(value, saved);
    return (
        <div data-field={field} className={`field-frame ${changed ? 'is-modified' : ''}`}>
            {changed && (
                <button
                    className="revert-field"
                    aria-label={`Revert ${label ?? field}`}
                    title={revertTitle ?? `Saved: ${JSON.stringify(saved) ?? '(not set)'}`}
                    onClick={onRevert}
                >
                    <span className="modified-dot" /> ↶
                </button>
            )}
            {children}
        </div>
    );
}
/**
 * Stat slider with a linked number input. `help` adds an ⓘ beside the label (kept outside the
 * `<label>` so it never joins the slider's accessible name); `className` lets a host lay the
 * control out inline, e.g. `context-control` for label · slider · number on one row.
 */
export function StatControl({
    value,
    onChange,
    label,
    help,
    className,
}: {
    value: number;
    onChange(value: number): void;
    label: string;
    help?: string | undefined;
    className?: string | undefined;
}) {
    const labelElement = <label htmlFor={`slider-${label}`}>{label}</label>;
    return (
        <div className={className ? `stat-control ${className}` : 'stat-control'}>
            {help ? (
                <span className="stat-control-label">
                    {labelElement}
                    <FieldHelp label={label} text={help} />
                </span>
            ) : (
                labelElement
            )}
            <div className="slider-input">
                <input
                    id={`slider-${label}`}
                    type="range"
                    min={0}
                    max={200}
                    value={value}
                    onChange={(e) => onChange(Number(e.target.value))}
                />
                <NumberInput
                    aria-label={`${label} number`}
                    inputMode="numeric"
                    step={1}
                    constraints={{ min: 0, max: 200 }}
                    value={value}
                    onChangeValue={(raw) => onChange(Math.min(200, Math.max(0, Number(raw))))}
                />
            </div>
        </div>
    );
}
/** The nearest element (itself included) that scrolls vertically; null means the viewport. */
export function scrollingAncestor(element: HTMLElement | null): HTMLElement | null {
    for (let node = element; node; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowY;
        if (overflow === 'auto' || overflow === 'scroll') return node;
    }
    return null;
}

/**
 * Opens or closes every section while keeping the first visible section at the same viewport
 * offset, so Collapse all / Expand all never throw away the reading position.
 */
export function toggleSectionsKeepingAnchor(page: HTMLElement, open: boolean): void {
    const scroller = scrollingAncestor(page) ?? document.scrollingElement;
    const viewTop =
        scroller instanceof HTMLElement && scroller !== document.scrollingElement
            ? scroller.getBoundingClientRect().top
            : 0;
    const anchor = Array.from(page.querySelectorAll<HTMLElement>('[data-outline]')).find(
        (section) => section.getBoundingClientRect().bottom > viewTop + 1,
    );
    const before = anchor?.getBoundingClientRect().top;
    page.querySelectorAll('details').forEach((details) => (details.open = open));
    if (!anchor || before === undefined || !scroller) return;
    scroller.scrollTop += anchor.getBoundingClientRect().top - before;
}

/** One outline entry; `section` starts a new caption group when it differs from the previous. */
export interface OutlineItem {
    id: string;
    label: string;
    title?: string | undefined;
    changed?: boolean | undefined;
    section?: string | undefined;
}

/** Keys that scroll the page: pressing one ends the lock a click on an outline entry sets. */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);

export function LongPage({
    items,
    children,
    label,
    header,
}: {
    items: OutlineItem[];
    children: ReactNode;
    label: string;
    header?: ReactNode;
}) {
    const root = useRef<HTMLDivElement>(null);
    const headerRef = useRef<HTMLDivElement>(null);
    const [active, setActive] = useState(items[0]?.id);
    const [hasDetails, setHasDetails] = useState(false);
    const [anyOpen, setAnyOpen] = useState(false);
    // Set by an outline click so smooth scrolling (or a short last section) keeps the clicked
    // entry highlighted until the reader scrolls on their own.
    const locked = useRef(false);
    const rail = useMediaMatch(OUTLINE_RAIL_QUERY);
    const phone = useMediaMatch(PHONE_LAYOUT_QUERY);
    const slot = useContext(TabRowSlotContext);
    const [popoverOpen, setPopoverOpen] = useState(false);
    const popoverId = useId();
    const popoverRoot = useRef<HTMLDivElement>(null);
    const itemIds = items.map((i) => i.id);
    const itemKey = itemIds.join('|');
    const ids = useRef(itemIds);
    ids.current = itemIds;
    useEffect(() => {
        const page = root.current;
        if (!page) return;
        const scroller = scrollingAncestor(page);
        const target: HTMLElement | Window = scroller ?? window;
        let frame = 0;
        const measure = () => {
            frame = 0;
            const details = Array.from(page.querySelectorAll('details'));
            setHasDetails(details.length > 0);
            setAnyOpen(details.some((element) => element.open));
            const headerHeight = headerRef.current?.offsetHeight ?? 0;
            page.style.setProperty('--long-header-h', `${headerHeight}px`);
            if (locked.current) return;
            const sections = new Map<string, HTMLElement>();
            page.querySelectorAll<HTMLElement>('[data-outline]').forEach((element) => {
                const id = element.dataset.outline;
                if (id !== undefined && !sections.has(id)) sections.set(id, element);
            });
            const present = ids.current.filter((id) => sections.has(id));
            const tops = present.map((id) => outlineTop(sections.get(id)!));
            const box = scroller ?? document.scrollingElement ?? document.documentElement;
            const viewTop = scroller ? scroller.getBoundingClientRect().top : 0;
            const scrollable = box.scrollHeight > box.clientHeight + 2;
            const atEnd = scrollable && box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
            // The sections' 8px scroll margin plus 16px slack, below the sticky header.
            const index = activeOutline(tops, viewTop + headerHeight + 24, atEnd);
            const id = present[index];
            if (id !== undefined) setActive(id);
        };
        const schedule = () => {
            if (!frame) frame = requestAnimationFrame(measure);
        };
        const unlock = () => {
            locked.current = false;
            schedule();
        };
        const unlockOnKey = (event: KeyboardEvent) => {
            if (SCROLL_KEYS.has(event.key)) unlock();
        };
        const resize = new ResizeObserver(schedule);
        resize.observe(page);
        if (headerRef.current) resize.observe(headerRef.current);
        target.addEventListener('scroll', schedule, { passive: true });
        page.addEventListener('toggle', schedule, true);
        window.addEventListener('wheel', unlock, { passive: true, capture: true });
        window.addEventListener('touchstart', unlock, { passive: true, capture: true });
        window.addEventListener('keydown', unlockOnKey, true);
        // Dragging the scrollbar is a scroll of the reader's own.
        (scroller ?? window).addEventListener('pointerdown', unlock, true);
        schedule();
        return () => {
            if (frame) cancelAnimationFrame(frame);
            resize.disconnect();
            target.removeEventListener('scroll', schedule);
            page.removeEventListener('toggle', schedule, true);
            window.removeEventListener('wheel', unlock, true);
            window.removeEventListener('touchstart', unlock, true);
            window.removeEventListener('keydown', unlockOnKey, true);
            (scroller ?? window).removeEventListener('pointerdown', unlock, true);
        };
    }, [itemKey, phone, rail, header !== undefined]);
    useEffect(() => {
        if (!popoverOpen || phone) return;
        const close = (event: PointerEvent) => {
            if (!popoverRoot.current?.contains(event.target as Node)) setPopoverOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [popoverOpen, phone]);
    useEffect(() => {
        if (rail) setPopoverOpen(false);
    }, [rail]);
    function goTo(id: string) {
        const el = Array.from(
            root.current?.querySelectorAll<HTMLElement>('[data-outline]') ?? [],
        ).find((e) => e.dataset.outline === id);
        if (!el) return;
        setActive(id);
        locked.current = true;
        const own = el.querySelector('details');
        if (own) own.open = true;
        // A section inside a collapsed sheet: open every enclosing disclosure too.
        for (let node = el.parentElement; node; node = node.parentElement) {
            if (node instanceof HTMLDetailsElement) node.open = true;
        }
        el.scrollIntoView({
            block: 'start',
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
        });
        if (!rail) {
            setPopoverOpen(false);
            const target =
                el.querySelector<HTMLElement>('summary') ??
                el.querySelector<HTMLElement>('input, select, textarea, button:not(.revert-field)');
            if (target) target.focus({ preventScroll: true });
            else {
                el.tabIndex = -1;
                el.focus({ preventScroll: true });
            }
        }
    }
    const toggleAll = hasDetails && (
        <button
            type="button"
            className="outline-toggle-all"
            onClick={() => {
                if (!root.current) return;
                toggleSectionsKeepingAnchor(root.current, !anyOpen);
                setAnyOpen(!anyOpen);
            }}
        >
            {anyOpen ? 'Collapse all' : 'Expand all'}
        </button>
    );
    const heading = (
        <div className="outline-heading-row">
            <h2 className="outline-heading">On this page</h2>
            {toggleAll}
        </div>
    );
    const nav = (
        <nav className="outline" aria-label={`${label} outline`}>
            {items.map((item, index) => (
                <Fragment key={item.id}>
                    {item.section !== undefined && item.section !== items[index - 1]?.section && (
                        <div className="outline-section-caption">{item.section}</div>
                    )}
                    <button
                        type="button"
                        title={item.title}
                        aria-current={active === item.id ? 'location' : undefined}
                        onClick={() => {
                            if (!phone) return goTo(item.id);
                            // The page is inert until the sheet is gone.
                            setPopoverOpen(false);
                            requestAnimationFrame(() => goTo(item.id));
                        }}
                    >
                        <span className="outline-label">{item.label}</span>
                        {item.changed && (
                            <>
                                <span className="outline-changed-dot" aria-hidden="true" />
                                <span className="sr-only"> (changed)</span>
                            </>
                        )}
                    </button>
                </Fragment>
            ))}
        </nav>
    );
    return (
        <div className={`long-page${rail ? ' has-outline-rail' : ''}`}>
            {rail ? (
                <aside className="outline-shell">
                    {heading}
                    {nav}
                </aside>
            ) : (
                slot &&
                createPortal(
                    <div className="outline-popover-root" ref={popoverRoot}>
                        <button
                            type="button"
                            className="outline-trigger"
                            aria-expanded={popoverOpen}
                            aria-haspopup={phone ? 'dialog' : undefined}
                            aria-controls={phone ? undefined : popoverId}
                            onClick={() => setPopoverOpen(!popoverOpen)}
                            onKeyDown={(event) => {
                                if (event.key === 'Escape') setPopoverOpen(false);
                            }}
                        >
                            Outline <span aria-hidden="true">▾</span>
                        </button>
                        {phone ? (
                            popoverOpen && (
                                <Modal
                                    title="On this page"
                                    sheet
                                    className="outline-sheet"
                                    focusInput={false}
                                    onClose={() => setPopoverOpen(false)}
                                >
                                    <div className="sheet-body">{nav}</div>
                                    {toggleAll && <div className="sheet-footer">{toggleAll}</div>}
                                </Modal>
                            )
                        ) : (
                            <div
                                id={popoverId}
                                className="outline-popover"
                                hidden={!popoverOpen}
                                onKeyDown={(event) => {
                                    if (event.key === 'Escape') {
                                        setPopoverOpen(false);
                                        popoverRoot.current
                                            ?.querySelector<HTMLElement>('.outline-trigger')
                                            ?.focus();
                                    }
                                }}
                            >
                                {heading}
                                {nav}
                            </div>
                        )}
                    </div>,
                    slot,
                )
            )}
            <div className="scroll-pane long-content" ref={root}>
                {header !== undefined && (
                    <div className="long-header" ref={headerRef}>
                        {header}
                    </div>
                )}
                {children}
            </div>
        </div>
    );
}

/**
 * A field's readable label, followed by the source key in dimmed text. Most fields are required,
 * so form labels tag the exceptions as optional instead of marking every required field.
 */
export function FieldName({
    spec,
    markOptional = false,
}: {
    spec: {
        key: string;
        label?: string | undefined;
        required?: boolean | undefined;
        published?: boolean | undefined;
    };
    markOptional?: boolean;
}) {
    return (
        <span className="field-name">
            <span>{spec.label ?? spec.key}</span>
            {markOptional && !spec.required && <span className="field-optional">optional</span>}
            {spec.published === false && (
                <span className="field-optional field-unpublished">unpublished · not exported</span>
            )}
            {spec.label !== undefined && spec.label !== spec.key && (
                <span className="field-key" aria-hidden="true">
                    {spec.key}
                </span>
            )}
        </span>
    );
}

function FieldNote({ id, open, text }: { id: string; open: boolean; text: string }) {
    const ref = useAnchoredPopup<HTMLSpanElement>(open);
    return (
        <span
            ref={ref}
            id={id}
            role="note"
            popover="manual"
            hidden={!open}
            className="field-help-popover"
        >
            {text}
        </span>
    );
}

/**
 * A one-line status or meta text that may be cut off. An issue (error or warning) is a button
 * whose click, tap or Enter opens the complete text in a popover, so no message is hover-only.
 */
export function StatusText({
    text,
    tone,
    className = '',
}: {
    text: string;
    tone?: string | undefined;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLSpanElement>(null);
    const id = useId();
    useEffect(() => {
        if (!open) return;
        const close = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [open]);
    useEffect(() => setOpen(false), [text]);
    if (tone !== 'error' && tone !== 'warning')
        return <span className={`status-text ${className}`}>{text}</span>;
    return (
        <span className={`status-text-root ${className}`} ref={root}>
            <button
                type="button"
                className="status-text status-text-button"
                aria-expanded={open}
                aria-controls={id}
                onClick={() => setOpen(!open)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape' && open) {
                        event.stopPropagation();
                        setOpen(false);
                    }
                }}
            >
                {text}
            </button>
            <FieldNote id={id} open={open} text={text} />
        </span>
    );
}

/** Author-facing help for a field: editor `help` when present, else the schema description. */
export const fieldHelpText = (spec: { help?: string | undefined; description: string }) =>
    spec.help ?? spec.description;

/**
 * Info button with a help popover. Click, tap, Enter or Space pins it open; a mouse hover previews
 * it; Escape, a second press or a click elsewhere closes it. Safe inside a `<summary>`: it never
 * toggles the surrounding disclosure.
 */
export function FieldHelp({ label, text }: { label: string; text: string }) {
    const [pinned, setPinned] = useState(false);
    const [hovered, setHovered] = useState(false);
    const root = useRef<HTMLSpanElement>(null);
    const id = useId();
    const open = pinned || hovered;
    useEffect(() => {
        if (!pinned) return;
        const close = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) setPinned(false);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, [pinned]);
    return (
        <span
            className="field-help-root"
            ref={root}
            onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(true)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && setHovered(false)}
        >
            <button
                type="button"
                className="field-help"
                aria-label={`About ${label}`}
                aria-expanded={open}
                aria-controls={id}
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setPinned(!pinned);
                    setHovered(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Escape' && open) {
                        e.stopPropagation();
                        setPinned(false);
                        setHovered(false);
                    }
                    // Space and Enter would also toggle a surrounding <summary>.
                    if (e.key === ' ' || e.key === 'Enter') e.stopPropagation();
                }}
            >
                <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                    focusable="false"
                >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 11v6" />
                    <circle cx="12" cy="7" r="1" fill="currentColor" stroke="none" />
                </svg>
            </button>
            <FieldNote id={id} open={open} text={text} />
        </span>
    );
}
