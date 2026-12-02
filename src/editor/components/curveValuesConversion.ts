import {
    expandCurve,
    isRecord,
    roundValue,
    type Curve,
    type CurveSegment,
    type Domain,
} from '../../core';

type SegmentedCurve = Extract<Curve, { Segments: CurveSegment[] }>;

type ValuesToSegmentsResult = { curve: SegmentedCurve } | { reason: string };

export function valuesToSegments(
    values: readonly number[],
    domain: Domain,
): ValuesToSegmentsResult {
    if (
        values.length !== domain[1] - domain[0] + 1 ||
        values.some((value) => !Number.isFinite(value))
    ) {
        return { reason: 'Values must contain one finite number for every stat in the domain.' };
    }

    const digits = Array.from({ length: 13 }, (_, index) => index).find((rounding) =>
        values.every((value) => roundValue(value, rounding) === value),
    );
    if (digits === undefined) {
        return {
            reason: 'No supported rounding value (0–12 digits) preserves every value exactly.',
        };
    }

    const curve: SegmentedCurve = {
        Domain: domain,
        Round: digits,
        Segments:
            domain[0] === domain[1]
                ? [{ Type: 'Constant', From: domain[0], To: domain[1], Value: values[0]! }]
                : [
                      {
                          Type: 'Linear',
                          Points: values.map((value, index): [number, number] => [
                              domain[0] + index,
                              value,
                          ]),
                      },
                  ],
    };

    try {
        const expanded = expandCurve(curve, domain);
        if (
            expanded.length !== values.length ||
            expanded.some((value, index) => value !== values[index])
        ) {
            return { reason: 'The Segments curve did not expand to the original values exactly.' };
        }
    } catch {
        return { reason: 'The Segments curve could not be validated.' };
    }

    return { curve };
}

export type CurveMode = 'values' | 'segments';

function modeOf(curve: unknown): CurveMode | undefined {
    if (typeof curve !== 'object' || curve === null) return undefined;
    if (Array.isArray((curve as { Values?: unknown }).Values)) return 'values';
    if (Array.isArray((curve as { Segments?: unknown }).Segments)) return 'segments';
    return undefined;
}

function expandsTo(curve: unknown, values: readonly number[], domain: Domain): boolean {
    try {
        const expanded = expandCurve(curve as Curve, domain);
        return (
            expanded.length === values.length &&
            expanded.every((value, index) => value === values[index])
        );
    } catch {
        return false;
    }
}

/**
 * Converts a curve between stored formats. Switching is a format change, so a round trip must
 * not leave a pending change: `previous` (the form before the last switch) or the saved curve is
 * reused when it has the requested format and expands to exactly the same values.
 */
export function convertCurve(
    value: unknown,
    next: CurveMode,
    domain: Domain,
    candidates: readonly unknown[] = [],
): { curve: Curve } | { reason: string } {
    const values = expandCurve(value as Curve, domain);
    const reusable = candidates.find(
        (candidate) => modeOf(candidate) === next && expandsTo(candidate, values, domain),
    );
    if (reusable !== undefined) return { curve: reusable as Curve };
    if (next === 'values') return { curve: { Values: values } };
    return valuesToSegments(values, domain);
}

export function isEditableSegment(value: unknown): value is CurveSegment {
    return (
        isRecord(value) &&
        (value.Type === 'Constant' ||
            value.Type === 'Expression' ||
            (value.Type === 'Linear' &&
                Array.isArray(value.Points) &&
                value.Points.every((point) => Array.isArray(point) && point.length === 2)))
    );
}

export function segmentBounds(segment: CurveSegment): Domain | undefined {
    const from = segment.Type === 'Linear' ? segment.Points[0]?.[0] : segment.From;
    const to = segment.Type === 'Linear' ? segment.Points.at(-1)?.[0] : segment.To;
    return from !== undefined &&
        to !== undefined &&
        Number.isSafeInteger(from) &&
        Number.isSafeInteger(to) &&
        from <= to
        ? [from, to]
        : undefined;
}

export function uncoveredSegmentRange(
    segments: readonly unknown[],
    domain: Domain,
): Domain | undefined {
    const spans = segments
        .filter(isEditableSegment)
        .flatMap((segment) => {
            const bounds = segmentBounds(segment);
            return bounds ? [bounds] : [];
        })
        .sort(([a], [b]) => a - b);
    let next = domain[0];
    for (const [from, to] of spans) {
        if (from > next) return [next, Math.min(domain[1], from - 1)];
        next = Math.max(next, to + 1);
        if (next > domain[1]) return undefined;
    }
    return [next, domain[1]];
}

function interpolate(a: [number, number], b: [number, number], x: number): number {
    const progress = (x - a[0]) / (b[0] - a[0]);
    return (1 - progress) * a[1] + progress * b[1];
}

export function insertLinearPoint(
    points: readonly [number, number][],
): [number, number][] | undefined {
    let best = 0;
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!,
            b = points[i]!;
        if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) return undefined;
        if (b[0] - a[0] > (best ? points[best]![0] - points[best - 1]![0] : 1)) best = i;
    }
    if (!best) return undefined;
    const a = points[best - 1]!,
        b = points[best]!;
    const x = a[0] + Math.floor((b[0] - a[0]) / 2);
    return [...points.slice(0, best), [x, interpolate(a, b, x)], ...points.slice(best)];
}

export function splitCurveSegment(segment: CurveSegment): [CurveSegment, CurveSegment] | undefined {
    const bounds = segmentBounds(segment);
    if (!bounds || bounds[0] >= bounds[1]) return undefined;
    const [from, to] = bounds;
    const midpoint = from + Math.floor((to - from) / 2);
    if (segment.Type !== 'Linear')
        return [
            { ...segment, To: midpoint },
            { ...segment, From: midpoint + 1 },
        ];
    const points = segment.Points;
    if (
        points.some(
            (point, index) =>
                !point.every(Number.isFinite) || (index > 0 && point[0] <= points[index - 1]![0]),
        )
    )
        return undefined;
    function at(x: number): [number, number] {
        const index = points.findIndex((point) => point[0] >= x);
        const point = points[index]!;
        return point[0] === x ? point : [x, interpolate(points[index - 1]!, point, x)];
    }
    function portion(first: number, last: number): CurveSegment {
        if (first === last) return { Type: 'Constant', From: first, To: last, Value: at(first)[1] };
        return {
            Type: 'Linear',
            Points: [at(first), ...points.filter(([x]) => x > first && x < last), at(last)],
        };
    }
    return [portion(from, midpoint), portion(midpoint + 1, to)];
}

export function convertSegmentType(
    segment: CurveSegment,
    type: CurveSegment['Type'],
    precision: number,
    curveDomain?: Domain,
) {
    const domain = segmentBounds(segment);
    if (
        !domain ||
        (type === 'Linear' && domain[0] === domain[1]) ||
        (curveDomain && (domain[0] < curveDomain[0] || domain[1] > curveDomain[1]))
    )
        return undefined;
    const [from, to] = domain;
    const sample = (value: CurveSegment) =>
        expandCurve({ Domain: domain, Segments: [value] }, domain, precision);
    let samples: number[] = [];
    try {
        samples = sample(segment);
    } catch {
        /* Invalid segment. Conversion needs confirmation. */
    }
    const first = samples[0] ?? 1;
    let next: CurveSegment;
    if (type === 'Constant') {
        next = { Type: 'Constant', From: from, To: to, Value: first };
    } else if (type === 'Linear') {
        next = {
            Type: 'Linear',
            Points:
                segment.Type === 'Constant'
                    ? [
                          [from, segment.Value],
                          [to, segment.Value],
                      ]
                    : Array.from({ length: to - from + 1 }, (_, index) => [
                          from + index,
                          samples[index] ?? first,
                      ]),
        };
    } else {
        const expression =
            segment.Type === 'Linear' && samples.length
                ? String(segment.Points[0]![1]) +
                  segment.Points.slice(1)
                      .map(([x, y], i) => {
                          const [previousX, previousY] = segment.Points[i]!;
                          return (
                              ' + (' +
                              (y - previousY) +
                              ') * clamp((x - (' +
                              previousX +
                              ')) / ' +
                              (x - previousX) +
                              ', 0, 1)'
                          );
                      })
                      .join('')
                : String(
                      segment.Type === 'Constant' && Number.isFinite(segment.Value)
                          ? segment.Value
                          : first,
                  );
        next = {
            Type: 'Expression',
            From: from,
            To: to,
            Expression: expression.length <= 4096 ? expression : String(first),
        };
    }
    let lossless = false;
    try {
        const expanded = sample(next);
        lossless =
            expanded.length === samples.length &&
            expanded.every((value, i) => value === samples[i]);
    } catch {
        if (next.Type !== 'Expression') return undefined;
        next = { ...next, Expression: String(first) };
    }
    return { segment: next, lossless };
}

export const alternateCurveFormats = new WeakMap<object, unknown>();
