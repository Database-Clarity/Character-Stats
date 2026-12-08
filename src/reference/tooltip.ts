import {
    activityValue,
    calculateChunkEnergy,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    matchesRule,
    movementJumpHeight,
    movementSpeed,
} from '../core/calc';
import type {
    Ability,
    MovementEffectType,
    MovementPosture,
    Override,
    SuperAbility,
    SuperOverride,
} from '../core/entities';
import { resolveLocale } from '../core/locale';
import { MAX_STAT, fieldValue, locale, movement, stats, type Stat, type StatId } from './data';
import {
    appliedOverrides,
    displayName,
    equippedOverrides,
    loadoutOptions,
    ruleContext,
    selectedAbility,
    sourceName,
    type Loadout,
} from './loadout';

/** `gold` marks an active enhanced value; `off` marks one that does not apply yet. */
export type Tone = 'on' | 'gold' | 'off';
/** `stat` rows hold previous, current, and next stat values; `pair` rows hold two postures. */
export type Layout = 'stat' | 'pair' | 'wide';

export interface Cell {
    text: string;
    tone: Tone;
    /** The unrounded value, when the text rounds it. */
    exact?: string;
    capped?: boolean;
}

export type Line =
    | { kind: 'head'; label: string; hint?: string; tone: Tone; layout: Layout; columns: string[] }
    | {
          kind: 'row';
          label: string;
          hint?: string;
          tag?: string;
          strong?: boolean;
          total?: boolean;
          /** The row belongs to the other activity. */
          muted?: boolean;
          layout: Layout;
          cells: (Cell | null)[];
      }
    | { kind: 'mod'; label: string; plus: boolean; effect?: string; value?: string }
    | { kind: 'note'; text: string; lines: number };

/** Stat values compared side by side: ten points below, the current value, ten points above. */
export type Columns = readonly [number | null, number, number | null];

export interface TooltipModel {
    stat: StatId;
    value: number;
    max: number;
    enhanced: boolean;
    /** Mobility is not shown in game. */
    hidden: boolean;
    columns: Columns;
    lines: Line[];
}

type Unit = 'time' | 'seconds' | 'percent' | 'rate' | 'hp' | 'scalar' | 'speed';
interface Format {
    unit: Unit;
    /** Prefix every value with this sign; the values themselves are magnitudes. */
    sign?: '+' | '−';
    decimals?: number;
}

const maxDecimals: Record<Unit, number> = {
    time: 0,
    seconds: 2,
    percent: 1,
    rate: 1,
    hp: 0,
    scalar: 3,
    speed: 2,
};
const suffix: Record<Unit, string> = {
    time: '',
    seconds: 's',
    percent: '%',
    rate: '%/s',
    hp: ' HP',
    scalar: '',
    speed: '',
};

const trim = (value: number, digits: number) => String(Number(value.toFixed(digits)));

export function formatTime(seconds: number): string {
    const total = Math.round(seconds);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

/** Formats one row's values with a shared number of decimals so its columns line up. */
function formatCells(values: (number | undefined)[], format: Format, tones: Tone[]) {
    const limit = format.decimals ?? maxDecimals[format.unit];
    const digits =
        format.unit === 'speed'
            ? limit
            : Math.max(
                  0,
                  ...values.map((value) =>
                      value === undefined ? 0 : (trim(value, limit).split('.')[1]?.length ?? 0),
                  ),
              );
    return values.map((value, index): Cell | null => {
        if (value === undefined) return null;
        const tone = tones[index]!;
        if (format.unit === 'time') return { text: formatTime(value), tone, exact: value + 's' };
        const prefix = (format.sign ?? '') + (format.unit === 'scalar' ? '×' : '');
        const text = prefix + value.toFixed(digits) + suffix[format.unit];
        return Number(value.toFixed(digits)) === value
            ? { text, tone }
            : { text, tone, exact: prefix + value + suffix[format.unit] };
    });
}

const statCells = (
    columns: Columns,
    at: (statValue: number) => number,
    format: Format,
    tone: (statValue: number) => Tone = () => 'on',
) =>
    formatCells(
        columns.map((column) => (column === null ? undefined : at(column))),
        format,
        columns.map((column) => (column === null ? 'on' : tone(column))),
    );

const constantCells = (value: number, format: Format, tone: Tone = 'on') =>
    formatCells([undefined, value, undefined], format, ['on', tone, 'on']);

/** Enhanced values count from 101. `baseline` rows already show a real value below that. */
const enhancedTone =
    (baseline = false) =>
    (statValue: number): Tone =>
        statValue > 100 ? 'gold' : baseline ? 'on' : 'off';

export function neighborColumns(value: number, max: number): Columns {
    const near = (delta: number) => {
        const next = Math.min(max, Math.max(0, value + delta));
        return next === value ? null : next;
    };
    return [near(-10), value, near(10)];
}

type RowOptions = Omit<Extract<Line, { kind: 'row' }>, 'kind' | 'label' | 'cells' | 'layout'> & {
    layout?: Layout;
};
const row = (label: string, cells: (Cell | null)[], options: RowOptions = {}): Line => ({
    kind: 'row',
    label,
    cells,
    layout: 'stat',
    ...options,
});
const head = (
    label: string,
    options: Partial<Omit<Extract<Line, { kind: 'head' }>, 'kind' | 'label'>> = {},
): Line => ({ kind: 'head', label, tone: 'on', layout: 'stat', columns: [], ...options });
const insightHead = (columns: Columns) =>
    head('Community Insight', {
        columns: columns.map((column) => (column === null ? '' : String(column))),
    });
const enhancedHead = (statValue: number) =>
    head('Enhanced', { hint: '101–200', tone: statValue > 100 ? 'gold' : 'off' });

const activityLabel = { PVE: 'PvE', PVP: 'PvP' } as const;
const time: Format = { unit: 'time' };
const seconds: Format = { unit: 'seconds' };
const scalar: Format = { unit: 'scalar' };
const bonus: Format = { unit: 'percent', sign: '+' };

function healthLines(loadout: Loadout, columns: Columns): Line[] {
    const pve = loadout.activity === 'PVE';
    const health = (key: string) => (statValue: number) => fieldValue('Health', key, statValue);
    // The enhanced curves start from the base value, which applies through 100.
    const fromBase = (key: string) => (statValue: number) =>
        fieldValue('Health', statValue > 100 ? key : 'Base' + key, statValue);
    const healthHP = fieldValue('Health', pve ? 'PVEHealthHP' : 'PVPHealthHP', 0);
    const shieldHP = fieldValue('Health', 'BaseShieldHP', 0);
    const hp: Format = { unit: 'hp' };
    return [
        insightHead(columns),
        row('Orb heal', statCells(columns, health('OrbOfPowerHealthRestore'), hp), {
            hint: 'over 1.5s',
        }),
        row(
            'Flinch resistance',
            statCells(columns, health('FlinchResistance'), { unit: 'percent' }),
            { hint: 'while ADS' },
        ),
        enhancedHead(loadout.points.Health),
        row(
            'Shield recharge delay',
            statCells(columns, fromBase('ShieldRechargeDelay'), seconds, enhancedTone(true)),
        ),
        row(
            'Shield recharge rate',
            statCells(
                columns,
                fromBase('ShieldRechargeSpeed'),
                { unit: 'rate' },
                enhancedTone(true),
            ),
        ),
        row(
            'Bonus shield',
            statCells(columns, health('PVEBonusShieldHP'), { ...hp, sign: '+' }, enhancedTone()),
            { tag: 'PvE', muted: !pve },
        ),
        head('Baseline', { hint: 'not stat-scaled' }),
        row('Health', constantCells(healthHP, hp), { tag: activityLabel[loadout.activity] }),
        row('Health regen delay', constantCells(health('HealthRegenDelay')(0), seconds)),
        row('Health regen rate', constantCells(health('HealthRegenSpeed')(0), { unit: 'rate' })),
        row(
            'Health DR',
            constantCells(health('PVEDamageResistance')(0), { unit: 'percent', decimals: 2 }),
            { tag: 'PvE', muted: !pve },
        ),
        row('Shield', constantCells(shieldHP, hp)),
        row(
            'Total HP',
            statCells(
                columns,
                (statValue) =>
                    healthHP + shieldHP + (pve ? health('PVEBonusShieldHP')(statValue) : 0),
                hp,
            ),
            { total: true },
        ),
    ];
}

/** What one equipped override does to this ability in the current activity. */
function overrideEffects(
    override: Override | SuperOverride,
    ability: Ability | SuperAbility,
    loadout: Loadout,
) {
    const context = ruleContext(loadout);
    const cooldown: string[] = [];
    let base: number | undefined;
    let scale: number | undefined;
    let chunk: number | undefined;
    let regen: number | undefined;
    for (const rule of override.Rules) {
        if (!matchesRule(rule.Match, ability, context)) continue;
        base = activityValue(rule.CooldownOverride, loadout.activity) ?? base;
        const factor = activityValue(rule.Scalar, loadout.activity);
        if (factor !== undefined) scale = (scale ?? 1) * factor;
        if ('ChunkEnergyOverride' in rule)
            chunk = activityValue(rule.ChunkEnergyOverride, loadout.activity) ?? chunk;
        if ('ActiveRegenOverride' in rule)
            regen = activityValue(rule.ActiveRegenOverride, loadout.activity) ?? regen;
    }
    if (base !== undefined) cooldown.push('base ' + formatTime(base));
    if (scale !== undefined) cooldown.push('cooldown ×' + trim(scale, 3));
    return {
        cooldown,
        chunk: chunk === undefined ? [] : ['chunk ×' + trim(chunk, 3)],
        regen: regen === undefined ? [] : ['base ×' + trim(regen, 3)],
    };
}

const mod = (override: Override | SuperOverride, effects: string[]): Line => ({
    kind: 'mod',
    plus: true,
    label: displayName(override.Name),
    effect: effects.join(' · '),
});

// The Grenade locale text holds the only published figure for Grapple's boss-melee bonus.
const grappleCap = /Grapple melee caps at (\+?[\d.]+%)/.exec(
    resolveLocale(locale, 'Grenade.EnhancedStatTooltip') ?? '',
)?.[1];

const damageFields = {
    Melee: 'MeleeDamageIncrease',
    Grenade: 'GrenadeDamageIncrease',
    Class: 'ClassAbilityDamageIncrease',
} as const;

function abilityLines(
    loadout: Loadout,
    stat: 'Melee' | 'Grenade' | 'Class',
    columns: Columns,
): Line[] {
    const { source } = stats[stat];
    const { activity } = loadout;
    const pve = activity === 'PVE';
    const points = loadout.points[stat];
    const ability = selectedAbility(loadout, stat) as Ability;
    const options = loadoutOptions(loadout);
    const cooldown = (statValue: number) =>
        loadoutCooldown(source, ability, statValue, options).cooldown;
    const gain = (statValue: number) => fieldValue(stat, 'EnergyGainScalar', statValue);
    const chunk = calculateChunkEnergy(
        ability,
        equippedOverrides(loadout, stat),
        activity,
        ruleContext(loadout),
    );
    const charges = ability.ChargeBasedScaling ?? [];
    const tag = activityLabel[activity];
    const lines: Line[] = [
        insightHead(columns),
        row(displayName(ability.Name), statCells(columns, cooldown, time), {
            strong: true,
            hint: charges.length ? '0 stored' : 'cooldown',
        }),
        ...appliedOverrides(loadout, stat).map((override) => {
            const effects = overrideEffects(override, ability, loadout);
            return mod(override, [...effects.cooldown, ...effects.chunk]);
        }),
        ...charges.slice(1).map((rate, index) =>
            row(
                index + 1 + (index ? ' charges stored' : ' charge stored'),
                statCells(columns, (statValue) => cooldown(statValue) / rate, time),
                { hint: rate === 1 ? 'same rate' : '+' + trim((rate - 1) * 100, 1) + '% rate' },
            ),
        ),
        row(
            'Chunk energy',
            statCells(columns, (statValue) => chunk * gain(statValue), scalar),
            { hint: '×' + trim(chunk, 3) + ' base' },
        ),
        row('Energy gain', statCells(columns, gain, scalar), { hint: 'external sources' }),
        enhancedHead(points),
    ];
    if (stat === 'Class') {
        lines.push(
            row(
                'Overshield',
                statCells(
                    columns,
                    (statValue) => fieldValue(stat, activity + 'OvershieldHP', statValue),
                    { unit: 'hp', sign: '+' },
                    enhancedTone(),
                ),
                { hint: 'on cast', tag },
            ),
            row(
                'Overshield DR',
                constantCells(
                    fieldValue(stat, activity + 'OvershieldDamageResistance', 0),
                    { unit: 'percent' },
                    enhancedTone()(points),
                ),
                { tag },
            ),
        );
    }
    lines.push(
        row(
            stat === 'Class' ? 'Class ability damage' : stat + ' damage',
            statCells(
                columns,
                (statValue) => fieldValue(stat, activity + damageFields[stat], statValue),
                bonus,
                enhancedTone(),
            ),
            { tag },
        ),
    );
    if (stat === 'Grenade' && grappleCap && displayName(ability.Name) === 'Grapple') {
        lines.push(
            row(
                'Grapple melee vs bosses',
                [{ text: 'up to ' + grappleCap, tone: enhancedTone()(points) }],
                { layout: 'wide', muted: !pve },
            ),
        );
    }
    return lines;
}

function superLines(loadout: Loadout, columns: Columns): Line[] {
    const { source } = stats.Super;
    const { activity } = loadout;
    const pvp = activity === 'PVP';
    const points = loadout.points.Super;
    const ability = selectedAbility(loadout, 'Super') as SuperAbility;
    const options = loadoutOptions(loadout);
    const applied = appliedOverrides(loadout, 'Super').map((override) => ({
        override,
        effects: overrideEffects(override, ability, loadout),
    }));
    const tag = activityLabel[activity];
    const lines: Line[] = [
        insightHead(columns),
        // The Super stat does not change passive cooldown, so there is nothing to compare.
        row(
            displayName(ability.Name),
            constantCells(loadoutCooldown(source, ability, points, options).cooldown, time),
            { strong: true, hint: 'cooldown' },
        ),
        ...applied
            .filter(({ effects }) => effects.cooldown.length)
            .map(({ override, effects }) => mod(override, effects.cooldown)),
        row(
            'Active regen',
            statCells(
                columns,
                (statValue) => loadoutActiveRegen(source, ability, statValue, options),
                scalar,
            ),
            { hint: '×' + trim(activityValue(ability.ActiveRegenScalar, activity), 3) + ' base' },
        ),
        ...applied
            .filter(({ effects }) => effects.regen.length)
            .map(({ override, effects }) => mod(override, effects.regen)),
        row(
            'Energy gain',
            statCells(
                columns,
                (statValue) =>
                    fieldValue('Super', (pvp ? 'PVP' : '') + 'EnergyGainScalar', statValue),
                scalar,
            ),
            { hint: 'orbs, damage, perks', tag },
        ),
        enhancedHead(points),
        row(
            'Super damage',
            statCells(
                columns,
                (statValue) =>
                    fieldValue('Super', (pvp ? 'PVP' : '') + 'SuperDamageIncrease', statValue),
                bonus,
                enhancedTone(),
            ),
            { tag },
        ),
    ];
    if (ability.BaseDuration !== undefined) {
        lines.push(
            row(
                'Duration',
                statCells(
                    columns,
                    (statValue) => effectiveSuperDuration(source, ability, statValue)!,
                    seconds,
                    enhancedTone(true),
                ),
                { hint: 'base ' + ability.BaseDuration + 's' },
            ),
        );
        // Everything after the templated first sentence is the caveat about the damage bonus.
        const caveat = resolveLocale(locale, ability.EnhancedDurationTooltip ?? '')
            ?.split('. ')
            .slice(1)
            .join('. ');
        if (caveat && !caveat.includes('{{')) lines.push({ kind: 'note', text: caveat, lines: 2 });
    }
    return lines;
}

function weaponsLines(loadout: Loadout, columns: Columns): Line[] {
    const pve = loadout.activity === 'PVE';
    const weapons = (key: string) => (statValue: number) => fieldValue('Weapons', key, statValue);
    const reduction: Format = { unit: 'percent', sign: '−' };
    return [
        insightHead(columns),
        row('Reload duration', statCells(columns, weapons('ReloadSpeed'), reduction)),
        row('Handling duration', statCells(columns, weapons('Handling'), reduction)),
        row(
            'Damage vs Minors/Elites',
            statCells(columns, weapons('NonBossDamageIncrease'), bonus),
            { muted: !pve },
        ),
        enhancedHead(loadout.points.Weapons),
        row(
            'Primary/Special vs bosses',
            statCells(columns, weapons('SpecialDamageIncrease'), bonus, enhancedTone()),
            { muted: !pve },
        ),
        row(
            'Power vs bosses',
            statCells(columns, weapons('PowerDamageIncrease'), bonus, enhancedTone()),
            { muted: !pve },
        ),
        row(
            'Damage vs Guardians',
            statCells(columns, weapons('PVPDamageIncrease'), bonus, enhancedTone()),
            { muted: pve },
        ),
        row(
            'Bonus ammo brick chance',
            statCells(
                columns,
                weapons('LargeAmmoBrickChance'),
                { unit: 'percent' },
                enhancedTone(),
            ),
        ),
    ];
}

const effectScope: Record<Exclude<MovementEffectType, 'Mobility' | 'SprintBoost'>, string> = {
    ForwardMultiplier: 'forward',
    LongitudinalMultiplier: 'fwd/back',
    SidewaysMultiplier: 'sideways',
    SprintMultiplier: 'sprint',
    StrafeMultiplier: 'strafe',
    CrouchMultiplier: 'crouch',
    GroundedMultiplier: 'grounded',
    JumpHeightMultiplier: 'jump',
    StrafeAdditive: 'strafe',
    CrouchAdditive: 'crouch',
};

/** A short label for one non-Mobility effect, or nothing when the value changes nothing. */
function effectText(
    type: Exclude<MovementEffectType, 'Mobility'>,
    value: number,
    posture?: MovementPosture,
): string | undefined {
    if (type === 'SprintBoost') return 'sprint ≥' + value;
    const additive = type === 'StrafeAdditive' || type === 'CrouchAdditive';
    if (value === (additive ? 0 : 1)) return undefined;
    const amount = additive ? (value > 0 ? '+' : '−') + Math.abs(value) : '×' + trim(value, 3);
    return amount + ' ' + (posture ? posture.toLowerCase() + ' ' : '') + effectScope[type];
}

/** Active movement sources with their Mobility and the other effects they bring. */
export function mobilitySources(loadout: Loadout) {
    return loadout.movement.flatMap((active) => {
        const entry = movement.Sources.find(({ Hash }) => Hash === active.hash)!;
        const { RequiredPieces } = entry;
        if (RequiredPieces !== undefined && (active.equippedPieces ?? 0) < RequiredPieces)
            return [];
        const boosted = Boolean(active.boosted && entry.BoostRequiresAll?.length);
        // A source stacks as far as its longest effect list; stacks beyond that change nothing.
        const stacks = Math.min(
            active.stacks ?? 1,
            Math.max(...entry.Effects.map(({ Values }) => Values.length)),
        );
        let mobility = 0;
        const effects: string[] = [];
        for (const effect of entry.Effects) {
            const values = boosted ? (effect.BoostedValues ?? effect.Values) : effect.Values;
            const value = values[Math.min(stacks, values.length) - 1]!;
            if (effect.Type === 'Mobility') {
                mobility += value;
                continue;
            }
            const text = effectText(effect.Type, value, effect.Posture);
            if (text) effects.push(text);
        }
        const label =
            sourceName(entry.Name).name +
            (stacks > 1 ? ' ×' + stacks : '') +
            (RequiredPieces === undefined ? '' : ' ' + RequiredPieces + 'pc');
        return [{ label, mobility, effects }];
    });
}

function mobilityModel(loadout: Loadout): TooltipModel {
    const { activity } = loadout;
    const { Rules } = movement;
    const character = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
    const input = { classHash: character.ClassHash, activity, sources: loadout.movement };
    const jump = movementJumpHeight(input, movement);
    const base = activityValue(character.BaseMobility, activity);
    const sources = mobilitySources(loadout);
    const uncapped = sources.reduce((total, { mobility }) => total + mobility, base);
    const speed = (
        direction: 'Forward' | 'Backward' | 'Sideways',
        posture: MovementPosture,
        sprint = false,
    ): Cell => {
        const result = movementSpeed({ ...input, direction, posture, sprint }, movement);
        return {
            text: result.speed.toFixed(2),
            tone: 'on',
            ...(result.cappedBy ? { capped: true } : {}),
        };
    };
    const meters = (value: number) => value.toFixed(2);
    const wide = (text: string): Cell[] => [{ text, tone: 'on' }];
    const lines: Line[] = [
        head('Community Insight', { layout: 'wide' }),
        {
            kind: 'mod',
            plus: false,
            label: loadout.guardian + ' base',
            // Only classes with a separate PvP baseline need the activity spelled out.
            ...(character.BaseMobility.pvp === undefined
                ? {}
                : { effect: activityLabel[activity] }),
            value: String(base),
        },
        ...sources.map(({ label, mobility, effects }): Line => ({
            kind: 'mod',
            plus: true,
            label,
            effect: effects.join(' · '),
            ...(mobility ? { value: '+' + mobility } : {}),
        })),
        row('Mobility', wide(jump.mobility + ' / ' + Rules.MaxMobility), {
            layout: 'wide',
            total: true,
            ...(uncapped > Rules.MaxMobility ? { hint: uncapped + ' before the cap' } : {}),
        }),
        head('Speed', {
            hint: 'm/s',
            layout: 'pair',
            columns: ['Standing', 'Crouched'],
        }),
        ...(['Forward', 'Backward', 'Sideways'] as const).map((direction) =>
            row(direction, [speed(direction, 'Standing'), speed(direction, 'Crouched')], {
                layout: 'pair',
            }),
        ),
        row('Sprint', [speed('Forward', 'Standing', true), { text: '—', tone: 'off' }], {
            layout: 'pair',
        }),
        head('Ground jump', { hint: 'apex height', layout: 'wide' }),
        row('Tap', wide(meters(jump.tap) + ' m'), { layout: 'wide' }),
        row('Hold', wide(meters(jump.holdMin) + '–' + meters(jump.holdMax) + ' m'), {
            layout: 'wide',
            hint: '30 FPS to uncapped',
        }),
    ];
    return {
        stat: 'Mobility',
        value: jump.mobility,
        max: Rules.MaxMobility,
        enhanced: false,
        hidden: true,
        columns: [null, jump.mobility, null],
        lines,
    };
}

function armorLines(loadout: Loadout, stat: Stat, columns: Columns): Line[] {
    switch (stat) {
        case 'Health':
            return healthLines(loadout, columns);
        case 'Super':
            return superLines(loadout, columns);
        case 'Weapons':
            return weaponsLines(loadout, columns);
        default:
            return abilityLines(loadout, stat, columns);
    }
}

/** Everything one stat does for this loadout, as the lines of a single compact tooltip. */
export function buildTooltip(loadout: Loadout, stat: StatId): TooltipModel {
    if (stat === 'Mobility') return mobilityModel(loadout);
    const value = loadout.points[stat];
    const columns = neighborColumns(value, MAX_STAT);
    return {
        stat,
        value,
        max: MAX_STAT,
        enhanced: value > 100,
        hidden: false,
        columns,
        lines: armorLines(loadout, stat, columns),
    };
}

/** Text lines a tooltip occupies. Every line has the same height, so this fixes its size. */
export const lineCount = (model: TooltipModel) =>
    model.lines.reduce((total, line) => total + (line.kind === 'note' ? line.lines : 1), 0);

/**
 * The tallest tooltip each stat can produce for any loadout. The grid reserves this much room
 * so that changing the loadout never moves a neighboring tooltip.
 */
export const RESERVED_LINES: Record<StatId, number> = {
    Health: 14,
    Melee: 9,
    Grenade: 8,
    Super: 9,
    Class: 12,
    Weapons: 9,
    Mobility: 16,
};
