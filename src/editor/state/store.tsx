import {
    createContext,
    useContext,
    useLayoutEffect,
    useMemo,
    useReducer,
    useState,
    useSyncExternalStore,
    type ReactNode,
} from 'react';
import {
    isRecord,
    localeFields,
    localeId,
    movementSpec,
    statRegistry,
    serializeSource,
    resolveLocale,
    validatePlaceholders,
    validateSources,
    type LocaleData,
    type StatSpec,
    type ValidationIssue,
} from '../../core';
import type { DataSource, LoadedData } from '../data';
import { collectChanges, sameValue } from './editing';
import { mergeFile, resolveConflict, type MergeConflict, type Resolution } from './merge';
import { LOCALE_FILE, MOVEMENT_FILE, isStatFile } from './paths';
import { decodeConflicts, type RecoverySnapshot } from './recovery';
import { useRecovery } from './useRecovery';
export interface Draft {
    text: string;
    error: string;
}
export interface EditorState {
    source: DataSource;
    head: string;
    originals: Record<string, string>;
    originalValues: Record<string, unknown>;
    originalSerialized: Record<string, string>;
    values: Record<string, unknown>;
    drafts: Record<string, Draft>;
    itemDrafts: Record<string, Record<string, unknown>>;
    saveRevision: number;
    discardRevision?: number;
    /** Overlapping remote edits from the last rebase; Save is blocked until each is resolved. */
    conflicts: MergeConflict[];
    /** Dirty files whose remote version also changed in the last rebase. */
    mergedFiles: string[];
}
type Action =
    | { type: 'restore'; snapshot: RecoverySnapshot }
    | { type: 'item-draft'; key: string; value?: Record<string, unknown> }
    | { type: 'clear-drafts'; prefix: string }
    | { type: 'set'; file: string; value: unknown }
    | { type: 'draft'; key: string; draft: Draft }
    | { type: 'discard'; file?: string }
    | { type: 'fast-forward'; head: string }
    | { type: 'rebase'; files: Record<string, string>; head: string; preserve: string[] }
    | { type: 'resolve-conflict'; id: string; choice: Resolution }
    | { type: 'saved'; files: Record<string, string>; head: string; source: DataSource };

const structuralCache = new WeakMap<object, Map<string, ValidationIssue[]>>();

/** Source validation for immutable file values, shared by serialization and previews. */
export function structuralFileIssues(path: string, value: unknown): readonly ValidationIssue[] {
    const movement = path === MOVEMENT_FILE;
    if (!movement && !isStatFile(path)) return [];
    const run = () =>
        movement
            ? validateSources({ stats: [], movement: value }).filter(
                  (issue) => issue.path === 'movement' || issue.path.startsWith('movement.'),
              )
            : validateSources({ stats: [value], movement: {} }).filter((issue) =>
                  issue.path.startsWith('stats[0]'),
              );
    if (typeof value !== 'object' || value === null) return run();
    let byPath = structuralCache.get(value);
    if (!byPath) {
        byPath = new Map();
        structuralCache.set(value, byPath);
    }
    let issues = byPath.get(path);
    if (!issues) {
        issues = run();
        byPath.set(path, issues);
    }
    return issues;
}

function jsonText(value: unknown): string {
    const text = JSON.stringify(value, null, 4);
    return text === undefined ? `${String(value)}\n` : `${text}\n`;
}

function serializeValidated(path: string, value: unknown): string {
    if (
        (path === MOVEMENT_FILE || isStatFile(path)) &&
        isRecord(value) &&
        !structuralFileIssues(path, value).some((issue) => issue.severity === 'error')
    )
        return serializeSource(value);
    return jsonText(value);
}

function parseFiles(files: Record<string, string>): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(files).map(([path, text]) => {
            let value: unknown;
            try {
                value = JSON.parse(text);
            } catch (error) {
                throw new Error(
                    `${path}: ${error instanceof Error ? error.message : String(error)}`,
                );
            }
            if (!isRecord(value)) {
                throw new Error(
                    path === LOCALE_FILE
                        ? 'English locale must be an object'
                        : `${path}: Expected source object`,
                );
            }
            return [path, value];
        }),
    );
}

const serializedValueCache = new WeakMap<object, Map<string, string>>();
export function serializeFile(path: string, value: unknown): string {
    if (typeof value !== 'object' || value === null) return serializeValidated(path, value);
    let byPath = serializedValueCache.get(value);
    if (!byPath) {
        byPath = new Map();
        serializedValueCache.set(value, byPath);
    }
    let serialized = byPath.get(path);
    if (serialized === undefined) {
        serialized = serializeValidated(path, value);
        byPath.set(path, serialized);
    }
    return serialized;
}

const changeCache = new WeakMap<
    object,
    Map<string, { original: string | undefined; changes: ReturnType<typeof collectChanges> }>
>();
function changesForFile(
    path: string,
    value: unknown,
    original: string | undefined,
    originalValue: unknown,
): ReturnType<typeof collectChanges> {
    if (typeof value !== 'object' || value === null) {
        return collectChanges(
            original === undefined ? {} : { [path]: original },
            {
                [path]: value,
            },
            { [path]: originalValue },
        );
    }
    let byFile = changeCache.get(value);
    if (!byFile) {
        byFile = new Map();
        changeCache.set(value, byFile);
    }
    const cached = byFile.get(path);
    if (cached && cached.original === original) return cached.changes;
    const changes = collectChanges(
        original === undefined ? {} : { [path]: original },
        {
            [path]: value,
        },
        { [path]: originalValue },
    );
    byFile.set(path, { original, changes });
    return changes;
}

const localeValidationCache = new WeakMap<object, ValidationIssue[]>();
const statLocaleRefs = new Map(
    statRegistry.map((spec) => [
        spec.name,
        Object.entries(spec.collections).flatMap(([collection, entity]) => {
            const fields = entity.fields.filter((field) => field.kind === 'localeRef');
            return fields.length
                ? [
                      {
                          collection,
                          fields,
                          allowed: [...spec.fields, ...entity.fields].map((field) => field.key),
                      },
                  ]
                : [];
        }),
    ]),
);

function statSpec(value: unknown): StatSpec | undefined {
    return isRecord(value) ? statRegistry.find((spec) => spec.name === value.Name) : undefined;
}

function indexedIssue(issue: ValidationIssue, index: number): ValidationIssue {
    return issue.path.startsWith('stats[0]') && index !== 0
        ? { ...issue, path: issue.path.replace('stats[0]', `stats[${index}]`) }
        : issue;
}

interface LocaleReference {
    id: string;
    path: string;
    allowed: readonly string[];
}
const referenceCache = new WeakMap<object, LocaleReference[]>();
function localeReferences(value: Record<string, unknown>, spec: StatSpec): LocaleReference[] {
    const cached = referenceCache.get(value);
    if (cached) return cached;
    const references = (statLocaleRefs.get(spec.name) ?? []).flatMap(
        ({ collection, fields, allowed }) => {
            const items = value[collection];
            if (!Array.isArray(items)) return [];
            return items.flatMap((entry: unknown, index: number) => {
                if (!isRecord(entry)) return [];
                return fields.flatMap((field) => {
                    const id = entry[field.key];
                    return typeof id === 'string'
                        ? [{ id, path: `stats[0].${collection}[${index}].${field.key}`, allowed }]
                        : [];
                });
            });
        },
    );
    referenceCache.set(value, references);
    return references;
}

const localeReferenceIssues = new WeakMap<
    object,
    Map<
        string,
        {
            refs: LocaleReference[];
            issues: ValidationIssue[];
        }
    >
>();

function sameReferences(a: LocaleReference[], b: LocaleReference[]) {
    return (
        a === b ||
        (a.length === b.length &&
            a.every((ref, i) => {
                const next = b[i]!;
                return ref.id === next.id && ref.path === next.path && ref.allowed === next.allowed;
            }))
    );
}

function referenceIssues(
    path: string,
    value: Record<string, unknown>,
    spec: StatSpec,
    locale: LocaleData,
    index: number,
) {
    const refs = localeReferences(value, spec);
    let byFile = localeReferenceIssues.get(locale);
    if (!byFile) {
        byFile = new Map();
        localeReferenceIssues.set(locale, byFile);
    }
    let cached = byFile.get(path);
    if (!cached || !sameReferences(cached.refs, refs)) {
        cached = {
            refs,
            issues: refs.flatMap(({ id, path, allowed }): ValidationIssue[] => {
                const text = resolveLocale(locale, id);
                return text === undefined
                    ? [{ path, message: 'Missing locale string ' + id, severity: 'error' }]
                    : validatePlaceholders(text, allowed, 'locale.' + id);
            }),
        };
        byFile.set(path, cached);
    }
    return cached.issues.map((issue) => indexedIssue(issue, index));
}

function requiredLocaleIssues(
    locale: LocaleData,
    ids: readonly string[],
    fields: readonly string[],
) {
    return ids.flatMap((id): ValidationIssue[] => {
        const text = resolveLocale(locale, id);
        const path = 'locale.' + id;
        return text === undefined
            ? [{ path, message: 'Missing English locale string', severity: 'error' }]
            : validatePlaceholders(text, fields, path);
    });
}

const requiredStatLocaleCache = new WeakMap<object, Map<StatSpec, ValidationIssue[]>>();
function requiredStatLocaleIssues(locale: LocaleData, spec: StatSpec): ValidationIssue[] {
    let byStat = requiredStatLocaleCache.get(locale);
    if (!byStat) {
        byStat = new Map();
        requiredStatLocaleCache.set(locale, byStat);
    }
    let issues = byStat.get(spec);
    if (!issues) {
        issues = requiredLocaleIssues(
            locale,
            localeFields(
                Object.values(spec.collections).some((entity) => entity.role === 'ability'),
            ).map((field) => localeId(spec.name, field.key)),
            spec.fields.map((field) => field.key),
        );
        byStat.set(spec, issues);
    }
    return issues;
}

function localeIssues(locale: LocaleData): ValidationIssue[] {
    const cached = localeValidationCache.get(locale);
    if (cached) return cached;
    const issues = [...statRegistry, movementSpec].flatMap((spec) =>
        validateLocaleSection(
            locale[spec.name],
            spec.fields.map((field) => field.key),
            `locale.${spec.name}`,
        ),
    );
    issues.push(
        ...requiredLocaleIssues(
            locale,
            movementSpec.localeKeys.map((key) => localeId(movementSpec.name, key)),
            [],
        ),
    );
    localeValidationCache.set(locale, issues);
    return issues;
}

function originalSerialization(values: Record<string, unknown>): Record<string, string> {
    return Object.fromEntries(
        Object.entries(values).map(([path, value]) => [path, serializeFile(path, value)]),
    );
}

export function editorReducer(state: EditorState, action: Action): EditorState {
    switch (action.type) {
        case 'restore': {
            const originalValues = parseFiles(action.snapshot.originals);
            return {
                ...state,
                head: action.snapshot.head,
                originals: action.snapshot.originals,
                originalValues,
                originalSerialized: originalSerialization(originalValues),
                values: action.snapshot.values,
                drafts: action.snapshot.drafts,
                itemDrafts: action.snapshot.itemDrafts,
                conflicts: decodeConflicts(action.snapshot.conflicts),
                mergedFiles: action.snapshot.mergedFiles ?? [],
            };
        }
        case 'item-draft': {
            const itemDrafts = { ...state.itemDrafts };
            if (action.value) itemDrafts[action.key] = action.value;
            else delete itemDrafts[action.key];
            return { ...state, itemDrafts };
        }
        case 'clear-drafts':
            return {
                ...state,
                drafts: Object.fromEntries(
                    Object.entries(state.drafts).filter(([key]) => !key.startsWith(action.prefix)),
                ),
            };
        case 'set':
            return { ...state, values: { ...state.values, [action.file]: action.value } };
        case 'draft':
            return { ...state, drafts: { ...state.drafts, [action.key]: action.draft } };
        case 'fast-forward':
            return { ...state, head: action.head };
        case 'rebase': {
            // Three-way merge per dirty file: base = old original, ours = edits, theirs = remote.
            const originalValues = parseFiles(action.files);
            const values: Record<string, unknown> = { ...originalValues };
            const conflicts: MergeConflict[] = [];
            const mergedFiles: string[] = [];
            for (const path of action.preserve) {
                if (!Object.hasOwn(state.values, path)) continue;
                const base = state.originalValues[path];
                const merge = mergeFile(path, base, state.values[path], originalValues[path]);
                if (merge.value === undefined) delete values[path];
                else values[path] = merge.value;
                conflicts.push(...merge.conflicts);
                if (!sameValue(base, originalValues[path])) mergedFiles.push(path);
            }
            return {
                ...state,
                head: action.head,
                originals: action.files,
                originalValues,
                originalSerialized: originalSerialization(originalValues),
                values,
                conflicts,
                mergedFiles,
            };
        }
        case 'resolve-conflict': {
            const conflict = state.conflicts.find((candidate) => candidate.id === action.id);
            if (!conflict) return state;
            const values = { ...state.values };
            const value = resolveConflict(values[conflict.file], conflict, action.choice);
            if (value === undefined) delete values[conflict.file];
            else values[conflict.file] = value;
            return {
                ...state,
                values,
                conflicts: state.conflicts.filter((candidate) => candidate.id !== action.id),
            };
        }
        case 'discard': {
            const restoredValues = action.file
                ? { [action.file]: state.originalValues[action.file]! }
                : state.originalValues;
            return {
                ...state,
                conflicts: action.file
                    ? state.conflicts.filter((conflict) => conflict.file !== action.file)
                    : [],
                mergedFiles: action.file
                    ? state.mergedFiles.filter((path) => path !== action.file)
                    : [],
                values: action.file ? { ...state.values, ...restoredValues } : restoredValues,
                discardRevision: action.file
                    ? (state.discardRevision ?? 0)
                    : (state.discardRevision ?? 0) + 1,
                itemDrafts: Object.fromEntries(
                    Object.entries(state.itemDrafts).filter(
                        ([key]) => action.file && !key.startsWith(action.file + ':'),
                    ),
                ),
                drafts: Object.fromEntries(
                    Object.entries(state.drafts).filter(
                        ([key]) => action.file && !key.startsWith(action.file + ':'),
                    ),
                ),
            };
        }
        case 'saved': {
            // Originals come from the committed text, not from edits made after the snapshot.
            const originalValues = { ...state.originalValues, ...parseFiles(action.files) };
            return {
                ...state,
                source: action.source,
                head: action.head,
                originals: { ...state.originals, ...action.files },
                originalValues,
                originalSerialized: { ...state.originalSerialized, ...action.files },
                drafts: {},
                conflicts: state.conflicts.filter((conflict) => !(conflict.file in action.files)),
                mergedFiles: [],
                saveRevision: state.saveRevision + 1,
            };
        }
    }
}

export function createEditorState({
    source,
    loaded,
}: {
    source: DataSource;
    loaded: LoadedData;
}): EditorState {
    const originalValues = parseFiles(loaded.files);
    return {
        source,
        head: loaded.head,
        originals: loaded.files,
        originalValues,
        originalSerialized: originalSerialization(originalValues),
        values: originalValues,
        drafts: {},
        itemDrafts: {},
        saveRevision: 0,
        discardRevision: 0,
        conflicts: [],
        mergedFiles: [],
    };
}

function validateLocaleSection(
    value: unknown,
    fieldKeys: readonly string[],
    path: string,
): ValidationIssue[] {
    if (typeof value === 'string') return validatePlaceholders(value, fieldKeys, path);
    return isRecord(value)
        ? Object.entries(value).flatMap(([key, next]) =>
              validateLocaleSection(next, fieldKeys, `${path}.${key}`),
          )
        : [];
}

const emptyFields = Object.freeze({});
const safeStats = new WeakMap<object, Record<string, unknown>>();
// Forms and previews need a Fields object. Validation and persistence still see the raw file.
function editableStat(value: unknown): unknown {
    if (!isRecord(value) || isRecord(value.Fields)) return value;
    let safe = safeStats.get(value);
    if (!safe) {
        safe = { ...value, Fields: emptyFields };
        safeStats.set(value, safe);
    }
    return safe;
}

function editableFiles(values: EditorState['values']) {
    return Object.fromEntries(
        Object.entries(values).map(([path, value]) => [
            path,
            isStatFile(path) ? editableStat(value) : value,
        ]),
    );
}

export function deriveEditorState(state: EditorState) {
    const statEntries = Object.entries(state.values).filter(([path]) => isStatFile(path));
    const movement = state.values[MOVEMENT_FILE];
    const localeValue = state.values[LOCALE_FILE];
    const locale = isRecord(localeValue) ? localeValue : undefined;
    const allIssues = statEntries.flatMap(([path, value], index) =>
        structuralFileIssues(path, value).map((issue) => indexedIssue(issue, index)),
    );
    allIssues.push(...structuralFileIssues(MOVEMENT_FILE, movement));
    if (!locale) {
        allIssues.push({
            path: LOCALE_FILE,
            message: 'English locale must be an object',
            severity: 'error',
        });
    } else {
        allIssues.push(...localeIssues(locale));
    }
    const presentStats = new Set<string>();
    statEntries.forEach(([path, value], index) => {
        const spec = statSpec(value);
        if (!spec || !isRecord(value)) return;
        if (locale)
            allIssues.push(
                ...referenceIssues(path, value, spec, locale, index),
                ...requiredStatLocaleIssues(locale, spec),
            );
        if (presentStats.has(spec.name)) {
            allIssues.push({
                path: `stats[${index}].Name`,
                message: `Duplicate stat ${spec.name}`,
                severity: 'error',
            });
        }
        presentStats.add(spec.name);
    });
    for (const spec of statRegistry) {
        if (!presentStats.has(spec.name)) {
            allIssues.push({
                path: 'stats',
                message: 'Missing stat ' + spec.name,
                severity: 'error',
            });
        }
    }
    const serialized = Object.fromEntries(
        Object.entries(state.values).map(([path, value]) => [path, serializeFile(path, value)]),
    );
    const dirty = Object.keys(state.values).filter((path) => {
        return (
            state.originalSerialized[path] !== serialized[path] ||
            Object.entries(state.drafts).some(
                ([key, draft]) => key.startsWith(path + ':') && draft.error,
            )
        );
    });
    const issues: ValidationIssue[] = [
        ...new Map(allIssues.map((issue) => [`${issue.path}:${issue.message}`, issue])).values(),
        ...Object.entries(state.drafts)
            .filter(([, draft]) => draft.error)
            .map(([path, draft]) => ({ path, message: draft.error, severity: 'error' as const })),
    ];
    return {
        sources: { stats: statEntries.map(([, value]) => editableStat(value)), movement },
        locale: locale ?? {},
        issues,
        serialized,
        dirty,
        changes: Object.entries(state.values).flatMap(([path, value]) =>
            changesForFile(path, value, state.originals[path], state.originalValues[path]),
        ),
    };
}

function useEditorState(source: DataSource, loaded: LoadedData, snapshot?: RecoverySnapshot) {
    const [state, dispatch] = useReducer(editorReducer, { source, loaded }, (initial) => {
        const state = createEditorState(initial);
        return snapshot ? editorReducer(state, { type: 'restore', snapshot }) : state;
    });
    const derived = useMemo(
        () => deriveEditorState(state),
        [
            state.values,
            state.originals,
            state.originalValues,
            state.originalSerialized,
            state.drafts,
        ],
    );
    const recovery = useRecovery(state, derived.changes.length, derived.dirty.length > 0, snapshot);
    const values = useMemo(() => editableFiles(state.values), [state.values]);
    const originalValues = useMemo(
        () => editableFiles(state.originalValues),
        [state.originalValues],
    );
    return {
        ...state,
        ...derived,
        values,
        originalValues,
        rawValues: state.values,
        dispatch,
        recovery,
    };
}

type EditorSnapshot = ReturnType<typeof useEditorState>;
const Context = createContext<EditorSnapshot | null>(null);

function createEditorSubscription(initial: EditorSnapshot) {
    let current = initial;
    const listeners = new Set<() => void>();
    return {
        getSnapshot: () => current,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        publish(snapshot: EditorSnapshot) {
            if (snapshot === current) return;
            current = snapshot;
            listeners.forEach((listener) => listener());
        },
    };
}
const SubscriptionContext = createContext<ReturnType<typeof createEditorSubscription> | null>(null);
export function EditorProvider({
    source,
    loaded,
    children,
    snapshot,
}: {
    source: DataSource;
    loaded: LoadedData;
    children: ReactNode;
    snapshot?: RecoverySnapshot | undefined;
}) {
    const value = useEditorState(source, loaded, snapshot);
    const [subscription] = useState(() => createEditorSubscription(value));
    useLayoutEffect(() => subscription.publish(value), [subscription, value]);
    return (
        <SubscriptionContext.Provider value={subscription}>
            <Context.Provider value={value}>{children}</Context.Provider>
        </SubscriptionContext.Provider>
    );
}
export function useEditor() {
    const state = useContext(Context);
    if (!state) throw new Error('EditorProvider missing');
    return state;
}

/** Subscribe to one stable value, such as a file, the branch head, or a dirty count. */
export function useEditorSelector<T>(
    selector: (snapshot: EditorSnapshot) => T,
    isEqual: (previous: T, next: T) => boolean = Object.is,
): T {
    const subscription = useContext(SubscriptionContext);
    if (!subscription) throw new Error('EditorProvider missing');
    const getSelected = useMemo(() => {
        let snapshot = subscription.getSnapshot();
        let selected = selector(snapshot);
        return () => {
            const next = subscription.getSnapshot();
            if (next !== snapshot) {
                snapshot = next;
                const nextSelected = selector(next);
                if (!isEqual(selected, nextSelected)) selected = nextSelected;
            }
            return selected;
        };
    }, [subscription, selector, isEqual]);
    return useSyncExternalStore(subscription.subscribe, getSelected, getSelected);
}

export function useEditorFile(path: string) {
    return useEditorSelector((state) => state.values[path]);
}

export function useEditorDirtyCount() {
    return useEditorSelector((state) => state.dirty.length);
}

export function updateProperty(
    value: Record<string, unknown>,
    key: string,
    next: unknown,
): Record<string, unknown> {
    const result = { ...value };
    if (next === undefined) delete result[key];
    else result[key] = next;
    return result;
}
