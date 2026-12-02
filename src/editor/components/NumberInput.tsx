import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import type { NumericConstraints } from '../../core';
import { normalizeWheelDeltaY } from './navigationShortcuts';

type NumberInputProps = Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'step' | 'value' | 'onChange'
> & {
    step: number;
    value: number | string;
    allowEmpty?: boolean;
    constraints?: NumericConstraints | undefined;
    onChangeValue(value: string): void;
};

function decimalParts(value: number | string): { coefficient: bigint; scale: number } {
    const [mantissa = '0', exponentText] = String(value).toLowerCase().split('e');
    const exponent = Number(exponentText ?? 0);
    const negative = mantissa.startsWith('-');
    const unsigned = negative || mantissa.startsWith('+') ? mantissa.slice(1) : mantissa;
    const [integer = '0', fraction = ''] = unsigned.split('.');
    let coefficient = BigInt(`${negative ? '-' : ''}${integer}${fraction}`);
    let scale = fraction.length - exponent;
    if (scale < 0) {
        coefficient *= 10n ** BigInt(-scale);
        scale = 0;
    }
    return { coefficient, scale };
}

export function stepNumericValue(value: number | string, step: number, direction: -1 | 1): string {
    const current = decimalParts(value === '' ? 0 : value);
    const increment = decimalParts(step);
    const scale = Math.max(current.scale, increment.scale);
    const coefficient =
        current.coefficient * 10n ** BigInt(scale - current.scale) +
        BigInt(direction) * increment.coefficient * 10n ** BigInt(scale - increment.scale);
    const negative = coefficient < 0n;
    const digits = (negative ? -coefficient : coefficient).toString().padStart(scale + 1, '0');
    if (!scale) return `${negative ? '-' : ''}${digits}`;
    const integer = digits.slice(0, -scale),
        fraction = digits.slice(-scale).replace(/0+$/, '');
    return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
}

export function boundedStepNumericValue(
    value: number | string,
    step: number,
    direction: -1 | 1,
    constraints: NumericConstraints = {},
): string {
    if (
        !Number.isFinite(Number(value)) ||
        !Number.isFinite(step) ||
        step <= 0 ||
        (typeof value === 'string' &&
            value !== '' &&
            !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))
    )
        return String(value);
    const nextValue = stepNumericValue(value, step, direction);
    const current = Number(value);
    const stepped = Number(nextValue);
    if (!Number.isFinite(stepped)) return String(value);
    if (direction > 0) {
        if (constraints.max !== undefined && current >= constraints.max) return String(value);
        const next = Math.min(stepped, constraints.max ?? Infinity);
        if (constraints.exclusiveMax !== undefined && next >= constraints.exclusiveMax)
            return String(value);
        return next === stepped ? nextValue : String(next);
    }
    if (constraints.min !== undefined && current <= constraints.min) return String(value);
    const next = Math.max(stepped, constraints.min ?? -Infinity);
    if (constraints.exclusiveMin !== undefined && next <= constraints.exclusiveMin)
        return String(value);
    return next === stepped ? nextValue : String(next);
}

export function NumberInput({
    step,
    value,
    onChangeValue,
    constraints,
    allowEmpty = false,
    ...props
}: NumberInputProps) {
    const label = props['aria-label'] ?? props.id ?? 'value';
    const input = useRef<HTMLInputElement>(null);
    const errorId = useId();
    const [draft, setDraft] = useState<{ raw: string; working: number | string }>();
    const invalidDraft = draft && Object.is(draft.working, value) ? draft : undefined;
    const inputValue = invalidDraft?.raw ?? String(value);
    const bounds = {
        ...constraints,
        ...(typeof props.min === 'number' ? { min: props.min } : {}),
        ...(typeof props.max === 'number' ? { max: props.max } : {}),
    };
    const nextValue = (direction: -1 | 1) =>
        boundedStepNumericValue(value, step, direction, bounds);
    const canStep = (direction: -1 | 1) =>
        !props.disabled && !props.readOnly && nextValue(direction) !== inputValue;
    function change(raw: string, badInput = false) {
        if (badInput || (raw === '' ? !allowEmpty : !Number.isFinite(Number(raw)))) {
            setDraft({ raw, working: value });
            return;
        }
        setDraft(undefined);
        onChangeValue(raw);
    }
    const wheel = useRef({ delta: 0, timestamp: 0 });
    useEffect(() => {
        const element = input.current;
        if (!element) return;
        const onWheel = (event: WheelEvent) => {
            if (
                !event.shiftKey ||
                event.altKey ||
                event.ctrlKey ||
                event.metaKey ||
                event.getModifierState('AltGraph') ||
                element.disabled ||
                element.readOnly ||
                inputValue === ''
            ) {
                wheel.current.delta = 0;
                return;
            }
            const delta = normalizeWheelDeltaY(event.deltaY, event.deltaMode, window.innerHeight);
            if (!delta) return;
            const direction = delta < 0 ? 1 : -1;
            const next = nextValue(direction);
            if (next === inputValue) {
                wheel.current.delta = 0;
                return;
            }
            if (
                Math.sign(wheel.current.delta) !== Math.sign(delta) ||
                event.timeStamp - wheel.current.timestamp > 250
            )
                wheel.current.delta = 0;
            wheel.current.timestamp = event.timeStamp;
            wheel.current.delta += delta;
            if (Math.abs(wheel.current.delta) < 40) return;
            wheel.current.delta = 0;
            event.preventDefault();
            change(next);
        };
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    });
    return (
        <div className="stepped-number-input">
            <input
                ref={input}
                {...props}
                type="number"
                inputMode={props.inputMode ?? 'decimal'}
                step="any"
                min={props.min ?? constraints?.min}
                max={props.max ?? constraints?.max}
                value={inputValue}
                required={props.required || !!invalidDraft}
                aria-invalid={invalidDraft ? true : props['aria-invalid']}
                aria-describedby={
                    invalidDraft
                        ? [props['aria-describedby'], errorId].filter(Boolean).join(' ')
                        : props['aria-describedby']
                }
                data-numeric-draft-invalid={invalidDraft ? true : undefined}
                onChange={(event) =>
                    change(event.currentTarget.value, event.currentTarget.validity.badInput)
                }
                onKeyDown={(event) => {
                    props.onKeyDown?.(event);
                    if (event.defaultPrevented) return;
                    if (event.key === 'Escape' && invalidDraft) {
                        event.preventDefault();
                        event.stopPropagation();
                        setDraft(undefined);
                    }
                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                    event.preventDefault();
                    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                    const direction = event.key === 'ArrowUp' ? 1 : -1;
                    if (canStep(direction)) change(nextValue(direction));
                }}
            />
            {invalidDraft && (
                <span className="sr-only" id={errorId}>
                    Enter a number or press Escape to restore the previous value.
                </span>
            )}
            <div className="stepped-number-controls" aria-label={`${label} step controls`}>
                <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Increase ${label} by ${step}`}
                    title={`Increase by ${step}`}
                    disabled={!canStep(1)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => change(nextValue(1))}
                >
                    <span aria-hidden="true">▲</span>
                </button>
                <button
                    type="button"
                    tabIndex={-1}
                    aria-label={`Decrease ${label} by ${step}`}
                    title={`Decrease by ${step}`}
                    disabled={!canStep(-1)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => change(nextValue(-1))}
                >
                    <span aria-hidden="true">▼</span>
                </button>
            </div>
        </div>
    );
}
