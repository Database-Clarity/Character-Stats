/** Sections whose tops differ by at most this much share a row (a two-column sheet). */
const SAME_ROW_PX = 1;

/**
 * Index of the outline section the reader is in: the last section whose top is at or above the
 * reading `line`. At the end of the page the last section wins, so a short final section can
 * still be highlighted. Either way, sections that share a row resolve to the first of them, so a
 * two-column sheet that ends on a shared row highlights its first entry. Returns -1 for an empty
 * outline, and 0 when every section starts below the line.
 */
export function activeOutline(tops: readonly number[], line: number, atEnd: boolean): number {
    if (tops.length === 0) return -1;
    let index = 0;
    if (atEnd) index = tops.length - 1;
    else
        tops.forEach((top, i) => {
            if (top <= line) index = i;
        });
    while (
        index > 0 &&
        Math.abs((tops[index - 1] ?? Number.NaN) - (tops[index] ?? Number.NaN)) <= SAME_ROW_PX
    )
        index -= 1;
    return index;
}

/**
 * The top a section reports to the scroll-spy. A section inside a closed `<details>` has no box
 * (its top reads 0), so it reports the top of its outermost closed disclosure instead: a collapsed
 * sheet's entries then sit on the sheet's summary row rather than claiming the top of the page.
 */
export function outlineTop(section: Element): number {
    let measured: Element = section;
    for (let node = section.parentElement; node; node = node.parentElement) {
        if (node.tagName === 'DETAILS' && !(node as HTMLDetailsElement).open) measured = node;
    }
    return measured.getBoundingClientRect().top;
}
