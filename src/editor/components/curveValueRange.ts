function finiteExtents(values: readonly number[]) {
    let min = Infinity,
        max = -Infinity;
    for (const value of values) {
        if (!Number.isFinite(value)) continue;
        min = Math.min(min, value);
        max = Math.max(max, value);
    }
    return { min, max };
}

const finiteBound = (value: number) =>
    Math.max(-Number.MAX_VALUE, Math.min(Number.MAX_VALUE, value));

export function curveValueRange(values: readonly number[]): { min: number; max: number } {
    const { min, max } = finiteExtents(values);
    if (min === Infinity) return { min: 0, max: 1 };

    const padding = min === max ? Math.max(Math.abs(min) * 0.1, 1) : max * 0.12 - min * 0.12;
    return { min: finiteBound(min - padding), max: finiteBound(max + padding) };
}

/** Rounds a tick step to 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(span: number, targetCount: number): number {
    const raw = span / Math.max(1, targetCount);
    if (!(raw > 0) || !Number.isFinite(raw)) return 1;
    const magnitude = 10 ** Math.floor(Math.log10(raw)),
        residual = raw / magnitude;
    const nice =
        residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
    return finiteBound(nice * magnitude || Number.MIN_VALUE);
}

const clean = (n: number) => Number(n.toPrecision(12));

/** Decimal places needed to print every multiple of `step` exactly. */
export function stepDecimals(step: number): number {
    const text = String(clean(step));
    if (text.includes('e')) return Math.min(20, Math.max(0, -Math.floor(Math.log10(step)) + 1));
    return text.split('.')[1]?.length ?? 0;
}

/**
 * Value axis for a curve plot: the data range widened outward to round tick multiples, so
 * every gridline is labeled with a round number. Flat curves keep the padded fallback span.
 */
export function niceValueAxis(
    values: readonly number[],
    targetCount = 4,
): { min: number; max: number; ticks: number[]; decimals: number } {
    const extents = finiteExtents(values);
    const { min, max } = extents.min < extents.max ? extents : curveValueRange(values);
    const requested = Number.isFinite(targetCount) ? Math.min(20, Math.max(2, targetCount)) : 4;
    const rawStep = max / requested - min / requested;
    const step = niceStep(rawStep || max - min, 1);
    // Relative offsets preserve the differences when absolute tick indices are too large.
    const relative = max - min < Math.max(Math.abs(min), Math.abs(max)) * 1e-8;
    const first = relative ? min : finiteBound(Math.floor(clean(min / step)) * step);
    const offsetCount = max / step - first / step;
    const spanCount = Number.isFinite(max - first) ? (max - first) / step : offsetCount;
    const count = Math.min(24, Math.max(1, Math.ceil(clean(spanCount))));
    const ticks = [
        ...new Set(
            Array.from({ length: count + 1 }, (_, index) => {
                if (relative) return finiteBound(first + index * step);
                const value = Number.isFinite(index * step)
                    ? first + index * step
                    : (first / step + index) * step;
                return finiteBound(clean(value));
            }),
        ),
    ].filter(Number.isFinite);
    const low = ticks[0];
    const high = ticks.at(-1);
    if (low === undefined || low > min) ticks.unshift(min);
    if (high === undefined || high < max) ticks.push(max);
    return { min: ticks[0]!, max: ticks.at(-1)!, ticks, decimals: stepDecimals(step) };
}

/** Round, integer-step ticks inside a fixed stat domain such as [0, 100] or [0, 13]. */
export function domainTicks(domain: readonly [number, number], targetCount = 4): number[] {
    const [start, end] = domain;
    const nice = niceStep(end - start, targetCount),
        step = nice === 2.5 ? 2 : Math.max(1, nice);
    const ticks: number[] = [];
    for (let i = Math.ceil(clean(start / step)); clean(i * step) <= end; i++) {
        ticks.push(clean(i * step));
    }
    return ticks;
}
