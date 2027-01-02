import {
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
    type ReactNode,
} from 'react';
import { dropIndex } from './geometry';

interface Props {
    label: string;
    /** The entries in order, each with the name screen readers hear. */
    items: readonly { id: string; name: string; fixed?: boolean }[];
    onMove: (id: string, to: number) => void;
    /** Draws one entry. `handle` is the grip that drags it. */
    children: (id: string, handle: ReactNode) => ReactNode;
}

interface Drag {
    id: string;
    from: number;
    to: number;
    offset: number;
    height: number;
}

const EDGE = 60;
const SPEED = 9;

/** The usual two columns of dots: something to grab. */
const Grip = () => (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden focusable="false">
        {[3, 8, 13].flatMap((y) =>
            [2, 8].map((x) => (
                <circle key={x + ' ' + y} cx={x} cy={y} r="1.5" fill="currentColor" />
            )),
        )}
    </svg>
);

/**
 * A list that is put in order by dragging the grip of an entry, with a mouse or a finger, or by
 * pressing the arrow keys on it. Entries make room while one is dragged.
 */
export function SortableList({ label, items, onMove, children }: Props) {
    const list = useRef<HTMLOListElement>(null);
    const grips = useRef(new Map<string, HTMLButtonElement>());
    const drag = useRef<{ pointer: number; startY: number; boxes: DOMRect[]; frame: number }>(null);
    const [moving, setMoving] = useState<Drag | null>(null);
    const [said, setSaid] = useState('');
    const refocus = useRef<string | null>(null);
    const first = items.findIndex(({ fixed }) => !fixed);

    useLayoutEffect(() => {
        if (!refocus.current) return;
        // Moving an element in the page takes the keyboard off it.
        grips.current.get(refocus.current)?.focus();
        refocus.current = null;
    });
    useEffect(() => () => cancelAnimationFrame(drag.current?.frame ?? 0), []);

    const start = (event: ReactPointerEvent<HTMLButtonElement>, id: string, from: number) => {
        if (event.button !== 0 || !list.current) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        const boxes = [...list.current.children].map((child) => child.getBoundingClientRect());
        const scrolled = window.scrollY;
        const current = {
            pointer: event.clientY,
            startY: event.clientY + scrolled,
            boxes,
            frame: 0,
        };
        drag.current = current;
        setMoving({ id, from, to: from, offset: 0, height: boxes[from]!.height });
        // Runs while the grip is held, so the page also scrolls under a still pointer.
        const tick = () => {
            if (current.pointer < EDGE) window.scrollBy(0, -SPEED);
            else if (current.pointer > window.innerHeight - EDGE) window.scrollBy(0, SPEED);
            const offset = current.pointer + window.scrollY - current.startY;
            const to = Math.max(first, dropIndex(boxes, from, offset));
            setMoving((value) =>
                value && (value.offset !== offset || value.to !== to)
                    ? { ...value, offset, to }
                    : value,
            );
            current.frame = requestAnimationFrame(tick);
        };
        current.frame = requestAnimationFrame(tick);
    };

    const stop = (commit: boolean) => {
        cancelAnimationFrame(drag.current?.frame ?? 0);
        drag.current = null;
        if (commit && moving && moving.to !== moving.from) move(moving.id, moving.to);
        setMoving(null);
    };

    const move = (id: string, to: number) => {
        refocus.current = id;
        setSaid(`${items.find((item) => item.id === id)?.name}: ${to + 1} of ${items.length}`);
        onMove(id, to);
    };

    const shift = (index: number) => {
        if (!moving) return undefined;
        if (index === moving.from) return `translateY(${moving.offset}px)`;
        if (index > moving.from && index <= moving.to) return `translateY(${-moving.height}px)`;
        if (index < moving.from && index >= moving.to) return `translateY(${moving.height}px)`;
        return undefined;
    };

    return (
        <>
            <ol className="sortable" aria-label={label} ref={list} data-sorting={moving !== null}>
                {items.map(({ id, name, fixed }, index) => (
                    <li
                        key={id}
                        data-dragged={moving?.id === id}
                        style={{ transform: shift(index) }}
                    >
                        {children(
                            id,
                            fixed ? (
                                <span className="grip" />
                            ) : (
                                <button
                                    type="button"
                                    className="grip"
                                    title="Drag to reorder"
                                    aria-label={`Move ${name}: drag, or press the up and down arrow keys`}
                                    ref={(node) => {
                                        if (node) grips.current.set(id, node);
                                        else grips.current.delete(id);
                                    }}
                                    onPointerDown={(event) => start(event, id, index)}
                                    onPointerMove={(event) => {
                                        if (drag.current) drag.current.pointer = event.clientY;
                                    }}
                                    onPointerUp={() => stop(true)}
                                    onPointerCancel={() => stop(false)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Escape' && moving) return stop(false);
                                        const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
                                        if (!step) return;
                                        event.preventDefault();
                                        const to = index + step;
                                        if (to >= first && to < items.length) move(id, to);
                                    }}
                                >
                                    <Grip />
                                </button>
                            ),
                        )}
                    </li>
                ))}
            </ol>
            <span className="sr-only" aria-live="polite">
                {said}
            </span>
        </>
    );
}
