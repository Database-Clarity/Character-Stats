import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import movementData from '../../../sources/movement.json';
import {
    movementSpec,
    overrideSpec,
    movementSourceSpec,
    movementEffectSpec,
    movementSpeed,
    type MovementSource,
} from '../../core';
import { formatMovementSpeed } from './previewData';
import { FieldInput } from './FieldInput';
import { MovementContext } from './MovementContext';

describe('declarative nested field controls', () => {
    it('previews validated working data and blocks invalid movement instead of showing a fallback', () => {
        const html = renderToStaticMarkup(createElement(MovementContext, { value: movementData }));
        // The speed matrix shows m/s once in its header; each cell is the bare value.
        expect(html).toMatch(/data-stat-key="walk"[^>]*><span class="movement-cell-value">7\.00</);
        expect(html).not.toContain('Capped by');
        expect(html).toContain('Preview class');
        for (const key of [
            'mobility',
            'sprint',
            'walk',
            'backward',
            'sideways',
            'crouch',
            'crouchBackward',
            'crouchSideways',
            'tapJump',
            'holdJump',
        ])
            expect(html).toContain(`data-stat-key="${key}"`);
        expect(html).toContain('2.00 m');
        expect(html).toContain('2.61–2.84 m');
        expect(html).toContain('frame rate');
        expect(html).toContain('no sources');
        expect(html).not.toContain('aria-label="Direction"');
        expect(html).not.toContain('aria-label="Posture"');
        const invalid = { ...movementData, Rules: { ...movementData.Rules, StrafeMultiplier: -1 } };
        const error = renderToStaticMarkup(createElement(MovementContext, { value: invalid }));
        expect(error).toContain('Fix Movement validation errors');
        expect(error).not.toContain('5.60');
    });
    it('shows a compact cap label without changing the stat value', () => {
        const capped = {
            ...movementData,
            Rules: { ...movementData.Rules, ForwardSpeedCap: 7 },
        };
        const html = renderToStaticMarkup(createElement(MovementContext, { value: capped }));
        expect(html).toMatch(/data-stat-key="sprint"[^>]*>.*?7\.00 m\/s/);
        // The cap reason is visible text (from a label map), never a title.
        expect(html).toContain('Capped by the forward speed cap: sprint.');
        expect(html).not.toContain('title="ForwardSpeedCap"');
    });
    it('shows readable activation labels for movement sources', () => {
        const html = renderToStaticMarkup(createElement(MovementContext, { value: movementData }));
        expect(html).toContain('While held');
        expect(html).toContain('Always');
        expect(html).not.toContain('>WhileHeld<');
        expect(html).not.toContain('>Conditional<');
    });
    it('formats editor speed previews to two decimal places without rounding the core result', () => {
        const source = structuredClone(movementData) as unknown as MovementSource;
        source.Classes.find((entry) => entry.ClassHash === 3655393761)!.BaseMobility.pve = 50;
        const result = movementSpeed(
            {
                classHash: 3655393761,
                activity: 'PVE',
                direction: 'Forward',
                posture: 'Standing',
                sources: [{ hash: 1458010786 }],
            },
            source,
        );
        expect(result.speed).toBeCloseTo(7.4375, 12);
        expect(formatMovementSpeed(result.speed)).toBe('7.44');
        source.Classes.find((entry) => entry.ClassHash === 3655393761)!.BaseMobility.pve = 20;
        const crouchStrafe = movementSpeed(
            {
                classHash: 3655393761,
                activity: 'PVE',
                direction: 'Sideways',
                posture: 'Crouched',
                sources: [],
            },
            source,
        );
        expect(formatMovementSpeed(crouchStrafe.speed)).toBe('2.81');
        expect(formatMovementSpeed(9)).toBe('9.00');
        expect(result.speed).toBeCloseTo(7.4375, 12);
    });
    it('renders Rules without a manifest or editor context and shows published jump height curves', () => {
        const html = renderToStaticMarkup(
            createElement(FieldInput, {
                spec: movementSpec.fields[0]!,
                value: movementData.Rules,
                saved: movementData.Rules,
                siblings: movementData,
                file: 'sources/movement.json',
                path: 'Rules',
                onChange() {},
            }),
        );
        expect(html).toContain('TapJumpHeight');
        expect(html).toContain('HoldJumpHeightMin');
        expect(html).toContain('HoldJumpHeightMax');
        expect(html).toContain('type="number"');
        expect(html).toContain('data-field="Rules.WalkSpeed"');
        expect(html).not.toContain('Read-only preview');
    });
    it.each([
        {
            spec: movementSourceSpec.fields.find((field) => field.key === 'Effects')!,
            value: movementData.Sources[0]!.Effects,
        },
        {
            spec: movementEffectSpec.fields.find((field) => field.key === 'Type')!,
            value: 'Mobility',
        },
    ])('renders $spec.kind as structured editable controls', ({ spec, value }) => {
        const html = renderToStaticMarkup(
            createElement(FieldInput, {
                spec,
                value,
                saved: value,
                siblings: {},
                file: 'sources/movement.json',
                path: spec.key,
                onChange() {},
            }),
        );
        expect(html).not.toContain('Read-only preview');
        expect(html).toContain('Mobility');
        expect(html).toContain('<select');
        if (spec.kind === 'objectArray') {
            expect(html).toContain('Values stacks 1');
            expect(html).toContain('aria-label="Effect 1 actions"');
            expect(html).toContain('data-field="Effects.0.Values"');
            // BoostedValues is unset: one add action, no Enabled checkbox and no stale [].
            expect(html).toContain('+ Boosted values');
            expect(html).not.toContain('Enabled');
            // Posture is optional with two values: a segmented choice that includes Not set.
            expect(html).toMatch(/role="radiogroup" aria-label="Effect 1 Posture"/);
        }
    });
    it('renders selectors, rule ordering and PvP-only values without the Manifest', () => {
        const spec = overrideSpec.fields.find((field) => field.key === 'Rules')!;
        const html = renderToStaticMarkup(
            createElement(FieldInput, {
                spec,
                value: [{ Match: { Ability: 1, Super: 2 }, ChunkEnergyOverride: { pvp: 0 } }],
                siblings: {},
                abilities: [{ Hash: 1, Name: 'Selected ability' }],
                supers: [{ Hash: 2, Name: 'Selected Super' }],
                file: 'sources/stats/class.json',
                path: 'Rules',
                onChange() {},
            }),
        );
        expect(html).toContain('value="Selected ability"');
        expect(html).toContain('value="Selected Super"');
        // Subclass is a closed selector over the playable subclasses, not a manifest search.
        expect(html).toContain('placeholder="Any subclass"');
        expect(html).not.toContain('Pick subclass');
        expect(html).toContain('aria-label="Rule 1 actions"');
        expect(html).toContain('data-field="Rules.0.ChunkEnergyOverride.pvp"');
        // Zero is stored and shown; the PvE cell of a PvP-only value reads as unset, not "= PvE".
        expect(html).toMatch(/aria-label="Chunk energy override PvP"[^>]+value="0"/);
        expect(html).toMatch(/aria-label="Chunk energy override PvE" placeholder="—"[^>]+value=""/);
        expect(html).not.toContain('Override</label>');
    });
    it('displays nested validation paths and enum descriptions', () => {
        const spec = movementSourceSpec.fields.find((field) => field.key === 'Effects')!;
        const html = renderToStaticMarkup(
            createElement(FieldInput, {
                spec,
                value: [{ Type: 'Invalid', Values: [] }],
                saved: [],
                siblings: {},
                file: 'sources/movement.json',
                path: 'Effects',
                onChange() {},
            }),
        );
        expect(html).toContain('Effect 1 · Effect type: Expected one of');
        expect(html).toContain('Add hidden Mobility stat points');
        expect(html).toContain('aria-invalid="true"');
    });
});
