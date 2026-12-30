import { subclassHashes, type EntitySpec, type FieldSpec } from '../../core';
import { rowLayout } from './rowLayout';

export interface SelectorOption {
    hash: number;
    name: string;
    /** Muted text after the name, such as the class of a subclass. */
    note?: string;
}

/** Playable subclasses from core, in class then element order. */
export const subclassOptions: readonly SelectorOption[] = Object.entries(subclassHashes).flatMap(
    ([className, elements]) =>
        Object.entries(elements).map(([element, hash]) => ({
            hash,
            name: `${element}`,
            note: className,
        })),
);

const named = (items: readonly Record<string, unknown>[]): SelectorOption[] =>
    items.flatMap((item) =>
        typeof item.Hash === 'number' && Number.isFinite(item.Hash)
            ? [
                  {
                      hash: item.Hash,
                      name: typeof item.Name === 'string' ? item.Name : `${item.Hash}`,
                  },
              ]
            : [],
    );

/**
 * The closed set of values a selector may hold, from its `itemRef`: abilities or other
 * overrides registered in this stat, registered Supers, or the fixed playable subclasses.
 * `undefined` means the selector is open-ended and searches the Manifest instead.
 */
export function selectorOptions(
    field: Pick<FieldSpec, 'itemRef'>,
    abilities: readonly Record<string, unknown>[],
    supers: readonly Record<string, unknown>[],
    overrides: readonly Record<string, unknown>[] = [],
): readonly SelectorOption[] | undefined {
    switch (field.itemRef) {
        case 'ability':
            return named(abilities);
        case 'super':
            return named(supers);
        case 'override':
            return named(overrides);
        case 'subclass':
            return subclassOptions;
        default:
            return undefined;
    }
}

/** Options matching typed text by name, note or hash (case-insensitive). */
export function filterSelectorOptions(
    options: readonly SelectorOption[],
    query: string,
    nameOf: (option: SelectorOption) => string = (option) => option.name,
): SelectorOption[] {
    const text = query.trim().toLowerCase();
    if (!text) return [...options];
    return options.filter((option) =>
        `${nameOf(option)} ${option.name} ${option.note ?? ''} ${option.hash}`
            .toLowerCase()
            .includes(text),
    );
}

/**
 * What typed or pasted text commits to. A hash in the option set selects it; a hash outside a
 * closed set stays an invalid draft (it would fail validation); empty text means "any".
 */
export function resolveSelectorText(
    options: readonly SelectorOption[],
    text: string,
): { kind: 'any' } | { kind: 'option'; option: SelectorOption } | { kind: 'draft' } {
    const trimmed = text.trim();
    if (!trimmed) return { kind: 'any' };
    if (/^\d{1,10}$/.test(trimmed)) {
        const option = options.find((entry) => entry.hash === Number(trimmed));
        return option ? { kind: 'option', option } : { kind: 'draft' };
    }
    return { kind: 'draft' };
}

/**
 * Context selectors a stat's override rules can match on, from the rule spec rather than from the
 * data, so the controls stay constant while rules are edited. Ability selectors are excluded: the
 * previewed ability supplies that value.
 */
export function contextSelectorFields(
    collections: Readonly<Record<string, EntitySpec>>,
): FieldSpec[] {
    const found = new Map<string, FieldSpec>();
    for (const spec of Object.values(collections)) {
        if (spec.role !== 'override') continue;
        for (const field of spec.fields) {
            if (field.kind !== 'objectArray' || !field.entity) continue;
            for (const { field: selector } of rowLayout(field.entity).selectors)
                if (
                    selector.itemRef &&
                    selector.itemRef !== 'ability' &&
                    !found.has(selector.itemRef)
                )
                    found.set(selector.itemRef, selector);
        }
    }
    return [...found.values()];
}
