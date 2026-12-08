import { expandCurve, isRecord, type Curve, type Domain, type FieldSpec } from '../../core';
import { structuredDiff as storedDiff, type StructuredDiff } from '../components/structuredDiff';

export { formatChangeValue, type StructuredChange } from '../components/structuredDiff';

export function structuredDiff(
    before: unknown,
    after: unknown,
    precision?: number,
    spec?: FieldSpec,
): StructuredDiff | undefined {
    const diff = storedDiff(before, after, spec);
    if (!diff?.formatChange || !isRecord(before) || !isRecord(after)) return diff;
    const rawDomain = Array.isArray(before.Segments) ? before.Domain : after.Domain;
    if (
        !Array.isArray(rawDomain) ||
        rawDomain.length !== 2 ||
        !rawDomain.every(Number.isSafeInteger) ||
        rawDomain[1] < rawDomain[0] ||
        rawDomain[1] - rawDomain[0] > 10000
    )
        return diff;
    const domain: Domain = [rawDomain[0], rawDomain[1]];
    try {
        const original = expandCurve(before as Curve, domain, precision);
        const current = expandCurve(after as Curve, domain, precision);
        const changes = original.flatMap((sample, index) =>
            sample === current[index]
                ? []
                : [
                      {
                          label: 'Stat ' + (domain[0] + index),
                          before: sample,
                          after: current[index],
                      },
                  ],
        );
        return {
            ...diff,
            formatChange: changes.length
                ? diff.formatChange
                : diff.formatChange + ' · Samples unchanged',
            changes: [...diff.changes, ...changes],
        };
    } catch {
        return diff;
    }
}
