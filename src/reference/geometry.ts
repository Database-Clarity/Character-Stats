/** Where an entry dragged by `offset` pixels lands: after every entry whose middle it passed. */
export function dropIndex(
    boxes: readonly { top: number; height: number }[],
    from: number,
    offset: number,
): number {
    const dragged = boxes[from]!;
    // Moving down it counts from its bottom edge and up from its top, so half an entry is enough.
    const edge = dragged.top + offset + (offset > 0 ? dragged.height : 0);
    return boxes.filter(({ top, height }, index) => index !== from && top + height / 2 < edge)
        .length;
}

/** A tooltip opens below its stat, or above it when it does not fit and that side has more room. */
export const popoverSide = (height: number, below: number, above: number): 'below' | 'above' =>
    height <= below || below >= above ? 'below' : 'above';
