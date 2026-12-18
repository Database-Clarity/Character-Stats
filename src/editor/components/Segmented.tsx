import { useId } from 'react';

export interface SegmentedOption<T extends string> {
    value: T;
    label: string;
    description?: string;
}

/** Width buckets (px) a segmented control can need; CSS has one container query per bucket. */
export const SEGMENTED_BUCKETS = [120, 160, 200, 240, 280, 340, 420, 520] as const;

/**
 * Estimated width bucket of a segmented control from its label text (about 6.6px per character
 * plus 22px of padding per segment at 12px). Computed from the labels, never measured in the DOM.
 */
export function segmentedFit(labels: readonly string[]): number {
    const estimate = labels.reduce((total, label) => total + label.length * 6.6 + 22, 2);
    return SEGMENTED_BUCKETS.find((bucket) => estimate <= bucket) ?? 520;
}

/**
 * A one-click choice among two to four short options, built from native radio inputs so arrow
 * keys and screen readers behave as a radio group. With `fallbackSelect`, a `<select>` is
 * rendered beside it and a CSS container query shows whichever fits (never measured in JS).
 */
export function Segmented<T extends string>({
    label,
    value,
    options,
    onChange,
    fallbackSelect = false,
    invalid = false,
    describedBy,
    id,
    className = '',
}: {
    label: string;
    value: T | undefined;
    options: readonly SegmentedOption<T>[];
    onChange(value: T): void;
    fallbackSelect?: boolean;
    invalid?: boolean;
    describedBy?: string | undefined;
    id?: string | undefined;
    className?: string;
}) {
    const name = useId();
    const fit = segmentedFit(options.map((option) => option.label));
    return (
        <div
            className={`segmented-choice${fallbackSelect ? ' has-fallback' : ''} ${className}`}
            data-fit={fit}
        >
            <div
                className="segmented"
                role="radiogroup"
                aria-label={label}
                aria-invalid={invalid || undefined}
                aria-describedby={describedBy}
            >
                {options.map((option) => (
                    <label
                        key={option.value}
                        className="segment"
                        data-checked={option.value === value || undefined}
                        // The empty choice is "no restriction", styled neutral when checked.
                        data-empty={option.value === '' ? '' : undefined}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={option.value === value}
                            {...(option === options[0] && id && !fallbackSelect ? { id } : {})}
                            onChange={() => onChange(option.value)}
                        />
                        <span>{option.label}</span>
                    </label>
                ))}
            </div>
            {fallbackSelect && (
                <select
                    className="segmented-fallback"
                    aria-label={label}
                    id={id}
                    value={value ?? ''}
                    aria-invalid={invalid || undefined}
                    aria-describedby={describedBy}
                    onChange={(event) => onChange(event.target.value as T)}
                >
                    {value !== undefined && !options.some((option) => option.value === value) && (
                        <option value={value}>{value}</option>
                    )}
                    {options.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            )}
        </div>
    );
}
