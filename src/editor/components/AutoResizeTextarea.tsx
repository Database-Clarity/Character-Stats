import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';

export interface AutoResizeTarget {
    style: { height: string };
    scrollHeight: number;
    offsetHeight: number;
    clientHeight: number;
}

export function resizeTextarea(textarea: AutoResizeTarget): void {
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight + textarea.offsetHeight - textarea.clientHeight}px`;
}

export function AutoResizeTextarea({
    value,
    style,
    ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
    const ref = useRef<HTMLTextAreaElement>(null);
    useLayoutEffect(() => {
        if (ref.current) resizeTextarea(ref.current);
    }, [value]);
    useLayoutEffect(() => {
        const textarea = ref.current;
        if (!textarea) return;
        let width: number | undefined;
        let frame = 0;
        const observer = new ResizeObserver(([entry]) => {
            const nextWidth = entry?.contentRect.width;
            if (
                nextWidth === undefined ||
                (width !== undefined && Math.abs(nextWidth - width) < 0.5)
            )
                return;
            width = nextWidth;
            cancelAnimationFrame(frame);
            // This changes the observed element's height, so write after observer delivery.
            frame = requestAnimationFrame(() => resizeTextarea(textarea));
        });
        observer.observe(textarea);
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    }, []);
    return (
        <textarea
            {...props}
            ref={ref}
            value={value}
            style={{ ...style, overflowY: 'hidden', resize: 'none' }}
        />
    );
}
