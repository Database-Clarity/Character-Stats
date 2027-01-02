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

/**
 * The fewest columns with which a tooltip fits below its stat, or else above it. When it fits
 * nowhere, the roomier side with every column, where it scrolls.
 */
export function placePopover(
    heights: readonly number[],
    below: number,
    above: number,
): { columns: number; side: 'below' | 'above' } {
    for (const [side, room] of [
        ['below', below],
        ['above', above],
    ] as const) {
        const index = heights.findIndex((height) => height <= room);
        if (index >= 0) return { columns: index + 1, side };
    }
    const shortest = heights.indexOf(Math.min(...heights));
    return { columns: shortest + 1, side: below >= above ? 'below' : 'above' };
}
