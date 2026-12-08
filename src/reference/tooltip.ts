import {
    activityValue,
    calculateChunkEnergy,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    matchesRule,
    movementJumpHeight,
    movementSpeed,
    type ActivityMode,
} from '../core/calc';
import type {
    Ability,
    MovementEffectType,
    Override,
    SuperAbility,
    SuperOverride,
} from '../core/entities';
import { cleanNumber, formatDecimal, formatMovementSpeed, trimDecimal } from '../core/format';
import { resolveLocale } from '../core/locale';
import { isSubclassHash } from '../core/subclasses';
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

/** `gold` marks an active enhanced value; `off` marks one that does not apply at this stat. */
export type Tone = 'on' | 'gold' | 'off';
/** `stat` rows hold previous, current, and next stat values; `pair` rows hold two postures. */
export type Layout = 'stat' | 'pair' | 'wide';

export interface Cell {
    text: string;
    tone: Tone;
    /** The unrounded value, when the text rounds it. A desktop extra: it never carries meaning. */
    exact?: string;
    capped?: boolean;
    /** A neighbor equal to the current value. Shown as a dash so that real changes stand out. */
    same?: boolean;
}

export type Line =
    | { kind: 'head'; label: string; hint?: string; tone: Tone; layout: Layout; columns: string[] }
    | {
          kind: 'row';
          label: string;
          hint?: string;
          /** The activity this row's value is for. */
          tag?: string;
          strong?: boolean;
          total?: boolean;
          /** Part of the group named by the row above it. */
          indent?: boolean;
          /** The row belongs to the other activity: shown, dimmed, and never gold. */
          muted?: boolean;
          layout: Layout;
          cells: (Cell | null)[];
      }
    | {
          kind: 'mod';
          label: string;
          plus: boolean;
          effect?: string;
          value?: string;
          /** An equipped override that changes nothing in this activity. */
          muted?: boolean;
      }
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
    /** The equipped ability, shown under the stat name. */
    subtitle?: string;
    columns: Columns;
    lines: Line[];
}

type Unit = 'time' | 'seconds' | 'percent' | 'rate' | 'hp' | 'scalar';
interface Format {
    unit: Unit;
    /** Prefix every value with this sign; the values themselves are magnitudes. */
    sign?: '+' | '−';
    /** Fixed decimals. Without it, a row uses as many as its field ever needs (see fieldDigits). */
    decimals?: number;
    /** Identifies the function a row samples, so its precision is worked out once. */
    field?: string;
}

const maxDecimals: Record<Unit, number> = {
    time: 0,
    seconds: 2,
    percent: 1,
    rate: 1,
    hp: 0,
    scalar: 3,
};
const suffix: Record<Unit, string> = {
    time: '',
    seconds: 's',
    percent: '%',
    rate: '%/s',
    hp: ' HP',
    scalar: '',
};

const trim = trimDecimal;
const activityLabel = { PVE: 'PvE', PVP: 'PvP' } as const satisfies Record<ActivityMode, string>;

export function formatTime(seconds: number): string {
    const total = Math.round(seconds);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

const decimalsOf = (value: number, limit: number) => trim(value, limit).split('.')[1]?.length ?? 0;

const digitCache = new Map<string, number>();
/**
 * The decimals a row needs anywhere from 0 to 200, so a value keeps its precision (and nearly its
 * width) while the stat is scrubbed: `5.30s` stays `5.30s` instead of turning into `5.3s`.
 */
function fieldDigits(at: (statValue: number) => number, format: Format) {
    const limit = maxDecimals[format.unit];
    const key = format.field && format.field + '|' + format.unit;
    const cached = key ? digitCache.get(key) : undefined;
    if (cached !== undefined) return cached;
    let digits = 0;
    for (let statValue = 0; statValue <= MAX_STAT && digits < limit; statValue++) {
        digits = Math.max(digits, decimalsOf(at(statValue), limit));
    }
    if (key) digitCache.set(key, digits);
    return digits;
}

function formatValue(value: number, format: Format, digits: number, tone: Tone): Cell {
    if (format.unit === 'time')
        return { text: formatTime(value), tone, exact: cleanNumber(value) + 's' };
    const prefix = (format.sign ?? '') + (format.unit === 'scalar' ? '×' : '');
    const shown = formatDecimal(value, digits);
    const text = prefix + shown + suffix[format.unit];
    // Trailing zeros are precision, not rounding: 5.30s is exact for 5.3.
    if (Number(shown) === cleanNumber(value)) return { text, tone };
    return { text, tone, exact: prefix + cleanNumber(value) + suffix[format.unit] };
}

/** Marks neighbors that match the current value, when every shown neighbor does. */
function markSame(cells: (Cell | null)[]): (Cell | null)[] {
    const [prev, now, next] = cells;
    const neighbors = [prev, next].filter((cell): cell is Cell => cell !== null);
    if (!now || !neighbors.length) return cells;
    const same = neighbors.every(({ text, tone }) => text === now.text && tone === now.tone);
    return same ? cells.map((cell) => (cell && cell !== now ? { ...cell, same } : cell)) : cells;
}

const statCells = (
    columns: Columns,
    at: (statValue: number) => number,
    format: Format,
    tone: (statValue: number) => Tone = () => 'on',
) => {
    const digits = format.decimals ?? (format.unit === 'time' ? 0 : fieldDigits(at, format));
    return markSame(
        columns.map((column) =>
            column === null ? null : formatValue(at(column), format, digits, tone(column)),
        ),
    );
};

const constantCells = (value: number, format: Format, tone: Tone = 'on') => [
    null,
    formatValue(
        value,
        format,
        format.decimals ?? decimalsOf(value, maxDecimals[format.unit]),
        tone,
    ),
    null,
];

const wideCell = (text: string, tone: Tone = 'on'): Cell[] => [{ text, tone }];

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
/** A row. Gold means "active for you now", so a row for the other activity is never gold. */
const row = (label: string, cells: (Cell | null)[], options: RowOptions = {}): Line => ({
    kind: 'row',
    label,
    cells: options.muted
        ? cells.map((cell) => (cell?.tone === 'gold' ? { ...cell, tone: 'off' } : cell))
        : cells,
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

const time: Format = { unit: 'time' };

/** One field of a stat, sampled at a stat value. */
const field = (stat: Stat, key: string) => (statValue: number) => fieldValue(stat, key, statValue);

function healthLines(loadout: Loadout, columns: Columns): Line[] {
    const { activity } = loadout;
    const pve = activity === 'PVE';
    const health = (key: string) => field('Health', key);
    // The enhanced curves start from the base value, which applies through 100.
    const fromBase = (key: string) => (statValue: number) =>
        fieldValue('Health', statValue > 100 ? key : 'Base' + key, statValue);
    const healthHP = fieldValue('Health', pve ? 'PVEHealthHP' : 'PVPHealthHP', 0);
    const shieldHP = fieldValue('Health', 'BaseShieldHP', 0);
    const resistance = health('PVEDamageResistance')(0);
    const regenDelay = health('HealthRegenDelay')(0);
    const regenRate = health('HealthRegenSpeed')(0);
    const bonusShield = health('PVEBonusShieldHP');
    const hp = (key: string): Format => ({ unit: 'hp', field: 'Health.' + key });
    return [
        insightHead(columns),
        row(
            'Orb heal',
            statCells(columns, health('OrbOfPowerHealthRestore'), hp('OrbOfPowerHealthRestore')),
            { hint: 'over 1.5s' },
        ),
        row(
            'Flinch resistance',
            statCells(columns, health('FlinchResistance'), {
                unit: 'percent',
                field: 'Health.FlinchResistance',
            }),
            { hint: 'ADS' },
        ),
        // PvE damage resistance belongs to PvE health, so PvP shows health alone on this line.
        row(
            'Health',
            wideCell(healthHP + ' HP' + (pve ? ' · ' + trim(resistance, 2) + '% DR' : '')),
            { layout: 'wide', tag: activityLabel[activity] },
        ),
        row(
            'Health regen',
            wideCell('after ' + trim(regenDelay, 2) + 's · ' + trim(regenRate, 1) + '%/s'),
            { layout: 'wide' },
        ),
        enhancedHead(loadout.points.Health),
        row(
            'Shield delay',
            statCells(
                columns,
                fromBase('ShieldRechargeDelay'),
                { unit: 'seconds', field: 'Health.ShieldRechargeDelay' },
                enhancedTone(true),
            ),
        ),
        row(
            'Shield regen',
            statCells(
                columns,
                fromBase('ShieldRechargeSpeed'),
                { unit: 'rate', field: 'Health.ShieldRechargeSpeed' },
                enhancedTone(true),
            ),
        ),
        row(
            'Bonus shield',
            statCells(
                columns,
                bonusShield,
                { ...hp('PVEBonusShieldHP'), sign: '+' },
                enhancedTone(),
            ),
            { tag: 'PvE', muted: !pve },
        ),
        row(
            'Total HP',
            statCells(
                columns,
                (statValue) => healthHP + shieldHP + (pve ? bonusShield(statValue) : 0),
                hp('Total.' + activity),
            ),
            { total: true, hint: 'incl. ' + shieldHP + ' shield' },
        ),
    ];
}

const classHashes = new Set(movement.Classes.map(({ ClassHash }) => ClassHash));

/** Names an override the way the deck does, saying when it comes with the class or subclass. */
const overrideLabel = ({ Hash, Name }: Override | SuperOverride) =>
    displayName(Name) +
    (classHashes.has(Hash) ? ' class' : isSubclassHash(Hash) ? ' subclass' : '');

interface OverrideEffect {
    override: Override | SuperOverride;
    cooldown: string[];
    chunk: string[];
    regen: string[];
    /** The override matches this ability's active regen, even if it changes nothing. */
    regenRule: boolean;
}

/**
 * What each applied override does to this ability in the current activity, in the order the core
 * applies them: replacements show the value they replace, and replacements or scalars that
 * change nothing are left out.
 */
function overrideEffects(
    ability: Ability | SuperAbility,
    stat: 'Melee' | 'Grenade' | 'Super' | 'Class',
    loadout: Loadout,
): { effects: OverrideEffect[]; regen: number } {
    const { activity } = loadout;
    const context = ruleContext(loadout);
    let base = activityValue(ability.BaseCooldown, activity);
    let chunk =
        'ChunkEnergyScalar' in ability ? activityValue(ability.ChunkEnergyScalar, activity) : 0;
    let regen =
        'ActiveRegenScalar' in ability ? activityValue(ability.ActiveRegenScalar, activity) : 0;
    const effects = appliedOverrides(loadout, stat).map((override) => {
        const effect: OverrideEffect = {
            override,
            cooldown: [],
            chunk: [],
            regen: [],
            regenRule: false,
        };
        let scale = 1;
        for (const rule of override.Rules) {
            if (!matchesRule(rule.Match, ability, context)) continue;
            const replacement = activityValue(rule.CooldownOverride, activity);
            if (replacement !== undefined && replacement !== base) {
                effect.cooldown = ['base ' + formatTime(base) + ' → ' + formatTime(replacement)];
                base = replacement;
            }
            scale *= activityValue(rule.Scalar, activity) ?? 1;
            const chunkOverride =
                'ChunkEnergyOverride' in rule
                    ? activityValue(rule.ChunkEnergyOverride, activity)
                    : undefined;
            if (chunkOverride !== undefined && chunkOverride !== chunk) {
                effect.chunk = ['chunk ×' + trim(chunkOverride, 3)];
                chunk = chunkOverride;
            }
            const regenOverride =
                'ActiveRegenOverride' in rule
                    ? activityValue(rule.ActiveRegenOverride, activity)
                    : undefined;
            effect.regenRule ||= regenOverride !== undefined;
            if (regenOverride !== undefined && regenOverride !== regen) {
                effect.regen = ['base ×' + trim(regen, 3) + ' → ×' + trim(regenOverride, 3)];
                regen = regenOverride;
            }
        }
        if (scale !== 1) effect.cooldown.push('cooldown ×' + trim(scale, 3));
        return effect;
    });
    // The last replacement wins, as in the core, so `regen` is now the effective base.
    return { effects, regen };
}

const mod = (
    override: Override | SuperOverride,
    effects: string[],
    activity: ActivityMode,
): Line =>
    effects.length
        ? { kind: 'mod', plus: true, label: overrideLabel(override), effect: effects.join(' · ') }
        : {
              kind: 'mod',
              plus: true,
              label: overrideLabel(override),
              effect: 'no change in ' + activityLabel[activity],
              muted: true,
          };

// The Grenade locale text holds the only published figure for Grapple's boss-melee bonus.
const grappleCap = /Grapple melee caps at (\+?[\d.]+%)/.exec(
    resolveLocale(locale, 'Grenade.EnhancedStatTooltip') ?? '',
)?.[1];

const damageRows = {
    Melee: ['Melee damage', 'MeleeDamageIncrease'],
    Grenade: ['Grenade damage', 'GrenadeDamageIncrease'],
    Class: ['Ability damage', 'ClassAbilityDamageIncrease'],
} as const;

/** The cooldown row's hint: how many charges the ability stores, when it stores more than one. */
function chargeHint(charges: readonly number[]) {
    if (charges.length < 2) return undefined;
    return charges.every((rate) => rate === charges[0]) ? charges.length + ' charges' : '0 stored';
}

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
    const gain = field(stat, 'EnergyGainScalar');
    const chunk = calculateChunkEnergy(
        ability,
        equippedOverrides(loadout, stat),
        activity,
        ruleContext(loadout),
    );
    const charges = ability.ChargeBasedScaling ?? [];
    // Charges that recharge at one rate change nothing per stored charge, so the hint covers them.
    const chargeRows = charges.every((rate) => rate === charges[0]) ? [] : charges.slice(1);
    const tag = activityLabel[activity];
    const hint = chargeHint(charges);
    const [damageLabel, damageField] = damageRows[stat];
    const lines: Line[] = [
        insightHead(columns),
        row('Cooldown', statCells(columns, cooldown, time), {
            strong: true,
            ...(hint ? { hint } : {}),
        }),
        ...overrideEffects(ability, stat, loadout).effects.map(({ override, cooldown, chunk }) =>
            mod(override, [...cooldown, ...chunk], activity),
        ),
        ...chargeRows.map((rate, index) =>
            row(
                index + 1 + ' stored',
                statCells(columns, (statValue) => cooldown(statValue) / rate, time),
                { hint: '+' + trim((rate - 1) * 100, 1) + '% rate' },
            ),
        ),
        row(
            'Chunk energy',
            statCells(columns, (statValue) => chunk * gain(statValue), {
                unit: 'scalar',
                field: stat + '.Chunk.' + chunk,
            }),
            { hint: '×' + trim(chunk, 3) + ' base' },
        ),
        row(
            'Energy gain',
            statCells(columns, gain, { unit: 'scalar', field: stat + '.EnergyGainScalar' }),
            { hint: 'external' },
        ),
        enhancedHead(points),
    ];
    if (stat === 'Class') {
        const overshield = activity + 'OvershieldHP';
        lines.push(
            row(
                'Overshield',
                statCells(
                    columns,
                    field(stat, overshield),
                    { unit: 'hp', sign: '+', field: 'Class.' + overshield },
                    enhancedTone(),
                ),
                {
                    tag,
                    hint:
                        trim(fieldValue(stat, activity + 'OvershieldDamageResistance', 0), 2) +
                        '% DR',
                },
            ),
        );
    }
    const damage = activity + damageField;
    lines.push(
        row(
            damageLabel,
            statCells(
                columns,
                field(stat, damage),
                { unit: 'percent', sign: '+', field: stat + '.' + damage },
                enhancedTone(),
            ),
            { tag },
        ),
    );
    if (stat === 'Grenade' && grappleCap && displayName(ability.Name) === 'Grapple') {
        lines.push(
            row(
                'Grapple melee vs bosses',
                wideCell('up to ' + grappleCap, enhancedTone()(points)),
                {
                    layout: 'wide',
                    tag: 'PvE',
                    muted: !pve,
                },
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
    const { effects, regen: regenBase } = overrideEffects(ability, 'Super', loadout);
    // An override that changes nothing sits under the value it would have changed.
    const regenMods = effects.filter(
        ({ cooldown, regen, regenRule }) => regen.length || (regenRule && !cooldown.length),
    );
    const cooldownMods = effects.filter((effect) => !regenMods.includes(effect));
    const tag = activityLabel[activity];
    const gainField = (pvp ? 'PVP' : '') + 'EnergyGainScalar';
    const damageField = (pvp ? 'PVP' : '') + 'SuperDamageIncrease';
    const lines: Line[] = [
        insightHead(columns),
        // The Super stat does not change passive cooldown, so there is nothing to compare.
        row(
            'Cooldown',
            constantCells(loadoutCooldown(source, ability, points, options).cooldown, time),
            { strong: true, hint: 'not stat-scaled' },
        ),
        ...cooldownMods.map(({ override, cooldown }) => mod(override, cooldown, activity)),
        row(
            'Active regen',
            statCells(
                columns,
                (statValue) => loadoutActiveRegen(source, ability, statValue, options),
                { unit: 'scalar', field: 'Super.Regen.' + activity + '.' + regenBase },
            ),
            { hint: '×' + trim(regenBase, 3) + ' base' },
        ),
        ...regenMods.map(({ override, regen }) => mod(override, regen, activity)),
        row(
            'Energy gain',
            statCells(columns, field('Super', gainField), {
                unit: 'scalar',
                field: 'Super.' + gainField,
            }),
            { hint: 'external', tag },
        ),
        enhancedHead(points),
        row(
            'Super damage',
            statCells(
                columns,
                field('Super', damageField),
                { unit: 'percent', sign: '+', field: 'Super.' + damageField },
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
                    { unit: 'seconds', decimals: 1 },
                    enhancedTone(true),
                ),
                { hint: 'base ' + ability.BaseDuration + 's' },
            ),
        );
        const caveat = durationCaveat(ability);
        if (caveat) lines.push({ kind: 'note', text: caveat, lines: 2 });
    }
    return lines;
}

/** Everything after the templated first sentence of a timed Super's duration text. */
export function durationCaveat(ability: SuperAbility): string | undefined {
    const text = resolveLocale(locale, ability.EnhancedDurationTooltip ?? '');
    const caveat = text?.split('. ').slice(1).join('. ');
    return caveat && !caveat.includes('{{') ? caveat : undefined;
}

function weaponsLines(loadout: Loadout, columns: Columns): Line[] {
    const pve = loadout.activity === 'PVE';
    const weapons = (key: string) => field('Weapons', key);
    const percent = (key: string, sign?: '+' | '−'): Format => ({
        unit: 'percent',
        field: 'Weapons.' + key,
        ...(sign ? { sign } : {}),
    });
    const bonus = (key: string, tone?: (statValue: number) => Tone) =>
        statCells(columns, weapons(key), percent(key, '+'), tone);
    return [
        insightHead(columns),
        row(
            'Reload duration',
            statCells(columns, weapons('ReloadSpeed'), percent('ReloadSpeed', '−')),
        ),
        row('Handling duration', statCells(columns, weapons('Handling'), percent('Handling', '−'))),
        row('Minor/Elite damage', bonus('NonBossDamageIncrease'), { tag: 'PvE', muted: !pve }),
        enhancedHead(loadout.points.Weapons),
        // The two boss rows share the group's tag and its activity.
        row('Damage vs bosses', [], {
            layout: 'wide',
            tag: 'PvE',
            muted: !pve,
            hint: 'incl. champions',
        }),
        row('Primary/Special', bonus('SpecialDamageIncrease', enhancedTone()), {
            indent: true,
            muted: !pve,
        }),
        row('Power', bonus('PowerDamageIncrease', enhancedTone()), { indent: true, muted: !pve }),
        row('Guardian damage', bonus('PVPDamageIncrease', enhancedTone()), {
            tag: 'PvP',
            muted: pve,
        }),
        // The data does not scope ammo bricks to an activity, so neither does the tooltip.
        row(
            'Bonus ammo chance',
            statCells(
                columns,
                weapons('LargeAmmoBrickChance'),
                percent('LargeAmmoBrickChance'),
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

const signed = (value: number, decimals: number) =>
    (value < 0 ? '−' : '+') + trim(Math.abs(value), decimals);

/**
 * A short label for one non-Mobility effect, with its unit, or nothing when the value changes
 * nothing. Multipliers read as percentages; the speed table shows which postures they reach.
 */
function effectText(
    type: Exclude<MovementEffectType, 'Mobility'>,
    value: number,
    baseSprint: number,
): string | undefined {
    if (type === 'SprintBoost') {
        return 'sprint ≥' + value + ' m/s' + (value <= baseSprint ? ' (no gain)' : '');
    }
    const additive = type === 'StrafeAdditive' || type === 'CrouchAdditive';
    if (value === (additive ? 0 : 1)) return undefined;
    const amount = additive ? signed(value, 2) + ' m/s' : signed((value - 1) * 100, 2) + '%';
    return amount + ' ' + effectScope[type];
}

/**
 * Exotic names too long to share a 320px modifier line with their effects. The deck still shows
 * the full name.
 */
const modifierLabels: Record<string, string> = { 'Radiant Dance Machines': 'Dance Machines' };

/** Active movement sources with their Mobility and the other effects they bring. */
export function mobilitySources(loadout: Loadout) {
    const character = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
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
            const text = effectText(effect.Type, value, character.BaseSprintSpeed);
            if (text) effects.push(text);
        }
        const name = sourceName(entry.Name).name;
        const label =
            (modifierLabels[name] ?? name) +
            (stacks > 1 ? ' ×' + stacks : '') +
            (RequiredPieces === undefined ? '' : ' ' + RequiredPieces + 'pc') +
            (boosted ? ' (paired)' : '');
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
        posture: 'Standing' | 'Crouched',
        sprint = false,
    ): Cell => {
        const result = movementSpeed({ ...input, direction, posture, sprint }, movement);
        return {
            text: formatMovementSpeed(result.speed),
            tone: 'on',
            ...(result.cappedBy ? { capped: true } : {}),
        };
    };
    const meters = formatMovementSpeed;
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
        row('Mobility', wideCell(jump.mobility + ' / ' + Rules.MaxMobility), {
            layout: 'wide',
            total: true,
            ...(uncapped > Rules.MaxMobility ? { hint: uncapped + ' before the cap' } : {}),
        }),
        head('Speed', { hint: 'm/s', layout: 'pair', columns: ['Standing', 'Crouched'] }),
        ...(['Forward', 'Backward', 'Sideways'] as const).map((direction) =>
            row(direction, [speed(direction, 'Standing'), speed(direction, 'Crouched')], {
                layout: 'pair',
            }),
        ),
        row('Sprint', [speed('Forward', 'Standing', true), { text: 'n/a', tone: 'off' }], {
            layout: 'pair',
        }),
        head('Ground jump', { hint: 'm', layout: 'pair', columns: ['Tap', 'Hold'] }),
        row(
            'Apex',
            [
                { text: meters(jump.tap), tone: 'on' },
                { text: meters(jump.holdMin) + '–' + meters(jump.holdMax), tone: 'on' },
            ],
            { layout: 'pair', hint: 'hold: 30 fps–uncapped' },
        ),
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
    const ability =
        stat === 'Health' || stat === 'Weapons' ? undefined : selectedAbility(loadout, stat);
    return {
        stat,
        value,
        max: MAX_STAT,
        enhanced: value > 100,
        hidden: false,
        ...(ability ? { subtitle: displayName(ability.Name) } : {}),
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
    Health: 10,
    Melee: 9,
    Grenade: 8,
    Super: 9,
    Class: 11,
    Weapons: 10,
    Mobility: 15,
};
