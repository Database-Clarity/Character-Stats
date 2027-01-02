import { useLayoutEffect, useRef } from 'react';

/**
 * The top layer keeps the popup outside clipped panes. Render it directly after its trigger, or
 * pass `anchorBox` to open it at a place inside the trigger, such as the text caret.
 */
export function useAnchoredPopup<T extends HTMLElement>(
    open: boolean,
    activeId?: string,
    anchorBox?: () => DOMRect | undefined,
) {
    const anchor = useRef(anchorBox);
    anchor.current = anchorBox;
    const ref = useRef<T>(null);
    useLayoutEffect(() => {
        const popup = ref.current;
        const trigger = popup?.previousElementSibling;
        if (!open || !popup || !trigger) return;
        popup.showPopover?.();
        const position = () => {
            const box = anchor.current?.() ?? trigger.getBoundingClientRect();
            const margin = 10;
            const viewport = window.visualViewport;
            const top = viewport?.offsetTop ?? 0;
            const bottom = top + (viewport?.height ?? window.innerHeight);
            const below = bottom - box.bottom;
            const above = box.top - top;
            popup.style.maxHeight = Math.max(60, Math.max(above, below) - 2 * margin) + 'px';
            popup.style.left =
                Math.max(
                    margin,
                    Math.min(
                        box.left,
                        document.documentElement.clientWidth - popup.offsetWidth - margin,
                    ),
                ) + 'px';
            const y =
                below >= popup.offsetHeight + 2 * margin || below >= above
                    ? box.bottom + 6
                    : box.top - popup.offsetHeight - 6;
            popup.style.top =
                Math.max(top + margin, Math.min(y, bottom - popup.offsetHeight - margin)) + 'px';
        };
        position();
        window.addEventListener('scroll', position, true);
        window.addEventListener('resize', position);
        window.visualViewport?.addEventListener('resize', position);
        return () => {
            window.removeEventListener('scroll', position, true);
            window.removeEventListener('resize', position);
            window.visualViewport?.removeEventListener('resize', position);
            popup.hidePopover?.();
        };
    }, [open]);
    useLayoutEffect(() => {
        if (!open || !activeId) return;
        const active = document.getElementById(activeId);
        if (active && ref.current?.contains(active)) active.scrollIntoView({ block: 'nearest' });
    }, [open, activeId]);
    return ref;
}
