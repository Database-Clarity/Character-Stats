import { useEffect } from 'react';

/**
 * Publishes the visual viewport as `--vv-h` and `--vv-top` on the root element. Android resizes
 * the layout for the on-screen keyboard (`interactive-widget=resizes-content`); iOS does not, so
 * the shell and sheets size themselves from these variables and stay above the keyboard.
 */
export function useVisualViewport(): void {
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const root = document.documentElement;
        let frame = 0;
        const update = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                root.style.setProperty('--vv-h', `${Math.round(viewport.height)}px`);
                root.style.setProperty('--vv-top', `${Math.round(viewport.offsetTop)}px`);
            });
        };
        update();
        viewport.addEventListener('resize', update);
        viewport.addEventListener('scroll', update);
        return () => {
            cancelAnimationFrame(frame);
            viewport.removeEventListener('resize', update);
            viewport.removeEventListener('scroll', update);
            root.style.removeProperty('--vv-h');
            root.style.removeProperty('--vv-top');
        };
    }, []);
}
