import { useEffect, useRef, useState, type ReactNode } from 'react';
import { validateField, type FieldSpec } from '../../core';
import { useManifest, type ManifestTable } from '../manifest';
import { HashIdentity, ManifestPicker } from './ManifestUI';
import { NumberInput } from './NumberInput';
import { removeArrayElement } from './valueState';

const collapseAbove = 6;

/** "Lightweight Frame ×21, Other, Third + 2 more": identical names are counted, not repeated. */
function summarize(refs: unknown[], nameOf: (hash: number) => string | undefined): string {
    const counts = new Map<string, number>();
    for (const hash of refs) {
        const name =
            (typeof hash === 'number' ? nameOf(hash) : undefined) ?? `hash ${String(hash)}`;
        counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const parts = [...counts].map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
    return (
        `${refs.length}: ` +
        parts.slice(0, 3).join(', ') +
        (parts.length > 3 ? ` + ${parts.length - 3} more` : '')
    );
}

function ChipList({
    summary,
    open,
    clear,
    children,
}: {
    summary: string | undefined;
    /** Opens the collapsed list when an entry needs attention or was just added. */
    open: boolean;
    /** "Clear all" for a long optional list (inside the collapsed list only). */
    clear?: ReactNode;
    children: ReactNode;
}) {
    return summary === undefined ? (
        <div className="reference-chips">{children}</div>
    ) : (
        <details className="reference-details" open={open || undefined}>
            <summary>{summary}</summary>
            <div className="reference-chips">{children}</div>
            {clear}
        </details>
    );
}

/**
 * An identity list (`AlsoMatches`): one action line (`+ Add reference`, an inline hash box and
 * Add) above the chips. Add keeps its slot but is hidden until the box holds something to add.
 * Each chip's × removes it, and removing the last one unsets an optional list. Duplicate and
 * range problems are reported to the field's meta line (`onNotice`).
 */
export function ReferenceArrayInput({
    spec,
    value,
    table,
    describedBy,
    onNotice,
    onChange,
}: {
    spec: FieldSpec;
    value: unknown;
    table?: ManifestTable | undefined;
    describedBy?: string | undefined;
    onNotice?(message: string | undefined): void;
    onChange(value: unknown): void;
}) {
    const { lookup } = useManifest();
    const label = spec.label ?? spec.key;
    const [picker, setPicker] = useState(false);
    const [manual, setManual] = useState('');
    const [duplicateError, setDuplicateError] = useState<string>();
    const [added, setAdded] = useState(false);
    const refs: unknown[] = Array.isArray(value) ? value : [];
    // Long lists (for example 24 identically named frames) collapse to a one-line summary.
    const collapsible = refs.length > collapseAbove;
    const unknown = refs.filter((hash) => typeof hash !== 'number' || !lookup(hash, table)).length;
    const summary = collapsible
        ? summarize(refs, (hash) => lookup(hash, table)?.name) +
          (unknown ? ` · ${unknown} unknown` : '')
        : '';
    const full = spec.maxItems !== undefined && refs.length >= spec.maxItems;
    const candidateIssues =
        manual.trim() === ''
            ? []
            : validateField(
                  { ...spec, required: true, minItems: 1 },
                  [...refs, Number(manual)],
                  {},
              );
    const canAdd =
        manual.trim() !== '' && candidateIssues.every((issue) => issue.severity !== 'error');
    const notice =
        duplicateError ??
        candidateIssues.find((issue) => issue.message.startsWith('Duplicate'))?.message;
    const report = useRef(onNotice);
    report.current = onNotice;
    useEffect(() => {
        report.current?.(notice);
    }, [notice]);
    useEffect(() => () => report.current?.(undefined), []);
    function add(hash: number) {
        if (spec.uniqueItems && refs.includes(hash)) {
            setDuplicateError(`Duplicate ${label} reference: ${hash}`);
            setPicker(false);
            return;
        }
        onChange([...refs, hash]);
        setAdded(true);
        setDuplicateError(undefined);
        setPicker(false);
        setManual('');
    }
    return (
        <div className="reference-array">
            <div className="array-actions reference-actions">
                <button type="button" disabled={full} onClick={() => setPicker(true)}>
                    + Add reference
                </button>
                <NumberInput
                    aria-label={`Hash to add to ${label}`}
                    aria-describedby={describedBy}
                    placeholder="Paste hash"
                    inputMode="numeric"
                    allowEmpty
                    steppers={false}
                    step={1}
                    constraints={{ min: 0, max: 4294967295 }}
                    value={manual}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && canAdd && !full) {
                            event.preventDefault();
                            add(Number(manual));
                        }
                    }}
                    onChangeValue={(next) => {
                        setManual(next);
                        setDuplicateError(undefined);
                    }}
                />
                <button
                    type="button"
                    className={`slot-action${manual.trim() === '' ? ' is-hidden-slot' : ''}`}
                    disabled={full || !canAdd}
                    onClick={() => add(Number(manual))}
                >
                    Add
                </button>
            </div>
            {value !== undefined && (
                <ChipList
                    summary={collapsible ? summary : undefined}
                    open={added || unknown > 0}
                    clear={
                        !spec.required && (
                            <button
                                type="button"
                                className="reference-clear"
                                onClick={() => onChange(undefined)}
                            >
                                Clear all {refs.length}
                            </button>
                        )
                    }
                >
                    {refs.map((hash, index) => (
                        <div className="reference-chip" key={index}>
                            <HashIdentity
                                hash={typeof hash === 'number' ? hash : NaN}
                                table={table}
                                compact
                            />
                            <button
                                type="button"
                                className="icon-button"
                                aria-label={`Remove ${
                                    (typeof hash === 'number'
                                        ? lookup(hash, table)?.name
                                        : undefined) ?? `hash ${String(hash)}`
                                } from ${label}`}
                                onClick={() => onChange(removeArrayElement(spec, refs, index))}
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </ChipList>
            )}
            {picker && (
                <ManifestPicker
                    title={`Add ${label}`}
                    table={table ?? 'item'}
                    onClose={() => setPicker(false)}
                    onPick={(entry) => add(entry.hash)}
                />
            )}
        </div>
    );
}
