import { useLayoutEffect, type RefObject } from 'react';

/**
 * Publishes the rendered height of a pane's sticky header as `--sticky-header` on the pane, so
 * sticky content under it (rule table headers) pins directly below it. On phones the editor
 * header grows to two rows and wraps long item names, so its height is not a constant.
 */
export function useStickyHeaderOffset(header: RefObject<HTMLElement | null>) {
    useLayoutEffect(() => {
        const element = header.current;
        const pane = element?.parentElement;
        if (!element || !pane || typeof ResizeObserver === 'undefined') return;
        const update = () =>
            pane.style.setProperty(
                '--sticky-header',
                `${element.getBoundingClientRect().height}px`,
            );
        update();
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => {
            observer.disconnect();
            pane.style.removeProperty('--sticky-header');
        };
    }, [header]);
}
