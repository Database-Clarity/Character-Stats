import { useSyncExternalStore } from 'react';

/**
 * Session-only "verify" notes for hold points: when a Linear segment grows, its new end copies the
 * old end's value, which the author should check. Notes live in editor memory only; they never
 * enter the data, recovery snapshots or the export (V2).
 */
export interface HoldNote {
    key: string;
    file: string;
    /** Field path of the curve (`Abilities:123.CooldownScalars`). */
    path: string;
    fieldLabel: string;
    segment: number;
    x: number;
    y: number;
    fromX: number;
}

const notes = new Map<string, HoldNote>();
const listeners = new Set<() => void>();
let snapshot: readonly HoldNote[] = [];

function emit() {
    snapshot = [...notes.values()];
    for (const listener of listeners) listener();
}

export const holdNoteKey = (file: string, path: string, segment: number) =>
    `${file}|${path}|${segment}`;

export function addHoldNote(note: Omit<HoldNote, 'key'>): void {
    const key = holdNoteKey(note.file, note.path, note.segment);
    notes.set(key, { ...note, key });
    emit();
}

export function dismissHoldNote(key: string): void {
    if (notes.delete(key)) emit();
}

/** Clears every note of one curve (for example after Sort segments renumbers them). */
export function dismissCurveNotes(file: string, path: string): void {
    let changed = false;
    for (const note of notes.values())
        if (note.file === file && note.path === path) changed = notes.delete(note.key) || changed;
    if (changed) emit();
}

export function useHoldNotes(): readonly HoldNote[] {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => snapshot,
        () => snapshot,
    );
}

/** "x 61–70 copied 6 from x 60 · verify" */
export function holdNoteText(note: HoldNote): string {
    const range =
        note.fromX < note.x ? `${note.fromX + 1}–${note.x}` : `${note.x}–${note.fromX - 1}`;
    return `x ${range} copied ${note.y} from x ${note.fromX} · verify`;
}
