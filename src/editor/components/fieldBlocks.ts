import type { FieldSpec } from '../../core';

/** A top-level number, integer or enum field: one row of a values sheet. */
export const isSheetField = (field: FieldSpec): boolean =>
    !field.group && (field.kind === 'number' || field.kind === 'int' || field.kind === 'enum');

/** Registry order kept: each run of consecutive sheet fields becomes one block. */
export function fieldBlocks(fields: readonly FieldSpec[]): FieldSpec[][] {
    const blocks: FieldSpec[][] = [];
    let run: FieldSpec[] | undefined;
    for (const field of fields) {
        if (isSheetField(field)) {
            if (run) run.push(field);
            else blocks.push((run = [field]));
        } else {
            run = undefined;
            blocks.push([field]);
        }
    }
    return blocks;
}

/** The outline caption a top-level field falls under. */
export const outlineSection = (field: FieldSpec): string =>
    field.kind === 'curve' ? 'Curves' : 'Values';

/** Number of runs of equal consecutive values (`a a b a` has three). */
export function sectionRuns(sections: readonly string[]): number {
    return sections.filter((section, index) => section !== sections[index - 1]).length;
}

/**
 * Whether the outline shows section captions: only when the page reads as exactly two blocks
 * ("Curves" then "Values"). One run would caption a lone heading over the whole list, and fields
 * that alternate would repeat the same captions down the outline.
 */
export const outlineCaptioned = (sections: readonly string[]): boolean =>
    sectionRuns(sections) === 2;
