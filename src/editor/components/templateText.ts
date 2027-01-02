import type { TemplateSegment } from '../../core';

/**
 * The text side of TemplateEditor: reading a locale string out of the editable element, drawing
 * it with inserted values as blocks, and moving between caret and string positions.
 */
export interface TextRange {
    start: number;
    end: number;
}

/** Holds a place for the caret beside a block. It never reaches the string. */
const ANCHOR = '\u200B';

export function replaceRange(text: string, { start, end }: TextRange, inserted: string) {
    return {
        text: text.slice(0, start) + inserted + text.slice(end),
        caret: start + inserted.length,
    };
}

/** The search typed after `{` or `{{`, right before the caret, with the text it covers. */
export function typedQuery(
    text: string,
    caret: number,
): { text: string; range: TextRange } | undefined {
    const match = /\{\{?([^{}\n]{0,40})$/.exec(text.slice(0, caret));
    return match ? { text: match[1]!, range: { start: match.index, end: caret } } : undefined;
}

export function readTemplate(node: Node): string {
    let text = '';
    for (const child of node.childNodes) {
        if (child.nodeType === 3) text += (child.nodeValue ?? '').replaceAll(ANCHOR, '');
        else if (child.nodeType === 1) {
            const element = child as HTMLElement;
            if (element.dataset.token !== undefined) text += element.dataset.token;
            else if (element.dataset.filler !== undefined) continue;
            else if (element.tagName === 'BR') text += '\n';
            else {
                // Browsers wrap some pasted or split lines in blocks.
                if (['DIV', 'P'].includes(element.tagName) && text && !text.endsWith('\n'))
                    text += '\n';
                text += readTemplate(element);
            }
        }
    }
    return text.replaceAll('\u00A0', ' ');
}

export function writeTemplate(
    root: HTMLElement,
    segments: readonly TemplateSegment[],
    describe: (token: string, key: string) => { label: string; sample: string; state: string },
): void {
    const nodes: Node[] = [];
    segments.forEach((segment, index) => {
        if (segment.kind === 'text') {
            nodes.push(document.createTextNode(segment.text));
            return;
        }
        const { label, sample, state } = describe(segment.text, segment.key);
        const pill = document.createElement('span');
        pill.contentEditable = 'false';
        pill.className = 'template-pill';
        pill.dataset.token = segment.text;
        pill.dataset.key = segment.key;
        pill.dataset.state = state;
        pill.title = segment.text;
        if (label) pill.append(label);
        const value = document.createElement('b');
        value.textContent = sample;
        pill.append(value);
        if (segments[index - 1]?.kind !== 'text') nodes.push(document.createTextNode(ANCHOR));
        nodes.push(pill);
        if (index === segments.length - 1) nodes.push(document.createTextNode(ANCHOR));
    });
    const last = segments.at(-1);
    if (last?.kind === 'text' && last.text.endsWith('\n')) {
        const filler = document.createElement('br');
        filler.dataset.filler = '';
        nodes.push(filler);
    }
    root.replaceChildren(...nodes);
}

const lengthBefore = (root: HTMLElement, node: Node, offset: number) => {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEnd(node, offset);
    return readTemplate(range.cloneContents()).length;
};

/** The selection as string positions, or undefined when it is outside the field. */
export function caretOffset(root: HTMLElement): TextRange | undefined {
    const selection = window.getSelection();
    if (!selection?.rangeCount) return undefined;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer))
        return undefined;
    return {
        start: lengthBefore(root, range.startContainer, range.startOffset),
        end: lengthBefore(root, range.endContainer, range.endOffset),
    };
}

/** Where a block starts in the string. */
export const offsetOf = (root: HTMLElement, pill: HTMLElement) =>
    lengthBefore(root, root, [...root.childNodes].indexOf(pill));

export function placeCaret(root: HTMLElement, offset: number): void {
    const selection = window.getSelection();
    if (!selection) return;
    let left = offset;
    const range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
    for (const node of root.childNodes) {
        if (node.nodeType === 3) {
            const text = node.nodeValue ?? '';
            const length = text === ANCHOR ? 0 : text.length;
            if (left <= length) {
                range.setStart(node, text === ANCHOR ? 1 : left);
                range.collapse(true);
                break;
            }
            left -= length;
        } else left -= (node as HTMLElement).dataset?.token?.length ?? 0;
    }
    selection.removeAllRanges();
    selection.addRange(range);
}

/** Where the character or the block at a position is on the screen. */
export function boxAt(root: HTMLElement, offset: number): DOMRect | undefined {
    let left = offset;
    for (const node of root.childNodes) {
        const text = node.nodeType === 3 ? (node.nodeValue ?? '') : undefined;
        const length =
            text === undefined
                ? ((node as HTMLElement).dataset?.token?.length ?? 0)
                : text === ANCHOR
                  ? 0
                  : text.length;
        if (left < length) {
            if (text === undefined) return (node as HTMLElement).getBoundingClientRect();
            const range = document.createRange();
            range.setStart(node, left);
            range.setEnd(node, left + 1);
            return range.getBoundingClientRect();
        }
        left -= length;
    }
    return undefined;
}
