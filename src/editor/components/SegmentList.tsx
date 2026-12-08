import { useRef } from 'react';
import type { CurveSegment, Domain, NumericConstraints } from '../../core';
import {
    isEditableSegment,
    splitCurveSegment,
    uncoveredSegmentRange,
} from './curveValuesConversion';
import { numericDefault } from '../state/editing';
import SegmentRow from './SegmentRow';

export default function SegmentList({
    file,
    path,
    fieldLabel,
    segments,
    saved,
    domain,
    precision,
    itemConstraints,
    onChange,
}: {
    file: string;
    path: string;
    fieldLabel: string;
    segments: unknown[];
    saved: unknown[];
    domain: Domain;
    precision: number;
    itemConstraints: NumericConstraints;
    onChange(segments: unknown[]): void;
}) {
    function update(index: number, next: CurveSegment) {
        onChange(segments.map((segment, i) => (index === i ? next : segment)));
    }

    function move(index: number, destination: number) {
        const next = [...segments];
        next.splice(destination, 0, next.splice(index, 1)[0]!);
        onChange(next);
    }

    const uncovered = uncoveredSegmentRange(segments, domain);
    function split(index: number, portions: [CurveSegment, CurveSegment]) {
        const next = [...segments];
        next.splice(index, 1, ...portions);
        onChange(next);
    }
    const root = useRef<HTMLDivElement>(null);
    return (
        <div className="segment-list" ref={root}>
            {segments.map((segment, index) => {
                if (!isEditableSegment(segment))
                    return (
                        <div key={index} className="section-bar">
                            <span className="error">Segment {index + 1} has an invalid shape.</span>
                            <button
                                onClick={() => onChange(segments.filter((_, i) => i !== index))}
                            >
                                Remove segment {index + 1}
                            </button>
                        </div>
                    );
                const portions = splitCurveSegment(segment);
                return (
                    <SegmentRow
                        file={file}
                        path={path}
                        fieldLabel={fieldLabel}
                        segment={segment}
                        saved={saved[index]}
                        index={index}
                        segmentCount={segments.length}
                        domain={domain}
                        precision={precision}
                        itemConstraints={itemConstraints}
                        onChange={(next) => update(index, next)}
                        onSplit={portions ? () => split(index, portions) : undefined}
                        onMoveUp={() => move(index, index - 1)}
                        onMoveDown={() => move(index, index + 1)}
                        onRemove={() => onChange(segments.filter((_, i) => i !== index))}
                        key={index}
                    />
                );
            })}
            <div className="segment-add">
                <button
                    disabled={!uncovered}
                    aria-describedby={`${path}-segment-add-note`}
                    onClick={() => {
                        if (!uncovered) return;
                        const value = numericDefault(
                            {
                                key: '',
                                kind: 'numberArray',
                                items: itemConstraints,
                                description: '',
                            },
                            true,
                        );
                        onChange([
                            ...segments,
                            {
                                Type: 'Constant',
                                From: uncovered[0],
                                To: uncovered[1],
                                Value: value,
                            },
                        ]);
                        // Every add action focuses what it created (M5).
                        requestAnimationFrame(() => {
                            const added = root.current?.querySelectorAll('.segment');
                            added?.[added.length - 1]
                                ?.querySelector<HTMLElement>('select, input')
                                ?.focus();
                        });
                    }}
                >
                    + Add segment
                </button>
                <span className="muted segment-add-note" id={`${path}-segment-add-note`}>
                    {uncovered
                        ? `Covers x ${uncovered[0]}–${uncovered[1]}`
                        : 'All stat values are covered; split a segment to divide the range.'}
                </span>
            </div>
        </div>
    );
}
