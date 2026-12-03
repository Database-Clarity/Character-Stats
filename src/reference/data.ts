import healthData from '../../sources/stats/health.json';
import meleeData from '../../sources/stats/melee.json';
import grenadeData from '../../sources/stats/grenade.json';
import superData from '../../sources/stats/super.json';
import classData from '../../sources/stats/class.json';
import weaponsData from '../../sources/stats/weapons.json';
import movementData from '../../sources/movement.json';
import english from '../../locale/en.json';
import type { CharacterStatInfo } from '../../character-stats';
import type { MovementSource, StatSource } from '../core/sources';
import type { Ability, SuperAbility } from '../core/entities';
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

export type Stat = keyof typeof stats;
export const statNames = Object.keys(stats) as Stat[];
export const abilityStats = ['Grenade', 'Melee', 'Class', 'Super'] as const;
export type AbilityStat = (typeof abilityStats)[number];
export const abilities = {
    Grenade: stats.Grenade.source.Abilities as Ability[],
    Melee: stats.Melee.source.Abilities as Ability[],
    Class: stats.Class.source.Abilities as Ability[],
    Super: stats.Super.source.SuperAbilities as SuperAbility[],
};
export const statKey = (stat: Stat) => String(stats[stat].source.Hash) as keyof CharacterStatInfo;
export const movement = movementData as unknown as MovementSource;
export const locale = english;
export const milestones = [0, 70, 100, 150, 200];
