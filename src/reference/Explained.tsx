import type { ReactNode, RefObject } from 'react';
import { Breakdown } from './Breakdown';
import type { Step } from './lines';
import { useNote } from './Note';
import type { Explanation } from './terms';

/** A name that explains itself: what it means, how it is worked out, where it is in the data. */
export function Explained({
    explanation,
    steps,
    columns = ['PvE', 'PvP'],
    phrases,
    children,
}: {
    explanation: Explanation;
    /** Shows how the value is worked out inside the note. */
    steps?: readonly Step[] | undefined;
    columns?: readonly string[] | undefined;
    phrases?: Readonly<Record<string, string>> | undefined;
    children: ReactNode;
}) {
    const { open, setOpen, trigger, id, hover, render } = useNote();
    return (
        <>
            <button
                type="button"
                className="term"
                ref={trigger as RefObject<HTMLButtonElement>}
                aria-expanded={open}
                aria-describedby={open ? id : undefined}
                {...hover}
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
            {render(() => (
                <>
                    <b>{explanation.title}</b>
                    {explanation.text.split('\n\n').map((text, index) => (
                        <p key={index}>{text}</p>
                    ))}
                    {steps && (
                        <div className="note-steps" role="table" aria-label="How it is worked out">
                            <div className="ln head" role="row">
                                <span role="columnheader">Worked out</span>
                                {columns.map((column) => (
                                    <span className="cell" role="columnheader" key={column}>
                                        {column}
                                    </span>
                                ))}
                            </div>
                            <Breakdown steps={steps} phrases={phrases} />
                        </div>
                    )}
                    {explanation.data && (
                        <div className="note-path">
                            {explanation.data.map((path) => (
                                <code key={path}>{path}</code>
                            ))}
                        </div>
                    )}
                </>
            ))}
        </>
    );
}
