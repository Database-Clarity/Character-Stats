import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import movementData from '../../../sources/movement.json';
import {
    movementSpec,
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
        expect(html).toContain('7.00 m/s');
        expect(html).not.toContain('Cap: ');
        expect(html).toContain('Preview class');
        for (const key of ['mobility', 'sprint', 'walk', 'strafe', 'crouch', 'tapJump', 'holdJump'])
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
        expect(html).toContain('7.00 m/s');
        expect(html).toContain('title="ForwardSpeedCap"');
        expect(html).toContain('Capped: Forward');
        expect(html).not.toContain('Cap: none');
        expect(html).not.toContain('Capped: none');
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
        source.Classes.find((entry) => entry.ClassHash === 3655393761)!.BaseMobility = 80;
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
        source.Classes.find((entry) => entry.ClassHash === 3655393761)!.BaseMobility = 50;
        const crouchStrafe = movementSpeed(
            {
                classHash: 3655393761,
                activity: 'PVE',
                direction: 'Strafe',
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
            expect(html).toContain('Move effect 1 down');
            expect(html).toContain('data-field="Effects.0.Values"');
        }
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
        expect(html).toContain('Effects[0].Type');
        expect(html).toContain('Add hidden Mobility stat points');
        expect(html).toContain('aria-invalid="true"');
    });
});
