import { objectField } from '../fields/builders';
import {
    movementClassSpec,
    movementRulesSpec,
    movementSourceSpec,
    variableEffectSpec,
} from '../entities';

export const movementSpec = {
    name: 'Movement',
    fields: [
        objectField('Rules', movementRulesSpec, {
            label: 'Rules',
            help: 'Movement rules shared by every class: walk speed and jump heights by Mobility stat, state multipliers and speed caps.',
            description: 'Shared movement curves, state multipliers, and caps.',
        }),
    ],
    collections: {
        Classes: movementClassSpec,
        Sources: movementSourceSpec,
        VariableEffects: variableEffectSpec,
    },
    localeKeys: [
        'Overview',
        'WalkSpeed',
        'StrafeSpeed',
        'CrouchSpeed',
        'SprintSpeed',
        'TapJumpHeight',
        'HoldJumpHeight',
    ],
};
