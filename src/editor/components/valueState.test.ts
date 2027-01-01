import { describe, expect, it } from 'vitest';
import {
    movementEffectSpec,
    movementSourceSpec,
    overrideRuleSpec,
    overrideSpec,
    statRegistry,
    superOverrideRuleSpec,
    type FieldSpec,
} from '../../core';
import {
    canRemoveArrayElement,
    commitNumeric,
    draftMessage,
    keyNote,
    leafState,
    numericInputMode,
    removeArrayElement,
} from './valueState';
import { hasRareFields, readPath, rowLayout, visibleLayout } from './rowLayout';
import {
    contextSelectorFields,
    filterSelectorOptions,
    resolveSelectorText,
    selectorOptions,
    subclassOptions,
} from './selectorOptions';

const optional: FieldSpec = { key: 'pvp', kind: 'number', description: '', required: false };
const required: FieldSpec = { key: 'pve', kind: 'number', description: '', required: true };

describe('commitNumeric', () => {
    it.each([
        ['', optional, { kind: 'value', value: undefined }],
        ['  ', optional, { kind: 'value', value: undefined }],
        ['', required, { kind: 'draft' }],
        ['0', optional, { kind: 'value', value: 0 }],
        ['-0', optional, { kind: 'value', value: 0 }],
        ['0.6910167818', required, { kind: 'value', value: 0.6910167818 }],
        ['.5', required, { kind: 'value', value: 0.5 }],
        ['1e-3', required, { kind: 'value', value: 0.001 }],
        ['1e', optional, { kind: 'draft' }],
        ['.', optional, { kind: 'draft' }],
        ['-', optional, { kind: 'draft' }],
        ['abc', optional, { kind: 'draft' }],
        ['1e999', optional, { kind: 'draft' }],
    ] as const)('commits %j on %s', (raw, spec, expected) => {
        expect(commitNumeric(raw, spec)).toEqual(expected);
    });
    it('treats browser-rejected input as a draft and keeps -0 out of the store', () => {
        expect(commitNumeric('12', optional, true)).toEqual({ kind: 'draft' });
        const result = commitNumeric('-0', required);
        expect(result.kind === 'value' && Object.is(result.value, -0)).toBe(false);
    });
    it('treats onlyWhen fields as required while visible', () => {
        expect(commitNumeric('', { onlyWhen: { key: 'RefType', value: 'x' } })).toEqual({
            kind: 'draft',
        });
    });
});

describe('numericInputMode', () => {
    it('omits the keypad hint for signed fields so iOS keeps a minus key', () => {
        expect(numericInputMode({}, false)).toBeUndefined();
        expect(numericInputMode({ min: -5 }, true)).toBeUndefined();
        expect(numericInputMode({ min: 0 }, true)).toBe('numeric');
        expect(numericInputMode({ exclusiveMin: 0 }, false)).toBe('decimal');
        expect(numericInputMode(undefined, false)).toBeUndefined();
    });
    it('gives movement effect values a keyboard with a minus key', () => {
        const values = movementEffectSpec.fields.find((field) => field.key === 'Values')!;
        expect(numericInputMode(values.items, false)).toBeUndefined();
    });
});

describe('leafState', () => {
    const pair = overrideRuleSpec.fields.find((field) => field.key === 'Scalar')!.entity!.fields;
    const pve = pair.find((field) => field.key === 'pve')!;
    const pvp = pair.find((field) => field.key === 'pvp')!;
    it('marks PvP as falling back to PvE through metadata', () => {
        expect(pvp.fallbackTo).toBe('pve');
        expect(pve.fallbackTo).toBeUndefined();
    });
    it('shows the inherited PvE value in an empty PvP', () => {
        expect(leafState(pvp, undefined, { pve: 0.6910167818 }, pair)).toEqual({
            placeholder: '0.6910167818',
            clearable: false,
            inherited: 0.6910167818,
            note: 'Uses PvE',
        });
    });
    it('inherits zero, which is a real value', () => {
        expect(leafState(pvp, undefined, { pve: 0 }, pair)).toMatchObject({
            placeholder: '0',
            inherited: 0,
        });
    });
    it('shows a dash, not "= PvE", when the PvE fallback is also empty', () => {
        expect(leafState(pvp, undefined, {}, pair)).toMatchObject({
            placeholder: '—',
            clearable: false,
        });
        expect(leafState(pvp, undefined, {}, pair)).not.toHaveProperty('inherited');
    });
    it('describes an empty optional PvE in a PvP-only rule as no PvE effect', () => {
        expect(leafState(pve, undefined, { pvp: 2 }, pair)).toEqual({
            placeholder: '—',
            clearable: false,
            note: 'No PvE effect',
        });
    });
    it('makes 0 clearable and unset not clearable', () => {
        expect(leafState(pvp, 0, { pve: 1 }, pair).clearable).toBe(true);
        expect(leafState(pvp, undefined, { pve: 1 }, pair).clearable).toBe(false);
    });
    it('reads Required for an empty required field and never offers clearing it', () => {
        const ability = statRegistry.find((spec) => spec.name === 'Grenade')!.collections
            .Abilities!;
        const base = ability.fields.find((field) => field.key === 'BaseCooldown')!.entity!;
        const requiredPve = base.fields.find((field) => field.key === 'pve')!;
        expect(leafState(requiredPve, undefined, {}, base.fields)).toMatchObject({
            placeholder: 'Required',
            clearable: false,
        });
        expect(leafState(requiredPve, 4, {}, base.fields).clearable).toBe(false);
    });
    it('reads Any {label} for an empty optional selector', () => {
        const match = overrideRuleSpec.fields.find((field) => field.key === 'Match')!.entity!;
        const subclass = match.fields.find((field) => field.key === 'Subclass')!;
        expect(leafState(subclass, undefined, {}, match.fields).placeholder).toBe('Any subclass');
        const without = match.fields.find((field) => field.key === 'NotEquipped')!;
        expect(leafState(without, undefined, {}, match.fields).placeholder).toBe('No exclusion');
    });
    it('never repeats a label that is the key (Name / Name) on the meta line', () => {
        const name: FieldSpec = { key: 'Name', kind: 'string', description: '', required: true };
        const notes: FieldSpec = { key: 'Notes', kind: 'string', description: '' };
        const labelled: FieldSpec = { ...name, label: 'Name' };
        expect(leafState(name, 'Peacekeepers', {}).note).toBe('');
        expect(leafState(name, undefined, {}).note).toBe('');
        expect(leafState(labelled, undefined, {}).note).toBe('');
        expect(leafState(notes, undefined, {}).note).toBe('optional');
        expect(leafState(notes, 'text', {}).note).toBe('');
    });
    it('keeps the source key when the label differs from it', () => {
        const hash: FieldSpec = {
            key: 'Hash',
            label: 'Manifest hash',
            kind: 'hash',
            description: '',
            required: true,
        };
        const aliases = movementSourceSpec.fields.find((field) => field.key === 'AlsoMatches')!;
        expect(aliases.label).not.toBe(aliases.key);
        expect(leafState(hash, 53126580, {}).note).toBe('Hash');
        expect(leafState(hash, undefined, {}).note).toBe('Hash');
        expect(leafState(aliases, undefined, {}).note).toBe('AlsoMatches · optional');
        expect(leafState(aliases, [1], {}).note).toBe('AlsoMatches');
    });
    it('builds the resting key note from the label and optionality', () => {
        expect(keyNote({ key: 'Notes' })).toBe('');
        expect(keyNote({ key: 'Notes', label: 'Notes' }, true)).toBe('optional');
        expect(keyNote({ key: 'RefType', label: 'Reference type' })).toBe('RefType');
        expect(
            keyNote({ key: 'HeldWeaponCategories', label: 'Held weapon categories' }, true),
        ).toBe('HeldWeaponCategories · optional');
    });
    it('explains how to leave an invalid draft', () => {
        expect(draftMessage(42)).toBe('Enter a number · Esc restores 42');
        expect(draftMessage(undefined)).toContain('empty');
    });
});

describe('optional array removal', () => {
    const boosted = movementEffectSpec.fields.find((field) => field.key === 'BoostedValues')!;
    const values = movementEffectSpec.fields.find((field) => field.key === 'Values')!;
    const aliases = movementSourceSpec.fields.find((field) => field.key === 'AlsoMatches')!;
    it('unsets an optional array instead of writing []', () => {
        expect(removeArrayElement(boosted, [3], 0)).toBeUndefined();
        expect(removeArrayElement(aliases, [5], 0)).toBeUndefined();
        expect(removeArrayElement(aliases, [5, 6], 0)).toEqual([6]);
    });
    it('keeps required arrays at minItems', () => {
        expect(canRemoveArrayElement(values, 1)).toBe(false);
        expect(canRemoveArrayElement(values, 2)).toBe(true);
        expect(removeArrayElement(values, [1], 0)).toEqual([1]);
        expect(canRemoveArrayElement(boosted, 1)).toBe(true);
    });
});

describe('rowLayout', () => {
    it('lays out rules as selectors over a PvE/PvP matrix from metadata alone', () => {
        for (const spec of [overrideRuleSpec, superOverrideRuleSpec]) {
            const layout = rowLayout(spec);
            expect(layout.selectors.map((cell) => cell.path)).toEqual([
                'Match.Ability',
                'Match.Subclass',
                'Match.Super',
                'Match.Equipped',
                'Match.NotEquipped',
            ]);
            expect(layout.selectors.every((cell) => cell.parent?.key === 'Match')).toBe(true);
            expect(layout.matrix?.columns.map((column) => column.key)).toEqual([
                'CooldownOverride',
                'Scalar',
                ...(spec === overrideRuleSpec
                    ? ['ChunkEnergyOverride', 'FlatRegenBonus', 'ScaledRegenBonus']
                    : ['ActiveRegenOverride', 'EnergyGainMultiplier']),
            ]);
            expect(layout.matrix?.rows.map((row) => row.key)).toEqual(['pve', 'pvp']);
            expect(layout.lines.map((line) => line.path)).toEqual(
                spec === overrideRuleSpec ? ['ExtraCharges'] : [],
            );
        }
    });
    it('leaves unset rare fields out of a row until they are asked for', () => {
        const layout = rowLayout(overrideRuleSpec);
        const paths = (row: Record<string, unknown>, show = (_: string) => false) => {
            const part = visibleLayout(layout, row, show);
            return [
                ...part.selectors.map((cell) => cell.path),
                ...(part.matrix?.columns ?? []).map((column) => column.key),
                ...part.lines.map((line) => line.path),
            ];
        };
        const common = [
            'Match.Ability',
            'Match.Subclass',
            'Match.Super',
            'CooldownOverride',
            'Scalar',
            'ChunkEnergyOverride',
        ];
        expect(hasRareFields(layout)).toBe(true);
        expect(hasRareFields(rowLayout(movementEffectSpec))).toBe(false);
        expect(paths({ Match: { Ability: 1 }, Scalar: { pve: 1 } })).toEqual(common);
        // A value always shows its field, and only its own.
        expect(paths({ Match: { NotEquipped: 5 }, FlatRegenBonus: { pve: 0.2 } })).toEqual([
            ...common.slice(0, 3),
            'Match.NotEquipped',
            ...common.slice(3),
            'FlatRegenBonus',
        ]);
        expect(paths({ Match: {} }, (path) => path === 'ExtraCharges')).toEqual([
            ...common,
            'ExtraCharges',
        ]);
        expect(paths({ Match: {} }, () => true)).toHaveLength(11);
    });
    it('lays out movement effects as selectors with value lines and boosted values under them', () => {
        const layout = rowLayout(movementEffectSpec);
        expect(layout.selectors.map((cell) => cell.path)).toEqual(['Type', 'Posture']);
        expect(layout.matrix).toBeUndefined();
        expect(layout.lines.map((line) => [line.path, line.source])).toEqual([
            ['Values', undefined],
            ['BoostedValues', 'Values'],
        ]);
    });
    it('reads nested row paths', () => {
        expect(readPath({ Match: { Ability: 3 } }, 'Match.Ability')).toBe(3);
        expect(readPath({ Match: 3 }, 'Match.Ability')).toBeUndefined();
    });
});

describe('selector sources', () => {
    const match = overrideRuleSpec.fields.find((field) => field.key === 'Match')!.entity!;
    const field = (key: string) => match.fields.find((item) => item.key === key)!;
    const abilities = [{ Hash: 1, Name: 'Towering Barricade' }, { Hash: 'bad' }];
    const supers = [{ Hash: 7, Name: 'Nova Bomb' }];
    it('offers only this stat abilities, registered Supers, or the fixed subclasses', () => {
        expect(selectorOptions(field('Ability'), abilities, supers)).toEqual([
            { hash: 1, name: 'Towering Barricade' },
        ]);
        expect(selectorOptions(field('Super'), abilities, supers)).toEqual([
            { hash: 7, name: 'Nova Bomb' },
        ]);
        expect(selectorOptions(field('Subclass'), abilities, supers)).toBe(subclassOptions);
        expect(subclassOptions).toHaveLength(18);
        const overrides = [{ Hash: 9, Name: 'Arbor Warden' }];
        for (const key of ['Equipped', 'NotEquipped']) {
            expect(selectorOptions(field(key), abilities, supers, overrides)).toEqual([
                { hash: 9, name: 'Arbor Warden' },
            ]);
            expect(selectorOptions(field(key), abilities, supers)).toEqual([]);
        }
        expect(selectorOptions({ itemRef: 'item' }, abilities, supers)).toBeUndefined();
    });
    it('commits a pasted registered hash and keeps an unregistered one as a draft', () => {
        const options = selectorOptions(field('Ability'), abilities, supers)!;
        expect(resolveSelectorText(options, '1')).toEqual({ kind: 'option', option: options[0] });
        expect(resolveSelectorText(options, '999')).toEqual({ kind: 'draft' });
        expect(resolveSelectorText(options, '  ')).toEqual({ kind: 'any' });
    });
    it('filters by name, note or hash', () => {
        expect(filterSelectorOptions(subclassOptions, 'warlock solar')).toEqual([]);
        expect(filterSelectorOptions(subclassOptions, 'warlock').length).toBe(6);
        expect(filterSelectorOptions(subclassOptions, '2328211300')[0]?.name).toBe('Arc');
    });
    it('derives context selectors from the override rule spec, not from the data', () => {
        const collections = statRegistry.find((spec) => spec.name === 'Class')!.collections;
        expect(contextSelectorFields(collections).map((item) => item.itemRef)).toEqual([
            'subclass',
            'super',
            'override',
        ]);
        expect(contextSelectorFields({ Overrides: overrideSpec }).length).toBe(3);
        expect(contextSelectorFields({})).toEqual([]);
    });
});
