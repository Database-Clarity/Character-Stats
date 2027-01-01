import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Breakdown } from './Breakdown';
import type { Step } from './lines';
import type { Explanation } from './terms';

const MARGIN = 8;

/**
 * A name that explains itself: hovering, focusing or tapping it opens a note with what it means
 * and where its number is in the data. The note is drawn over the page, so nothing moves.
 */
export function Explained({
    explanation,
    steps,
    phrases,
    children,
}: {
    explanation: Explanation;
    /** Shows how the value is worked out inside the note. */
    steps?: readonly Step[] | undefined;
    phrases?: Readonly<Record<string, string>> | undefined;
    children: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const note = useRef<HTMLDivElement>(null);
    const id = useId();

    useLayoutEffect(() => {
        const box = note.current;
        if (!open || !trigger.current || !box) return;
        const anchor = trigger.current.getBoundingClientRect();
        const { width, height } = box.getBoundingClientRect();
        const view = document.documentElement;
        const below = anchor.bottom + 6;
        const fits = below + height + MARGIN <= view.clientHeight;
        const above = anchor.top - 6 - height;
        box.style.top = (fits || above < MARGIN ? below : above) + 'px';
        box.style.left =
            Math.max(MARGIN, Math.min(anchor.left, view.clientWidth - width - MARGIN)) + 'px';
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const close = () => setOpen(false);
        const onPointer = (event: PointerEvent) => {
            if (!trigger.current?.contains(event.target as Node)) close();
        };
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape') close();
        };
        window.addEventListener('scroll', close, true);
        window.addEventListener('pointerdown', onPointer);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('scroll', close, true);
            window.removeEventListener('pointerdown', onPointer);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <>
            <button
                type="button"
                className="term"
                ref={trigger}
                aria-expanded={open}
                aria-describedby={open ? id : undefined}
                onPointerEnter={(event) => event.pointerType === 'mouse' && setOpen(true)}
                onPointerLeave={(event) => event.pointerType === 'mouse' && setOpen(false)}
                onFocus={(event) => event.currentTarget.matches(':focus-visible') && setOpen(true)}
                onBlur={() => setOpen(false)}
                // A mouse already opened it by hovering, so only touch and keys toggle.
                onClick={(event) => {
                    const pointer = (event.nativeEvent as PointerEvent).pointerType;
                    setOpen(pointer === 'mouse' ? true : !open);
                }}
            >
                {children}
            </button>
            {open &&
                createPortal(
                    <div className="note-pop" role="tooltip" id={id} ref={note}>
                        <b>{explanation.title}</b>
                        {explanation.text.split('\n\n').map((text, index) => (
                            <p key={index}>{text}</p>
                        ))}
                        {steps && (
                            <div
                                className="note-steps"
                                role="table"
                                aria-label="How it is worked out"
                            >
                                <div className="ln head" role="row">
                                    <span role="columnheader">Worked out</span>
                                    <span className="cell" role="columnheader">
                                        PvE
                                    </span>
                                    <span className="cell" role="columnheader">
                                        PvP
                                    </span>
                                </div>
                                <Breakdown steps={steps} phrases={phrases} />
                            </div>
                        )}
                        {explanation.data && (
                            <div className="note-path">
                                <span>In the data</span>
                                {explanation.data.map((path) => (
                                    <code key={path}>{path}</code>
                                ))}
                            </div>
                        )}
                        {explanation.localeId && (
                            <div className="note-path">
                                <span>In locale/en.json</span>
                                <code>{explanation.localeId}</code>
                            </div>
                        )}
                    </div>,
                    document.body,
                )}
        </>
    );
}
