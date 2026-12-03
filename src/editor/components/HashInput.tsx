import type { InputHTMLAttributes } from 'react';

/** A uint32 hash has at most 10 digits; longer input would round-trip through `Number` as `1e+21`. */
export const HASH_MAX_DIGITS = 10;

/** An empty input is a draft. Every nonempty input must be a complete uint32 decimal token. */
export function parseHashToken(raw: string): string | undefined {
    if (raw === '') return raw;
    return raw.length <= HASH_MAX_DIGITS && !/[^0-9]/.test(raw) && Number(raw) <= 0xffffffff
        ? raw
        : undefined;
}

type HashInputProps = Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange' | 'inputMode'
> & {
    value: number | string;
    onChangeValue(value: string): void;
};

export function HashInput({ value, onChangeValue, ...props }: HashInputProps) {
    return (
        <input
            {...props}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            className={`mono ${props.className ?? ''}`.trim()}
            value={value}
            onPaste={(event) => {
                props.onPaste?.(event);
                if (event.defaultPrevented) return;
                const input = event.currentTarget;
                const start = input.selectionStart ?? input.value.length;
                const end = input.selectionEnd ?? start;
                const token =
                    input.value.slice(0, start) +
                    event.clipboardData.getData('text/plain') +
                    input.value.slice(end);
                if (parseHashToken(token) === undefined) event.preventDefault();
            }}
            onChange={(event) => {
                const token = parseHashToken(event.target.value);
                if (token !== undefined) onChangeValue(token);
            }}
        />
    );
}
