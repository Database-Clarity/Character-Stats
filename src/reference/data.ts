import healthData from '../../sources/stats/health.json';
import meleeData from '../../sources/stats/melee.json';
import grenadeData from '../../sources/stats/grenade.json';
import superData from '../../sources/stats/super.json';
import classData from '../../sources/stats/class.json';
import weaponsData from '../../sources/stats/weapons.json';
import movementData from '../../sources/movement.json';
import english from '../../locale/en.json';
import defaultLayoutData from './layout.json';
import mobilityIcon from '../editor/assets/mobility.png';
import type { MovementSource, StatSource } from '../core/sources';
import type { Ability, SuperAbility } from '../core/entities';
import { evaluateCurve, type Curve } from '../core/curves';
import {
    classSpec,
    grenadeSpec,
    healthSpec,
    meleeSpec,
    superSpec,
    weaponsSpec,
} from '../core/stats';

export const stats = {
    Health: { source: healthData as unknown as StatSource, spec: healthSpec },
    Melee: { source: meleeData as unknown as StatSource, spec: meleeSpec },
    Grenade: { source: grenadeData as unknown as StatSource, spec: grenadeSpec },
    Super: { source: superData as unknown as StatSource, spec: superSpec },
    Class: { source: classData as unknown as StatSource, spec: classSpec },
    Weapons: { source: weaponsData as unknown as StatSource, spec: weaponsSpec },
};

/** The six armor stats, in the order the game lists them. */
export type Stat = keyof typeof stats;
export const statNames = Object.keys(stats) as Stat[];
/** The armor stats plus the hidden Mobility stat that movement sources feed. */
export type StatId = Stat | 'Mobility';
export const statIds: readonly StatId[] = [...statNames, 'Mobility'];
export const MAX_STAT = 200;

export const abilityStats = ['Melee', 'Grenade', 'Super', 'Class'] as const;
export type AbilityStat = (typeof abilityStats)[number];
export const abilities = {
    Melee: stats.Melee.source.Abilities as Ability[],
    Grenade: stats.Grenade.source.Abilities as Ability[],
    Super: stats.Super.source.Abilities as SuperAbility[],
    Class: stats.Class.source.Abilities as Ability[],
};

export const movement = movementData as unknown as MovementSource;
export const locale = english;
export const defaultLayout = defaultLayoutData as {
    lines: Record<
        string,
        { label?: string; hint?: string; text?: string; columns?: string[]; hidden?: boolean }
    >;
    order: Partial<Record<StatId, string[]>>;
};

const bungieIcon = (id: string) =>
    'https://www.bungie.net/common/destiny2_content/icons/' + id + '.png';
/** Armor 3.0 stat icons from Bungie's static CDN. Mobility has no in-game icon. */
export const statIcons: Record<StatId, string> = {
    Health: bungieIcon('717b8b218cc14325a54869bef21d2964'),
    Melee: bungieIcon('fa534aca76d7f2d7e7b4ba4df4271b42'),
    Grenade: bungieIcon('065cdaabef560e5808e821cefaeaa22c'),
    Super: bungieIcon('585ae4ede9c3da96b34086fccccdc8cd'),
    Class: bungieIcon('7eb845acb5b3a4a9b7e0b2f05f5c43f1'),
    Weapons: bungieIcon('bc69675acdae9e6b9a68a02fb4d62e07'),
    Mobility: mobilityIcon,
};

/** Reads a numeric stat field, sampling curves at the stat value clamped to their own domain. */
export function fieldValue(stat: Stat, key: string, statValue: number): number {
    const { source, spec } = stats[stat];
    const data = source.Fields[key];
    if (typeof data === 'number') return data;
    const domain = spec.fields.find((field) => field.key === key)?.domain;
    if (!domain || data === undefined) throw new Error('Missing numeric field ' + stat + '.' + key);
    const x = Math.min(domain[1], Math.max(domain[0], Math.trunc(statValue)));
    return evaluateCurve(data as Curve, x, domain);
}
