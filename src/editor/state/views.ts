import type { StatSpec } from '../../core';

/**
 * The Movement view (Rules plus Classes and Sources) is recognised by registry metadata: it owns a
 * collection whose entity role is `movementClass`. Never compare stat or collection names.
 */
export const isMovementView = (spec: Pick<StatSpec, 'collections'>): boolean =>
    Object.values(spec.collections).some((entity) => entity.role === 'movementClass');
