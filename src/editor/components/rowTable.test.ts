import { describe, expect, it } from 'vitest';
import { savedRowMatch } from '../state/editing';
import { carryRowKey, createRowKeyState, rowKeys } from './rowKeys';
import { selectorBlurAction, selectorKeyAction, type SelectorKeyState } from './selectorKeys';
import { firstDraft, tableStatus, withDraft } from './tableStatus';

const rest: SelectorKeyState = {
    open: false,
    query: null,
    draft: false,
    active: 0,
    count: 4,
    selected: 2,
};

describe('selectorKeyAction', () => {
    it('lets Backspace and Delete edit the text instead of committing "Any"', () => {
        // Tab into the cell (all text selected), then Backspace: never a commit.
        expect(selectorKeyAction('Backspace', rest)).toEqual({ type: 'default' });
        expect(selectorKeyAction('Delete', rest)).toEqual({ type: 'default' });
        expect(selectorKeyAction('Backspace', { ...rest, query: '', open: true })).toEqual({
            type: 'default',
        });
    });

    it('restores the stored value on Escape after clearing the text', () => {
        const cleared = { ...rest, query: '', open: true };
        expect(selectorKeyAction('Escape', cleared)).toEqual({ type: 'restore' });
        // At rest, Escape is left to the page (closing a sheet, for example).
        expect(selectorKeyAction('Escape', rest)).toEqual({ type: 'default' });
        expect(selectorKeyAction('Escape', { ...rest, draft: true })).toEqual({ type: 'restore' });
    });

    it('commits "Any" for cleared text only on blur or an explicit choice', () => {
        expect(selectorBlurAction('')).toEqual({ type: 'resolve' });
        expect(selectorBlurAction(null)).toEqual({ type: 'default' });
        expect(selectorKeyAction('Enter', { ...rest, open: true, query: '', active: 0 })).toEqual({
            type: 'choose',
            active: 0,
        });
    });

    it('resolves typed text with no match instead of choosing "Any"', () => {
        expect(
            selectorKeyAction('Enter', { ...rest, open: true, query: 'zzz', active: 1, count: 1 }),
        ).toEqual({ type: 'resolve' });
        expect(selectorKeyAction('Enter', { ...rest, query: 'Tow' })).toEqual({ type: 'resolve' });
        expect(selectorKeyAction('Enter', rest)).toEqual({ type: 'default' });
    });

    it('opens on the stored value and wraps while moving', () => {
        expect(selectorKeyAction('ArrowDown', rest)).toEqual({ type: 'open', active: 2 });
        const open = { ...rest, open: true, active: 3 };
        expect(selectorKeyAction('ArrowDown', open)).toEqual({ type: 'move', active: 0 });
        expect(selectorKeyAction('ArrowUp', { ...open, active: 0 })).toEqual({
            type: 'move',
            active: 3,
        });
        expect(selectorKeyAction('End', open)).toEqual({ type: 'move', active: 3 });
        expect(selectorKeyAction('Home', open)).toEqual({ type: 'move', active: 0 });
    });
});

describe('rowKeys', () => {
    const a = { id: 'a' },
        b = { id: 'b' },
        c = { id: 'c' };
    function setup() {
        const state = createRowKeyState();
        const keys = rowKeys(state, [a, b, c]);
        return { state, keys };
    }

    it('gives every row a distinct key and keeps it on re-render', () => {
        const { state, keys } = setup();
        expect(new Set(keys).size).toBe(3);
        expect(rowKeys(state, [a, b, c])).toEqual(keys);
    });

    it('keeps keys through insert, move and remove', () => {
        const { state, keys } = setup();
        const inserted = { id: 'new' };
        const afterInsert = rowKeys(state, [a, inserted, b, c]);
        expect([afterInsert[0], afterInsert[2], afterInsert[3]]).toEqual(keys);
        expect(keys).not.toContain(afterInsert[1]);
        const afterMove = rowKeys(state, [c, a, inserted, b]);
        expect(afterMove).toEqual([keys[2], keys[0], afterInsert[1], keys[1]]);
        // Deleting rule 1 must not hand its key to the row that slides into its place.
        const afterRemove = rowKeys(state, [a, inserted, b]);
        expect(afterRemove).toEqual([keys[0], afterInsert[1], keys[1]]);
    });

    it('restores a deleted row with its own key', () => {
        const { state, keys } = setup();
        rowKeys(state, [a, c]);
        expect(rowKeys(state, [a, b, c])).toEqual(keys);
    });

    it('gives a duplicate a new key', () => {
        const { state, keys } = setup();
        const copy = structuredClone(b);
        const next = rowKeys(state, [a, b, copy, c]);
        expect(next[1]).toBe(keys[1]);
        expect(keys).not.toContain(next[2]);
        // The same object twice still gets two keys.
        const twice = rowKeys(state, [a, a]);
        expect(twice[0]).not.toBe(twice[1]);
    });

    it('carries the key to an edited row and inherits it for in-place replacements', () => {
        const { state, keys } = setup();
        const edited = { ...b, value: 1 };
        carryRowKey(state, b, edited);
        expect(rowKeys(state, [a, edited, c])).toEqual(keys);
        // An external revert replaces every object; positions keep their keys.
        const reverted = [{ ...a }, { ...b }, { ...c }];
        expect(rowKeys(state, reverted)).toEqual(keys);
    });
});

describe('table status', () => {
    it('keeps one message per cell', () => {
        let map = withDraft(new Map(), 'r1:PvE', 'Rule 1 · PvE: Enter a number');
        map = withDraft(map, 'r2:PvP', 'Rule 2 · PvP: Enter a number');
        // Another cell mounting (reporting no draft) never clears a message.
        expect(withDraft(map, 'r3:PvE', undefined)).toBe(map);
        expect(firstDraft(map)).toBe('Rule 1 · PvE: Enter a number');
        expect(firstDraft(map, 'r2:PvP')).toBe('Rule 2 · PvP: Enter a number');
        map = withDraft(map, 'r1:PvE', undefined);
        expect([...map.keys()]).toEqual(['r2:PvP']);
    });

    it('prefers the focused draft, then any draft, then undo, then the first issue', () => {
        const drafts = new Map([
            ['a', 'draft a'],
            ['b', 'draft b'],
        ]);
        const issue = { text: 'Rule 2: duplicate', tone: 'error' as const };
        expect(
            tableStatus({ drafts, focused: 'b', undo: 'Deleted rule 1', issue, idle: '' }),
        ).toEqual({ text: 'draft b', tone: 'error' });
        expect(tableStatus({ drafts, undo: 'Deleted rule 1', issue, idle: '' }).text).toBe(
            'draft a',
        );
        expect(tableStatus({ drafts: new Map(), undo: 'Deleted rule 1', issue, idle: '' })).toEqual(
            { text: 'Deleted rule 1', tone: 'muted' },
        );
        expect(tableStatus({ drafts: new Map(), issue, idle: '12 rules' })).toEqual(issue);
        expect(tableStatus({ drafts: new Map(), idle: '12 rules' })).toEqual({
            text: '12 rules',
            tone: 'muted',
        });
    });
});

describe('savedRowMatch', () => {
    const saved = [
        { Match: { Ability: 1 }, Scalar: { pve: 0.5 } },
        { Match: { Ability: 2 }, Scalar: { pve: 0.6 } },
    ];

    it('matches by identity first', () => {
        const rows = [saved[1], saved[0]];
        expect(savedRowMatch(rows, saved, rows[0]!, 'Match', 0)).toEqual({
            row: saved[1],
            fallback: false,
        });
    });

    it('falls back to the saved row at the same index when the identity was edited', () => {
        const edited = { Match: {}, Scalar: { pve: 0.5 } };
        const rows = [edited, saved[1]];
        expect(savedRowMatch(rows, saved, edited, 'Match', 0)).toEqual({
            row: saved[0],
            fallback: true,
        });
    });

    it('does not fall back for added rows or when another row claims the saved identity', () => {
        const added = { Match: { Ability: 3 } };
        expect(savedRowMatch([...saved, added], saved, added, 'Match', 2)).toBeUndefined();
        // Rule 1 was changed to Ability 2 while rule 2 still holds Ability 2's saved identity…
        const changed = { Match: { Ability: 2 } };
        const rows = [changed, { Match: { Ability: 1 } }];
        // …so rule 1 matches the saved Ability 2 row exactly and nothing falls back.
        expect(savedRowMatch(rows, saved, changed, 'Match', 0)?.fallback).toBe(false);
        // A duplicated rule changes the row count, so it is an added row.
        const duplicate = [saved[0], { ...saved[0] }, saved[1]];
        expect(savedRowMatch(duplicate, saved, duplicate[1]!, 'Match', 1)).toBeUndefined();
        // Rule 2 changed to rule 1's ability: it still restores its own saved row.
        const retargeted = [saved[0], { ...saved[0] }];
        expect(savedRowMatch(retargeted, saved, retargeted[1]!, 'Match', 1)).toEqual({
            row: saved[1],
            fallback: true,
        });
    });
});
