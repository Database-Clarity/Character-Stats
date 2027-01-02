import {
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const MARGIN = 8;

/**
 * A note that opens over the page when its trigger is hovered, focused or tapped, so nothing
 * moves. It goes below its trigger, or beside it, and always stays on the screen.
 */
export function useNote(place: 'below' | 'beside' = 'below', delay = 0) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLElement>(null);
    const note = useRef<HTMLDivElement>(null);
    const id = useId();
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);
    const hoverTo = (next: boolean) => {
        window.clearTimeout(timer.current);
        if (next && delay) timer.current = window.setTimeout(() => setOpen(true), delay);
        else setOpen(next);
    };

    useLayoutEffect(() => {
        const box = note.current;
        if (!open || !trigger.current || !box) return;
        const anchor = trigger.current.getBoundingClientRect();
        const { width, height } = box.getBoundingClientRect();
        const { clientWidth } = document.body;
        const { clientHeight } = document.documentElement;
        const clamp = (value: number, size: number, limit: number) =>
            Math.max(MARGIN, Math.min(value, limit - size - MARGIN));
        const right = anchor.right + MARGIN;
        const left = anchor.left - width - MARGIN;
        const beside =
            place !== 'beside'
                ? undefined
                : right + width + MARGIN <= clientWidth
                  ? right
                  : left >= MARGIN
                    ? left
                    : undefined;
        const below = anchor.bottom + 6;
        const above = anchor.top - 6 - height;
        const y =
            beside !== undefined
                ? anchor.top - 8
                : below + height + MARGIN <= clientHeight || above < MARGIN
                  ? below
                  : above;
        box.style.top = clamp(y, height, clientHeight) + 'px';
        box.style.left = clamp(beside ?? anchor.left, width, clientWidth) + 'px';
    });

    useEffect(() => {
        if (!open) return;
        const close = () => setOpen(false);
        const onPointer = (event: PointerEvent) => {
            if (!trigger.current?.contains(event.target as Node)) close();
        };
        const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
        window.addEventListener('scroll', close, true);
        window.addEventListener('pointerdown', onPointer);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('scroll', close, true);
            window.removeEventListener('pointerdown', onPointer);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return {
        open,
        setOpen,
        trigger,
        id,
        hover: {
            onPointerEnter: (event: ReactPointerEvent) =>
                event.pointerType === 'mouse' && hoverTo(true),
            onPointerLeave: (event: ReactPointerEvent) =>
                event.pointerType === 'mouse' && hoverTo(false),
        },
        render: (content: () => ReactNode, className = '') =>
            open &&
            createPortal(
                <div className={'note-pop ' + className} role="tooltip" id={id} ref={note}>
                    {content()}
                </div>,
                document.body,
            ),
    };
}
