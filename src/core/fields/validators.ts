import { analyzeCurve, roundValue } from '../curves';
import {
    isRecord,
    identityValue,
    type EntitySpec,
    type FieldSpec,
    type NumericConstraints,
    type ValidationIssue,
} from './types';

export function validateNumber(
    value: unknown,
    constraints: NumericConstraints = {},
    integer = false,
): string[] {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return ['Enter a number'];
    }
    const errors: string[] = [];
    if (integer && !Number.isSafeInteger(value)) {
        errors.push('Enter a whole number');
    }
    if (constraints.min !== undefined && value < constraints.min) {
        errors.push('Must be >= ' + constraints.min);
    }
    if (constraints.max !== undefined && value > constraints.max) {
        errors.push('Must be <= ' + constraints.max);
    }
    if (constraints.exclusiveMin !== undefined && value <= constraints.exclusiveMin) {
        errors.push('Must be > ' + constraints.exclusiveMin);
    }
    if (constraints.exclusiveMax !== undefined && value >= constraints.exclusiveMax) {
        errors.push('Must be < ' + constraints.exclusiveMax);
    }
    return errors;
}

export function lengthMatches(value: unknown[], sibling: unknown, key: string): string[] {
    return Array.isArray(sibling) && value.length === sibling.length
        ? []
        : ['Array length must match ' + key + ' array length'];
}

/** Projects numeric fields to the same precision used in the consumer export. */
export const projectFieldNumber = (spec: FieldSpec, value: number): number =>
    spec.round === undefined || !Number.isFinite(value) ? value : roundValue(value, spec.round);

export function validateField(
    spec: FieldSpec,
    value: unknown,
    siblings: Record<string, unknown> = {},
    path = spec.key,
): ValidationIssue[] {
    const issue = (message: string, at = path): ValidationIssue => ({
        path: at,
        message,
        severity: 'error',
    });

    if (spec.onlyWhen && siblings[spec.onlyWhen.key] !== spec.onlyWhen.value) {
        return value === undefined ? [] : [issue('Only valid for ' + spec.onlyWhen.value)];
    }
    if (value === undefined) {
        return spec.required || (spec.onlyWhen && !spec.onlyWhen.optional)
            ? [issue('Required')]
            : [];
    }
    if (spec.kind === 'enum') {
        return typeof value === 'string' && spec.values?.some((entry) => entry.value === value)
            ? []
            : [
                  issue(
                      'Expected one of: ' +
                          (spec.values ?? []).map((entry) => entry.value).join(', '),
                  ),
              ];
    }
    if (spec.kind === 'object') {
        return spec.entity
            ? validateEntity(spec.entity, value, path)
            : [issue('Object field has no entity spec')];
    }
    if (spec.kind === 'string' || spec.kind === 'localeRef') {
        if (typeof value !== 'string') {
            return [issue('Enter text')];
        }
        return spec.required && value.trim().length === 0 ? [issue('Required')] : [];
    }
    if (spec.kind === 'curve') {
        if (!spec.domain) {
            return [issue('Curve field has no domain')];
        }
        const { issues, samples } = analyzeCurve(value, spec.domain);
        if (!samples) {
            return issues.map((e) => issue(e.message));
        }
        const errors = samples.flatMap((n, i) =>
            validateNumber(n, spec.items ?? {}, spec.items?.integer).map((m) =>
                issue(m, path + '[' + i + ']'),
            ),
        );
        if (spec.firstValue !== undefined && samples[0] !== spec.firstValue) {
            errors.push(issue('Must start at ' + spec.firstValue, path + '[0]'));
        }
        if (spec.minimumCurve) {
            const minimum = analyzeCurve(siblings[spec.minimumCurve], spec.domain).samples;
            const index = minimum?.findIndex((n, i) => n > samples[i]!);
            if (index !== undefined && index >= 0) {
                errors.push(issue('Must be >= ' + spec.minimumCurve, path + '[' + index + ']'));
            }
        }
        return errors;
    }
    if (spec.kind === 'numberArray' || spec.kind === 'intArray' || spec.kind === 'objectArray') {
        if (!Array.isArray(value)) {
            return [
                issue(
                    spec.kind === 'objectArray'
                        ? 'Expected entity array'
                        : 'Expected an array of numbers',
                ),
            ];
        }
        const errors: ValidationIssue[] = [];
        if (value.length < (spec.minItems ?? 0)) {
            errors.push(issue('Must contain at least ' + spec.minItems + ' items'));
        }
        if (spec.maxItems !== undefined && value.length > spec.maxItems) {
            errors.push(issue('Must contain at most ' + spec.maxItems + ' items'));
        }
        if (spec.lengthOf) {
            errors.push(
                ...lengthMatches(value, siblings[spec.lengthOf], spec.lengthOf).map((m) =>
                    issue(m),
                ),
            );
        }
        if (spec.kind === 'objectArray') {
            return [
                ...errors,
                ...(spec.entity
                    ? validateCollection(spec.entity, value, path)
                    : [issue('Object array field has no entity spec')]),
            ];
        }
        const seen = new Set<unknown>();
        value.forEach((n, i) => {
            if (spec.uniqueItems && seen.has(n)) {
                errors.push(issue('Duplicate value: ' + String(n), path + '[' + i + ']'));
            }
            seen.add(n);
            errors.push(
                ...validateNumber(
                    n,
                    spec.items ?? {},
                    spec.kind === 'intArray' || spec.items?.integer,
                ).map((m) => issue(m, path + '[' + i + ']')),
            );
        });
        return errors;
    }
    const constraints = spec.kind === 'hash' ? { min: 0, max: 4294967295, ...spec } : spec;
    const integer = spec.kind !== 'number';
    const errors = validateNumber(value, constraints, integer).map((m) => issue(m));
    const projected = typeof value === 'number' ? projectFieldNumber(spec, value) : value;
    if (!errors.length && projected !== value) {
        errors.push(
            ...validateNumber(projected, constraints, integer).map((m) =>
                issue(m + ' after rounding to ' + spec.round + ' places'),
            ),
        );
    }
    if (spec.kind === 'hash' && spec.warnIfZero && value === 0) {
        errors.push({ path, message: 'Unverified manifest hash (0)', severity: 'warning' });
    }
    return errors;
}

/** Readable `A, B or C` list of the `anyOf` groups, using field labels without unit suffixes. */
function anyOfPhrase(spec: EntitySpec): string {
    const name = (key: string) =>
        (spec.fields.find((f) => f.key === key)?.label ?? key).replace(/\s*\([^)]*\)$/, '');
    const groups = (spec.anyOf ?? []).map((g) => g.map(name).join(' and '));
    return groups.length > 1
        ? groups.slice(0, -1).join(', ') + ' or ' + groups[groups.length - 1]
        : (groups[0] ?? '');
}

export function validateEntity(
    spec: EntitySpec,
    value: unknown,
    path = spec.name,
): ValidationIssue[] {
    if (!isRecord(value)) {
        return [{ path, message: 'Expected object', severity: 'error' }];
    }
    const errors = spec.fields.flatMap((f) => {
        const issues = validateField(f, value[f.key], value, path + '.' + f.key);
        if (f.requires && value[f.key] !== undefined && value[f.requires] === undefined) {
            issues.push({
                path: path + '.' + f.requires,
                message: 'Required when ' + f.key + ' is set',
                severity: 'error',
            });
        }
        return issues;
    });
    for (const key of Object.keys(value)) {
        if (!spec.fields.some((f) => f.key === key)) {
            errors.push({ path: path + '.' + key, message: 'Unknown field', severity: 'error' });
        }
    }
    if (spec.anyOf && !spec.anyOf.some((group) => group.every((key) => value[key] !== undefined))) {
        errors.push({
            path,
            message: 'Set ' + anyOfPhrase(spec),
            severity: 'error',
        });
    }
    return errors;
}

export function validateCollection(
    spec: EntitySpec,
    values: unknown,
    path = spec.name,
): ValidationIssue[] {
    if (!Array.isArray(values)) {
        return [{ path, message: 'Expected entity array', severity: 'error' }];
    }
    const seen = new Set<string>();
    return values.flatMap((v, i) => {
        const row = path + '[' + i + ']';
        const errors = validateEntity(spec, v, row);
        if (!isRecord(v)) return errors;
        const key = spec.uniqueKey ?? 'Hash';
        function register(value: unknown, path: string, label: string) {
            if (value === undefined) return;
            const id = identityValue(value);
            if (seen.has(id)) {
                errors.push({ path, message: 'Duplicate ' + label + ': ' + id, severity: 'error' });
            }
            seen.add(id);
        }
        register(v[key], row + '.' + key, key);
        const aliases = spec.aliasesKey && v[spec.aliasesKey];
        if (Array.isArray(aliases))
            aliases.forEach((value, index) =>
                register(value, row + '.' + spec.aliasesKey + '[' + index + ']', 'hash or alias'),
            );
        return errors;
    });
}
