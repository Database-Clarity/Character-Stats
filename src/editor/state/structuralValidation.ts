import { validateSources, type ValidationIssue } from '../../core';
import { isStatFile, MOVEMENT_FILE } from './paths';

const statCache = new WeakMap<object, readonly ValidationIssue[]>();
const movementCache = new WeakMap<object, readonly ValidationIssue[]>();

function cachedIssues(
    cache: WeakMap<object, readonly ValidationIssue[]>,
    value: unknown,
    validate: () => ValidationIssue[],
): readonly ValidationIssue[] {
    if (typeof value !== 'object' || value === null) return validate();
    let issues = cache.get(value);
    if (!issues) {
        issues = validate();
        cache.set(value, issues);
    }
    return issues;
}

/** Source validation for immutable stat values with paths relative to stats[0]. */
export function structuralStatIssues(value: unknown): readonly ValidationIssue[] {
    return cachedIssues(statCache, value, () =>
        validateSources({ stats: [value], movement: {} }).filter((issue) =>
            issue.path.startsWith('stats[0]'),
        ),
    );
}

/** Shared by serialization, the validation panel and previews. */
export function structuralFileIssues(path: string, value: unknown): readonly ValidationIssue[] {
    if (isStatFile(path)) return structuralStatIssues(value);
    if (path !== MOVEMENT_FILE) return [];
    return cachedIssues(movementCache, value, () =>
        validateSources({ stats: [], movement: value }).filter(
            (issue) => issue.path === 'movement' || issue.path.startsWith('movement.'),
        ),
    );
}
