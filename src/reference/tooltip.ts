import {
    activityValue,
    aimingWalkSpeedPenalty,
    calculateChunkEnergy,
    chargeScaling,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    loadoutSuperEnergyGain,
    matchesRule,
    overrideHashes,
    movementJumpHeight,
    movementSpeed,
    movementWeapon,
    type ActivityMode,
    type MovementValueRange,
} from '../core/calc';
import type {
    Ability,
    MovementEffect,
    MovementEffectType,
    Override,
    SuperAbility,
    SuperOverride,
} from '../core/entities';
import { cleanNumber, formatDecimal, formatMovementSpeed, trimDecimal } from '../core/format';
import { formatChargeList, renderTooltip, resolveLocale, type LocaleData } from '../core/locale';
import { isSubclassHash } from '../core/subclasses';
import { MAX_STAT, fieldValue, locale, movement, stats, type Stat, type StatId } from './data';
import type { ValueFormatOverride } from './draft';
import { iconFor, type Icon } from './icons';
import { formatPhrase, scopePhraseKey } from './phrases';
import {
    activities,
    appliedOverrides,
    displayName,
    equippedOverrides,
    equippedWeapons,
    loadoutOptions,
    heldWeapon,
    heldWeaponInput,
    resolveMovement,
    ruleContext,
    selectedAbility,
    type Loadout,
    type ResolvedSource,
    type SourceItem,
} from './loadout';

/** `gold` marks an active enhanced value; `off` marks one not in effect at that stat value. */
export type Tone = 'on' | 'gold' | 'off';
/** `stat` rows hold previous, current, and next stat values; `pair` rows hold two postures. */
export type Layout = 'stat' | 'pair' | 'wide';
/** The badge on a value that holds in one activity. A value without one holds in both. */
export type Activity = 'PvE' | 'PvP';

export interface Cell {
    text: string;
    tone: Tone;
    /** The unrounded value, when the text rounds it. A desktop extra: it never carries meaning. */
    exact?: string;
    capped?: boolean;
    /** A neighbor equal to the current value. Shown as a dash so that real changes stand out. */
    same?: boolean;
}

/** One thing a modifier changes. A tagged effect happens in that activity only. */
export interface Effect {
    text: string;
    tag?: Activity;
}

export type Line =
    | {
          kind: 'head';
          label: string;
          hint?: string;
          tone: Tone;
          layout: Layout;
          columns: string[];
          /** The heading credits Clarity: its icon, then the label, linked to the website. */
          credit?: true;
      }
    | {
          kind: 'row';
          label: string;
          hint?: string;
          /** The activity this row's values are for. An untagged row holds in PvE and in PvP. */
          tag?: Activity;
          /** The PvP half of a pair: the row above has the same label and the PvE values. */
          continued?: boolean;
          strong?: boolean;
          total?: boolean;
          /** Part of the group named by the row above it. */
          indent?: boolean;
          layout: Layout;
          cells: (Cell | null)[];
      }
    | {
          /** An equipped override or movement source, under the value it changes. */
          kind: 'mod';
          /** Every item's name, joined with a plus sign. */
          label: string;
          /** The items behind the modifier, each with its icon. A combo has two. */
          items: SourceItem[];
          /** The perk or set the item carries, and how many copies are stacked. */
          note?: string;
          effects: Effect[];
      }
    | {
          /** The equipped weapons, for switching the readied one from inside the tooltip. */
          kind: 'held';
          label: string;
          options: { hash: number; name: string; icon: Icon; held: boolean }[];
      }
    | { kind: 'note'; text: string };

/** One locale template that contributed to a tooltip's summary text. */
export interface SummaryEntry {
    /** Dot path inside `locale/en.json`, e.g. `Health.BaseStatTooltip`. */
    localeId: string;
    /** Short label shown in WYSIWYG-lite edit mode. */
    label: string;
    /** Raw template string before placeholder substitution. */
    template: string;
    /** Rendered paragraphs for the current loadout. */
    paragraphs: string[];
}

/** Stat values compared side by side: ten points below, the current value, ten points above. */
export type Columns = readonly [number | null, number, number | null];

export interface TooltipModel {
    stat: StatId;
    /** The stat's value. For Mobility, the hidden value in PvE. */
    value: number;
    /** Hidden Mobility in PvP, when the class's PvP baseline makes it differ from `value`. */
    pvpValue?: number;
    max: number;
    enhanced: boolean;
    /** Mobility is not shown in game. */
    hidden: boolean;
    /** The equipped ability, shown under the stat name with its icon. */
    subtitle?: string;
    subtitleIcon?: Icon;
    columns: Columns;
    lines: Line[];
    /**
     * The stat's text from `locale/en.json` with every placeholder filled in for this loadout,
     * one entry per paragraph.
     */
    summary: string[];
    /** Structured locale entries behind `summary`, used by WYSIWYG-lite editing. */
    summaryEntries: SummaryEntry[];
}

export interface TooltipOptions {
    /**
     * Whether the ±10 columns are shown. With them, a stat within ten points of 101 previews its
     * enhanced rows. Defaults to true.
     */
    compare?: boolean;
    /** Live `locale/en.json` object synced from GitHub or local disk; defaults to the bundled copy. */
    baseLocale?: LocaleData;
    /** Uncommitted overrides for `locale/en.json` dot paths while editing. */
    localeOverrides?: Readonly<Record<string, string>>;
    /** Presentation phrase overrides from `src/reference/layout.json`. */
    phrases?: Readonly<Record<string, string>>;
    /** Per-row numeric display format overrides from `src/reference/layout.json`. */
    lineFormats?: Readonly<Record<string, ValueFormatOverride>>;
}

type Unit =
    'time' | 'seconds' | 'percent' | 'rate' | 'hp' | 'scalar' | 'scalarPercent' | 'percentDelta';
interface Format {
    unit: Unit;
    /** Prefix every value with this sign; the values themselves are magnitudes. */
    sign?: '+' | '−';
    /** Fixed decimals. Without it, a row uses as many as its field ever needs (see fieldDigits). */
    decimals?: number;
    /** Identifies the function a row samples, so its precision is worked out once. */
    field?: string;
    prefix?: string;
    suffix?: string;
    /** Explicit sign suppression when overriding a signed row. */
    noSign?: boolean;
}

const maxDecimals: Record<Unit, number> = {
    time: 0,
    seconds: 2,
    percent: 1,
    rate: 1,
    hp: 0,
    scalar: 3,
    scalarPercent: 1,
    percentDelta: 1,
};
const suffix: Record<Unit, string> = {
    time: '',
    seconds: 's',
    percent: '%',
    rate: '%/s',
    hp: ' HP',
    scalar: '',
    scalarPercent: '%',
    percentDelta: '%',
};

const rowKey = (stat: StatId, label: string) =>
    `${stat}.row.${
        label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'item'
    }`;

function mergeFormat(base: Format, override?: ValueFormatOverride): Format {
    if (!override) return base;
    const unit: Unit = override.unit && override.unit !== 'auto' ? override.unit : base.unit;
    const next: Format = {
        unit,
        ...(override.decimals !== undefined
            ? { decimals: override.decimals }
            : base.decimals !== undefined && unit === base.unit
              ? { decimals: base.decimals }
              : {}),
        ...(base.field && unit === base.unit ? { field: base.field } : {}),
        ...(override.prefix !== undefined ? { prefix: override.prefix } : {}),
        ...(override.suffix !== undefined ? { suffix: override.suffix } : {}),
    };
    if (override.sign === 'none') {
        next.noSign = true;
    } else if (override.sign && override.sign !== 'auto') {
        next.sign = override.sign;
    } else if (base.sign && unit === base.unit) {
        next.sign = base.sign;
    }
    return next;
}

function transformNumericValue(value: number, unit: Unit): number {
    if (unit === 'scalarPercent') return value * 100;
    if (unit === 'percentDelta') return (value - 1) * 100;
    return value;
}

const trim = trimDecimal;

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
        digits = Math.max(
            digits,
            decimalsOf(transformNumericValue(at(statValue), format.unit), limit),
        );
    }
    if (key) digitCache.set(key, digits);
    return digits;
}

function formatValue(value: number, format: Format, digits: number, tone: Tone): Cell {
    if (format.unit === 'time') {
        const text = (format.prefix ?? '') + formatTime(value) + (format.suffix ?? '');
        return { text, tone, exact: cleanNumber(value) + 's' };
    }
    const scaled = transformNumericValue(value, format.unit);
    let signPrefix = '';
    if (!format.noSign) {
        if (format.sign) signPrefix = format.sign;
        else if (format.unit === 'percentDelta') signPrefix = scaled < 0 ? '−' : '+';
    }
    const magnitude = format.unit === 'percentDelta' ? Math.abs(scaled) : scaled;
    const unitPrefix = format.unit === 'scalar' ? '×' : '';
    const prefix = (format.prefix ?? '') + signPrefix + unitPrefix;
    const unitSuffix = format.suffix !== undefined ? format.suffix : suffix[format.unit];
    const shown = formatDecimal(magnitude, digits);
    const text = prefix + shown + unitSuffix;
    // Trailing zeros are precision, not rounding: 5.30s is exact for 5.3.
    if (Number(shown) === cleanNumber(magnitude)) return { text, tone };
    return { text, tone, exact: prefix + cleanNumber(magnitude) + unitSuffix };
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

type RowOptions = Omit<
    Extract<Line, { kind: 'row' }>,
    'kind' | 'label' | 'cells' | 'layout' | 'continued'
> & { layout?: Layout; continued?: boolean };
const row = (label: string, cells: (Cell | null)[], options: RowOptions = {}): Line => ({
    kind: 'row',
    label,
    cells,
    layout: 'stat',
    ...options,
});

/** One activity's values for a row, with a hint when the hint depends on the activity too. */
interface Variant {
    cells: (Cell | null)[];
    detail?: string;
}

const sameCells = (a: (Cell | null)[], b: (Cell | null)[]) =>
    a.length === b.length &&
    a.every((cell, index) => {
        const other = b[index];
        return (
            cell?.text === other?.text &&
            cell?.tone === other?.tone &&
            cell?.capped === other?.capped
        );
    });

const hinted = (options: RowOptions, ...parts: (string | undefined)[]): RowOptions => {
    const hint = parts.filter(Boolean).join(' · ');
    return hint ? { ...options, hint } : options;
};

/**
 * One property in both activities. Values that read the same make a single untagged row.
 * Values that differ make a PvE row and a PvP row: both are tagged, both are lit, and the PvP
 * row is `continued` so a UI need not repeat the label.
 */
function byActivity(
    label: string,
    build: (activity: ActivityMode) => Variant,
    { hint, ...options }: RowOptions = {},
): Line[] {
    const [pve, pvp] = activities.map(build) as [Variant, Variant];
    if (sameCells(pve.cells, pvp.cells) && pve.detail === pvp.detail) {
        return [row(label, pve.cells, hinted(options, hint, pve.detail))];
    }
    return [
        row(label, pve.cells, { ...hinted(options, hint, pve.detail), tag: 'PvE' }),
        row(label, pvp.cells, {
            ...hinted(options, pvp.detail === pve.detail ? undefined : pvp.detail),
            tag: 'PvP',
            continued: true,
        }),
    ];
}

const CREDIT = 'Provided by Clarity';

const head = (
    label: string,
    options: Partial<Omit<Extract<Line, { kind: 'head' }>, 'kind' | 'label'>> = {},
): Line => ({ kind: 'head', label, tone: 'on', layout: 'stat', columns: [], ...options });
/** Every tooltip opens with who the data is from, as Clarity's usage policy asks of partners. */
const creditHead = (columns: Columns) =>
    head(CREDIT, {
        credit: true,
        columns: columns.map((column) => (column === null ? '' : String(column))),
    });

/**
 * Whether a stat's enhanced rows are worth a section: the stat is above 100, or the +10 column
 * is shown and reaches 101. Below that every enhanced value would read as zero.
 */
export const showsEnhanced = (statValue: number, compare = true) =>
    statValue > 100 || (compare && statValue + 10 > 100);

interface RenderConfig {
    baseLocale?: LocaleData;
    localeOverrides?: Readonly<Record<string, string>>;
    phrases?: Readonly<Record<string, string>>;
    lineFormats?: Readonly<Record<string, ValueFormatOverride>>;
}

const fmtFor = (stat: StatId, label: string, base: Format, config?: RenderConfig): Format =>
    mergeFormat(base, config?.lineFormats?.[rowKey(stat, label)]);

/** The section's heading. Until the stat itself passes 100, it previews the +10 column. */
const enhancedHead = (statValue: number, phrases?: Readonly<Record<string, string>>) =>
    head(
        'Enhanced',
        statValue > 100
            ? { hint: formatPhrase('hint.enhancedActive', {}, phrases), tone: 'gold' }
            : { hint: formatPhrase('hint.enhancedInactive', {}, phrases), tone: 'off' },
    );

const time: Format = { unit: 'time' };

/** One field of a stat, sampled at a stat value. */
const field = (stat: Stat, key: string) => (statValue: number) => fieldValue(stat, key, statValue);

function healthLines(
    loadout: Loadout,
    columns: Columns,
    enhanced: boolean,
    config?: RenderConfig,
): Line[] {
    const phrases = config?.phrases;
    const health = (key: string) => field('Health', key);
    // The enhanced curves start from the base value, which applies through 100.
    const fromBase = (key: string) => (statValue: number) =>
        fieldValue('Health', statValue > 100 ? key : 'Base' + key, statValue);
    const healthHP = (activity: ActivityMode) => fieldValue('Health', activity + 'HealthHP', 0);
    const shieldHP = fieldValue('Health', 'BaseShieldHP', 0);
    const resistance = health('PVEDamageResistance')(0);
    const regenDelay = health('HealthRegenDelay')(0);
    const regenRate = health('HealthRegenSpeed')(0);
    const bonusShield = health('PVEBonusShieldHP');
    const hp = (key: string): Format => ({ unit: 'hp', field: 'Health.' + key });
    return [
        creditHead(columns),
        row(
            'Health from Orbs of Power',
            statCells(
                columns,
                health('OrbOfPowerHealthRestore'),
                fmtFor(
                    'Health',
                    'Health from Orbs of Power',
                    hp('OrbOfPowerHealthRestore'),
                    config,
                ),
            ),
            { hint: 'over 1.5s' },
        ),
        row(
            'ADS Flinch Resistance',
            statCells(
                columns,
                health('FlinchResistance'),
                fmtFor(
                    'Health',
                    'ADS Flinch Resistance',
                    { unit: 'percent', field: 'Health.FlinchResistance' },
                    config,
                ),
            ),
        ),
        // Damage resistance belongs to PvE health, so the PvP row shows health alone.
        ...byActivity(
            'Base Health',
            (activity) => ({
                cells: wideCell(
                    activity === 'PVE'
                        ? formatPhrase(
                              'value.healthBasePve',
                              { hp: healthHP(activity), dr: trim(resistance, 2) },
                              phrases,
                          )
                        : formatPhrase('value.healthBasePvp', { hp: healthHP(activity) }, phrases),
                ),
            }),
            { layout: 'wide' },
        ),
        row(
            'Base Shields',
            wideCell(formatPhrase('value.baseShields', { hp: shieldHP }, phrases)),
            {
                layout: 'wide',
            },
        ),
        row(
            'Health Regen',
            wideCell(
                formatPhrase(
                    'value.healthRegen',
                    { delay: trim(regenDelay, 2), rate: trim(regenRate, 1) },
                    phrases,
                ),
            ),
            { layout: 'wide' },
        ),
        // Shield recharge always applies. Above 100 it improves, so the heading sits above it.
        ...(enhanced ? [enhancedHead(loadout.points.Health, phrases)] : []),
        row(
            'Shield Recharge Delay',
            statCells(
                columns,
                fromBase('ShieldRechargeDelay'),
                fmtFor(
                    'Health',
                    'Shield Recharge Delay',
                    { unit: 'seconds', field: 'Health.ShieldRechargeDelay' },
                    config,
                ),
                enhancedTone(true),
            ),
        ),
        row(
            'Shield Recharge Rate',
            statCells(
                columns,
                fromBase('ShieldRechargeSpeed'),
                fmtFor(
                    'Health',
                    'Shield Recharge Rate',
                    { unit: 'rate', field: 'Health.ShieldRechargeSpeed' },
                    config,
                ),
                enhancedTone(true),
            ),
        ),
        ...(enhanced
            ? [
                  row(
                      'Bonus Shields',
                      statCells(
                          columns,
                          bonusShield,
                          fmtFor(
                              'Health',
                              'Bonus Shields',
                              { ...hp('PVEBonusShieldHP'), sign: '+' },
                              config,
                          ),
                          enhancedTone(),
                      ),
                      { tag: 'PvE' },
                  ),
              ]
            : []),
        ...byActivity(
            'Total HP',
            (activity) => ({
                cells: statCells(
                    columns,
                    (statValue) =>
                        healthHP(activity) +
                        shieldHP +
                        (activity === 'PVE' ? bonusShield(statValue) : 0),
                    fmtFor('Health', 'Total HP', hp('Total.' + activity), config),
                ),
            }),
            { total: true, hint: 'Health + Shields' },
        ),
    ];
}

const classHashes = new Set(movement.Classes.map(({ ClassHash }) => ClassHash));

/** Names an override the way the deck does, saying when it comes with the class or subclass. */
const overrideLabel = ({ Hash, Name }: Override | SuperOverride) =>
    displayName(Name) +
    (classHashes.has(Hash) ? ' class' : isSubclassHash(Hash) ? ' subclass' : '');

const signed = (value: number, decimals: number) =>
    (value < 0 ? '−' : '+') + trim(Math.abs(value), decimals);

type AbilityStat = 'Melee' | 'Grenade' | 'Super' | 'Class';

interface OverrideEffect {
    override: Override | SuperOverride;
    /** Changes to the passive cooldown and to how many charges it refills. */
    cooldown: string[];
    chunk: string[];
    regen: string[];
    /** Changes to Super energy from Orbs of Power, perks and mods. */
    gain: string[];
    /** The override matches this ability's active regen, even if it changes nothing. */
    regenRule: boolean;
}

/**
 * What each applied override does to this ability in one activity, in the order the core
 * applies them: replacements show the value they replace, and replacements or scalars that
 * change nothing are left out.
 */
function overrideEffects(
    ability: Ability | SuperAbility,
    stat: AbilityStat,
    loadout: Loadout,
    activity: ActivityMode,
    phrases?: Readonly<Record<string, string>>,
): { effects: OverrideEffect[]; regen: number } {
    const context = ruleContext(loadout);
    const active = overrideHashes(equippedOverrides(loadout, stat));
    let base = activityValue(ability.BaseCooldown, activity);
    let chunk =
        'ChunkEnergyScalar' in ability ? activityValue(ability.ChunkEnergyScalar, activity) : 0;
    let regen =
        'ActiveRegenScalar' in ability ? activityValue(ability.ActiveRegenScalar, activity) : 0;
    const effects = appliedOverrides(loadout, stat, activity).map((override) => {
        const effect: OverrideEffect = {
            override,
            cooldown: [],
            chunk: [],
            regen: [],
            gain: [],
            regenRule: false,
        };
        let scale = 1;
        const extras: string[] = [];
        for (const rule of override.Rules) {
            if (!matchesRule(rule.Match, ability, context, active)) continue;
            const replacement = activityValue(rule.CooldownOverride, activity);
            if (replacement !== undefined && replacement !== base) {
                effect.cooldown = [
                    formatPhrase(
                        'mod.cooldownReplace',
                        { from: formatTime(base), to: formatTime(replacement) },
                        phrases,
                    ),
                ];
                base = replacement;
            }
            scale *= activityValue(rule.Scalar, activity) ?? 1;
            if ('ExtraCharges' in rule && rule.ExtraCharges)
                extras.push(
                    formatPhrase('mod.extraCharges', { count: rule.ExtraCharges }, phrases),
                );
            const flat =
                'FlatRegenBonus' in rule ? activityValue(rule.FlatRegenBonus, activity) : undefined;
            if (flat)
                extras.push(
                    formatPhrase('mod.flatRegenBonus', { pct: trim(flat * 100, 1) }, phrases),
                );
            const scaled =
                'ScaledRegenBonus' in rule
                    ? activityValue(rule.ScaledRegenBonus, activity)
                    : undefined;
            if (scaled)
                extras.push(
                    formatPhrase('mod.scaledRegenBonus', { pct: trim(scaled * 100, 1) }, phrases),
                );
            const chunkOverride =
                'ChunkEnergyOverride' in rule
                    ? activityValue(rule.ChunkEnergyOverride, activity)
                    : undefined;
            if (chunkOverride !== undefined && chunkOverride !== chunk) {
                effect.chunk = [
                    formatPhrase('mod.chunkOverride', { chunk: trim(chunkOverride, 3) }, phrases),
                ];
                chunk = chunkOverride;
            }
            const regenOverride =
                'ActiveRegenOverride' in rule
                    ? activityValue(rule.ActiveRegenOverride, activity)
                    : undefined;
            effect.regenRule ||= regenOverride !== undefined;
            if (regenOverride !== undefined && regenOverride !== regen) {
                effect.regen = [
                    formatPhrase(
                        'mod.activeRegenOverride',
                        { from: trim(regen, 3), to: trim(regenOverride, 3) },
                        phrases,
                    ),
                ];
                regen = regenOverride;
            }
            const gain =
                'EnergyGainMultiplier' in rule
                    ? activityValue(rule.EnergyGainMultiplier, activity)
                    : undefined;
            if (gain !== undefined && gain !== 1)
                effect.gain.push(
                    formatPhrase(
                        'mod.energyGain',
                        { scale: trim(gain, 3), pct: signed((gain - 1) * 100, 1) },
                        phrases,
                    ),
                );
        }
        if (scale !== 1) {
            effect.cooldown.push(
                formatPhrase(
                    'mod.cooldownScale',
                    { scale: trim(scale, 3), pct: signed((scale - 1) * 100, 1) },
                    phrases,
                ),
            );
        }
        effect.cooldown.push(...extras);
        return effect;
    });
    // The last replacement wins, as in the core, so `regen` is now the effective base.
    return { effects, regen };
}

type ActivityEffects = Record<ActivityMode, ReturnType<typeof overrideEffects>>;

const bothActivities = (
    ability: Ability | SuperAbility,
    stat: AbilityStat,
    loadout: Loadout,
    phrases?: Readonly<Record<string, string>>,
): ActivityEffects => ({
    PVE: overrideEffects(ability, stat, loadout, 'PVE', phrases),
    PVP: overrideEffects(ability, stat, loadout, 'PVP', phrases),
});

/**
 * A line per equipped override that reaches this ability, with its icon. What it does in both
 * activities is listed once; what it does in only one is tagged with that activity.
 */
function overrideMods(
    loadout: Loadout,
    stat: AbilityStat,
    effects: ActivityEffects,
    texts: (effect: OverrideEffect) => string[],
    listed: (effect: OverrideEffect) => boolean = () => true,
    phrases?: Readonly<Record<string, string>>,
): Line[] {
    return equippedOverrides(loadout, stat).flatMap((override): Line[] => {
        const [pve, pvp] = activities.map((activity) =>
            effects[activity].effects.find((effect) => effect.override === override),
        );
        if (!(pve && listed(pve)) && !(pvp && listed(pvp))) return [];
        const inPve = pve ? texts(pve) : [];
        const inPvp = pvp ? texts(pvp) : [];
        const tagged = (list: string[], tag: Activity) => list.map((text) => ({ text, tag }));
        const changes: Effect[] =
            inPve.join() === inPvp.join()
                ? inPve.map((text) => ({ text }))
                : [...tagged(inPve, 'PvE'), ...tagged(inPvp, 'PvP')];
        const label = overrideLabel(override);
        return [
            {
                kind: 'mod',
                label,
                items: [{ name: label, icon: iconFor(override.Hash) }],
                effects: changes.length
                    ? changes
                    : [{ text: formatPhrase('mod.noChange', {}, phrases) }],
            },
        ];
    });
}

const resolveText = (
    id: string,
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
) =>
    localeOverrides && Object.hasOwn(localeOverrides, id)
        ? localeOverrides[id]
        : resolveLocale(sourceLocale, id);

const damageRows = {
    Melee: ['Melee Damage Bonus', 'MeleeDamageIncrease'],
    Grenade: ['Grenade Damage Bonus', 'GrenadeDamageIncrease'],
    Class: ['Class Ability Damage Bonus', 'ClassAbilityDamageIncrease'],
} as const;

/** How much slower standard Crucible modes recharge this stat's abilities. */
const crucibleDetail = (
    stat: AbilityStat,
    activity: ActivityMode,
    phrases?: Readonly<Record<string, string>>,
): { detail?: string } => {
    const scalar = fieldValue(stat, 'PVPCooldownScalar', 0);
    return activity === 'PVE' || scalar === 1
        ? {}
        : {
              detail: formatPhrase('hint.crucibleRecharge', { rate: trim(1 / scalar, 3) }, phrases),
          };
};

const chargesStored = (count: number) => count + (count === 1 ? ' charge' : ' charges') + ' stored';

/** Whether an ability's stored charges change how fast the next one recharges. */
const chargesScale = (charges: readonly number[]) => charges.some((rate) => rate !== charges[0]);

function abilityLines(
    loadout: Loadout,
    stat: 'Melee' | 'Grenade' | 'Class',
    columns: Columns,
    enhanced: boolean,
    config?: RenderConfig,
): Line[] {
    const phrases = config?.phrases;
    const { source } = stats[stat];
    const points = loadout.points[stat];
    const ability = selectedAbility(loadout, stat) as Ability;
    const cooldown = (activity: ActivityMode) => (statValue: number) =>
        loadoutCooldown(source, ability, statValue, loadoutOptions(loadout, activity)).cooldown;
    const gain = field(stat, 'EnergyGainScalar');
    const chunk = (activity: ActivityMode) =>
        calculateChunkEnergy(
            ability,
            equippedOverrides(loadout, stat),
            activity,
            ruleContext(loadout),
        );
    const charges = chargeScaling(ability, equippedOverrides(loadout, stat), ruleContext(loadout));
    // Charges that recharge at one rate change nothing per stored charge, so the hint covers them.
    const scaling = chargesScale(charges);
    const cooldownHint =
        charges.length < 2
            ? undefined
            : scaling
              ? chargesStored(0)
              : formatPhrase('hint.chargesEqual', { count: charges.length }, phrases);
    const [damageLabel, damageField] = damageRows[stat];
    const lines: Line[] = [
        creditHead(columns),
        ...byActivity(
            'Passive Cooldown',
            (activity) => ({
                cells: statCells(
                    columns,
                    cooldown(activity),
                    fmtFor(stat, 'Passive Cooldown', time, config),
                ),
                ...crucibleDetail(stat, activity, phrases),
            }),
            { strong: true, ...(cooldownHint ? { hint: cooldownHint } : {}) },
        ),
        ...overrideMods(
            loadout,
            stat,
            bothActivities(ability, stat, loadout, phrases),
            (effect) => [...effect.cooldown, ...effect.chunk],
            undefined,
            phrases,
        ),
        ...(scaling ? charges.slice(1) : []).flatMap((rate, index) => {
            const chargeLabel = chargesStored(index + 1);
            return byActivity(
                chargeLabel,
                (activity) => ({
                    cells: statCells(
                        columns,
                        (statValue) => cooldown(activity)(statValue) / rate,
                        fmtFor(stat, chargeLabel, time, config),
                    ),
                }),
                {
                    hint: formatPhrase(
                        'hint.chargeRegenRate',
                        { pct: trim((rate - 1) * 100, 1) },
                        phrases,
                    ),
                },
            );
        }),
        // The ability's own scalar times the stat's: what a chunk of energy is worth to it.
        ...byActivity('Chunk Energy Return', (activity) => ({
            cells: statCells(
                columns,
                (statValue) => chunk(activity) * gain(statValue),
                fmtFor(
                    stat,
                    'Chunk Energy Return',
                    { unit: 'scalar', field: stat + '.Chunk.' + chunk(activity) },
                    config,
                ),
            ),
            detail: formatPhrase('hint.chunkDetail', { chunk: trim(chunk(activity), 3) }, phrases),
        })),
        row(
            'External Energy Gain',
            statCells(
                columns,
                gain,
                fmtFor(
                    stat,
                    'External Energy Gain',
                    { unit: 'scalar', field: stat + '.EnergyGainScalar' },
                    config,
                ),
            ),
            { hint: 'perks, armor mods, fragments' },
        ),
    ];
    if (!enhanced) return lines;
    lines.push(enhancedHead(points, phrases));
    if (stat === 'Class') {
        lines.push(
            ...byActivity('Class Cast Overshield', (activity) => ({
                cells: statCells(
                    columns,
                    field(stat, activity + 'OvershieldHP'),
                    fmtFor(
                        stat,
                        'Class Cast Overshield',
                        { unit: 'hp', sign: '+', field: 'Class.' + activity + 'OvershieldHP' },
                        config,
                    ),
                    enhancedTone(),
                ),
                // Named even at 0%: a PvP row without a hint reads as "same as PvE".
                detail: formatPhrase(
                    'hint.overshieldDr',
                    { dr: trim(fieldValue(stat, activity + 'OvershieldDamageResistance', 0), 2) },
                    phrases,
                ),
            })),
        );
    }
    lines.push(
        ...byActivity(damageLabel, (activity) => ({
            cells: statCells(
                columns,
                field(stat, activity + damageField),
                fmtFor(
                    stat,
                    damageLabel,
                    { unit: 'percent', sign: '+', field: stat + '.' + activity + damageField },
                    config,
                ),
                enhancedTone(),
            ),
        })),
    );
    if (stat === 'Grenade' && displayName(ability.Name) === 'Grapple')
        lines.push(
            row(
                'Grapple Melee vs Bosses',
                statCells(
                    columns,
                    field(stat, 'PVEGrappleMeleeBossDamageIncrease'),
                    fmtFor(
                        stat,
                        'Grapple Melee vs Bosses',
                        {
                            unit: 'percent',
                            sign: '+',
                            field: 'Grenade.PVEGrappleMeleeBossDamageIncrease',
                        },
                        config,
                    ),
                    enhancedTone(),
                ),
                { tag: 'PvE' },
            ),
        );
    return lines;
}

function superLines(
    loadout: Loadout,
    columns: Columns,
    enhanced: boolean,
    config?: RenderConfig,
): Line[] {
    const phrases = config?.phrases;
    const { source } = stats.Super;
    const points = loadout.points.Super;
    const ability = selectedAbility(loadout, 'Super') as SuperAbility;
    const effects = bothActivities(ability, 'Super', loadout, phrases);
    // The PvE fields carry no prefix; their PvP counterparts do.
    const prefix = (activity: ActivityMode) => (activity === 'PVP' ? 'PVP' : '');
    const lines: Line[] = [
        creditHead(columns),
        // The Super stat does not change passive cooldown, so there is nothing to compare.
        ...byActivity(
            'Passive Cooldown',
            (activity) => ({
                cells: constantCells(
                    loadoutCooldown(source, ability, points, loadoutOptions(loadout, activity))
                        .cooldown,
                    fmtFor('Super', 'Passive Cooldown', time, config),
                ),
                ...crucibleDetail('Super', activity, phrases),
            }),
            { strong: true, hint: 'not affected by Super stat' },
        ),
        ...overrideMods(
            loadout,
            'Super',
            effects,
            ({ cooldown }) => cooldown,
            ({ cooldown }) => cooldown.length > 0,
            phrases,
        ),
        ...byActivity(
            'Active Super Regen',
            (activity) => ({
                cells: statCells(
                    columns,
                    (statValue) =>
                        loadoutActiveRegen(
                            source,
                            ability,
                            statValue,
                            loadoutOptions(loadout, activity),
                        ),
                    fmtFor(
                        'Super',
                        'Active Super Regen',
                        {
                            unit: 'scalar',
                            field: 'Super.Regen.' + activity + '.' + effects[activity].regen,
                        },
                        config,
                    ),
                ),
                detail: formatPhrase(
                    'hint.activeRegenDetail',
                    { regen: trim(effects[activity].regen, 3) },
                    phrases,
                ),
            }),
            { hint: 'damage dealt' },
        ),
        // An override that changes nothing sits under the value it would have changed.
        ...overrideMods(
            loadout,
            'Super',
            effects,
            ({ regen }) => regen,
            ({ cooldown, regen, regenRule }) => regen.length > 0 || (regenRule && !cooldown.length),
            phrases,
        ),
        ...byActivity(
            'External Energy Gain',
            (activity) => ({
                cells: statCells(
                    columns,
                    (statValue) =>
                        loadoutSuperEnergyGain(
                            source,
                            ability,
                            statValue,
                            loadoutOptions(loadout, activity),
                        ),
                    fmtFor(
                        'Super',
                        'External Energy Gain',
                        {
                            unit: 'scalar',
                            field: 'Super.' + prefix(activity) + 'EnergyGainScalar',
                        },
                        config,
                    ),
                ),
            }),
            { hint: 'Orbs & perks' },
        ),
        ...overrideMods(
            loadout,
            'Super',
            effects,
            ({ gain }) => gain,
            ({ gain }) => gain.length > 0,
            phrases,
        ),
    ];
    if (!enhanced) return lines;
    lines.push(
        enhancedHead(points, phrases),
        ...byActivity('Super Damage Bonus', (activity) => ({
            cells: statCells(
                columns,
                field('Super', prefix(activity) + 'SuperDamageIncrease'),
                fmtFor(
                    'Super',
                    'Super Damage Bonus',
                    {
                        unit: 'percent',
                        sign: '+',
                        field: 'Super.' + prefix(activity) + 'SuperDamageIncrease',
                    },
                    config,
                ),
                enhancedTone(),
            ),
        })),
    );
    if (ability.BaseDuration !== undefined) {
        lines.push(
            row(
                'Super Duration',
                statCells(
                    columns,
                    (statValue) => effectiveSuperDuration(source, ability, statValue)!,
                    fmtFor('Super', 'Super Duration', { unit: 'seconds', decimals: 1 }, config),
                    enhancedTone(true),
                ),
                {
                    hint: formatPhrase(
                        'hint.superDurationBase',
                        { base: ability.BaseDuration },
                        phrases,
                    ),
                },
            ),
        );
        const note = durationNote(ability, config?.localeOverrides, config?.baseLocale);
        if (note) lines.push({ kind: 'note', text: note });
    }
    return lines;
}

/** Everything after the templated first sentence of a timed Super's duration text. */
export function durationNote(
    ability: SuperAbility,
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
): string | undefined {
    const text = resolveText(ability.EnhancedDurationTooltip ?? '', localeOverrides, sourceLocale);
    const note = text?.split('. ').slice(1).join('. ');
    return note && !note.includes('{{') ? note : undefined;
}

function weaponsLines(
    loadout: Loadout,
    columns: Columns,
    enhanced: boolean,
    config?: RenderConfig,
): Line[] {
    const weapons = (key: string) => field('Weapons', key);
    const percent = (key: string, sign?: '+' | '−'): Format => ({
        unit: 'percent',
        field: 'Weapons.' + key,
        ...(sign ? { sign } : {}),
    });
    const bonus = (label: string, key: string, tone?: (statValue: number) => Tone) =>
        statCells(columns, weapons(key), fmtFor('Weapons', label, percent(key, '+'), config), tone);
    const lines: Line[] = [
        creditHead(columns),
        row(
            'Reload Duration',
            statCells(
                columns,
                weapons('ReloadSpeed'),
                fmtFor('Weapons', 'Reload Duration', percent('ReloadSpeed', '−'), config),
            ),
            { hint: 'shorter animation' },
        ),
        row(
            'Handling Duration',
            statCells(
                columns,
                weapons('Handling'),
                fmtFor('Weapons', 'Handling Duration', percent('Handling', '−'), config),
            ),
            {
                hint: 'shorter animation',
            },
        ),
        row(
            'Damage vs Minors & Elites',
            bonus('Damage vs Minors & Elites', 'NonBossDamageIncrease'),
            {
                tag: 'PvE',
            },
        ),
    ];
    if (!enhanced) return lines;
    return [
        ...lines,
        enhancedHead(loadout.points.Weapons, config?.phrases),
        // The two rows below share this group's tag. It has no values of its own.
        row('Damage vs Bosses & Champions', [], {
            layout: 'wide',
            tag: 'PvE',
            hint: 'and Minibosses',
        }),
        row(
            'Primary & Special',
            bonus('Primary & Special', 'SpecialDamageIncrease', enhancedTone()),
            {
                indent: true,
            },
        ),
        row('Power', bonus('Power', 'PowerDamageIncrease', enhancedTone()), { indent: true }),
        row('Damage vs Players', bonus('Damage vs Players', 'PVPDamageIncrease', enhancedTone()), {
            tag: 'PvP',
        }),
        // Ammo bricks have one size in PvP and Gambit, so the chance does nothing there.
        row(
            'Large Ammo Brick Chance',
            statCells(
                columns,
                weapons('LargeAmmoBrickChance'),
                fmtFor(
                    'Weapons',
                    'Large Ammo Brick Chance',
                    percent('LargeAmmoBrickChance'),
                    config,
                ),
                enhancedTone(),
            ),
            { tag: 'PvE', hint: 'not in Gambit' },
        ),
    ];
}

/** One movement effect in words, with its unit, or nothing when the value changes nothing. */
function effectText(
    { Type, Posture }: MovementEffect,
    value: number,
    baseSprint: number,
    phrases?: Readonly<Record<string, string>>,
): string | undefined {
    const posture = Posture
        ? formatPhrase('mod.whilePosture', { posture: Posture.toLowerCase() }, phrases)
        : '';
    switch (Type) {
        case 'Mobility':
            return value
                ? formatPhrase('mod.mobilityDelta', { value: signed(value, 0), posture }, phrases)
                : undefined;
        case 'SprintBoost': {
            if (!value) return undefined;
            // A floor at or below the class's own sprint speed is real, but it gains nothing.
            const gain =
                value > baseSprint
                    ? ''
                    : formatPhrase(
                          'mod.sprintFloorNoGain',
                          { base: formatMovementSpeed(baseSprint) },
                          phrases,
                      );
            return formatPhrase(
                'mod.sprintFloor',
                { value: formatMovementSpeed(value), gain },
                phrases,
            );
        }
        case 'StrafeAdditive':
        case 'CrouchAdditive':
            return value
                ? formatPhrase(
                      'mod.additiveSpeed',
                      {
                          value: signed(value, 2),
                          scope: formatPhrase(scopePhraseKey(Type), {}, phrases),
                          posture,
                      },
                      phrases,
                  )
                : undefined;
        default: {
            if (value === 1) return undefined;
            const amount = value >= 2 ? '×' + trim(value, 2) : signed((value - 1) * 100, 2) + '%';
            return formatPhrase(
                'mod.multiplierSpeed',
                {
                    amount,
                    scope: formatPhrase(scopePhraseKey(Type), {}, phrases),
                    posture,
                },
                phrases,
            );
        }
    }
}

/** Each effect of an active source with the value its stacks and pairing select. */
function effectValues({ entry, input }: ResolvedSource) {
    const boosted = Boolean(input.boosted && entry.BoostRequiresAll?.length);
    // A source stacks as far as its longest effect list; stacks beyond that change nothing.
    const stacks = Math.min(
        input.stacks ?? 1,
        Math.max(...entry.Effects.map(({ Values }) => Values.length)),
    );
    return {
        stacks,
        values: entry.Effects.map((effect) => {
            const values = boosted ? (effect.BoostedValues ?? effect.Values) : effect.Values;
            return { effect, value: values[Math.min(stacks, values.length) - 1]! };
        }),
    };
}

type Mod = Extract<Line, { kind: 'mod' }>;

/**
 * An active movement source as a modifier line: every item it takes, each with its icon, then
 * what it does. Exotic armor that needs a weapon readied, and a weapon paired with another, are
 * two items joined by a plus sign.
 */
function sourceMod(
    source: ResolvedSource,
    baseSprint: number,
    phrases?: Readonly<Record<string, string>>,
): Mod {
    const { stacks, values } = effectValues(source);
    const note = [source.perk, stacks > 1 ? '×' + stacks : ''].filter(Boolean).join(' ');
    return {
        kind: 'mod',
        label: source.items.map(({ name }) => name).join(' + '),
        items: source.items,
        ...(note ? { note } : {}),
        effects: values.flatMap(({ effect, value }) => {
            const text = effectText(effect, value, baseSprint, phrases);
            return text ? [{ text }] : [];
        }),
    };
}

/** "25%", or "22.5–27.5%" while the Handling behind it is unknown. */
const penaltyText = ({ min, max }: MovementValueRange) =>
    [...new Set([min, max].map((value) => trim(value * 100, 1)))].join('–') + '%';

/** What the held weapon does to walking and jumping besides the movement source of its perk. */
function weaponEffects(loadout: Loadout, phrases?: Readonly<Record<string, string>>): Effect[] {
    const input = heldWeaponInput(loadout);
    const effects = (input && movementWeapon(movement, input)?.Effects) ?? [];
    const walk = effects.find(({ Type }) => Type === 'WalkSpeedPenalty')?.Values ?? [];
    const jump = effects.flatMap(({ Type, Values }) => (Type.endsWith('Multiplier') ? Values : []));
    const range = (values: number[]) => ({
        min: trim(Math.min(...values) * 100, 0),
        max: trim(Math.max(...values) * 100, 0),
    });
    return [
        ...(walk.length
            ? [{ text: formatPhrase('mod.weaponWalkPenalty', range(walk), phrases) }]
            : []),
        ...(jump.length
            ? [
                  {
                      text: formatPhrase(
                          'mod.weaponJumpPenalty',
                          range(jump.map((value) => 1 - value)),
                          phrases,
                      ),
                  },
              ]
            : []),
    ];
}

/** The Mobility tooltip's modifier lines: one per active source, and what the held weapon does. */
export function mobilityMods(loadout: Loadout, phrases?: Readonly<Record<string, string>>): Mod[] {
    const { BaseSprintSpeed } = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
    const mods = resolveMovement(loadout)
        .filter(({ active }) => active)
        .map((source) => sourceMod(source, BaseSprintSpeed, phrases));
    const effects = weaponEffects(loadout, phrases);
    const held = heldWeapon(loadout);
    if (!held || !effects.length) return mods;
    // The held weapon's own perk is one modifier with what the weapon does, not a second one.
    const own = mods.find(({ label }) => label === held.name);
    if (own) own.effects = [...own.effects, ...effects];
    else
        mods.push({
            kind: 'mod',
            label: held.name,
            items: [{ name: held.name, icon: held.icon }],
            effects,
        });
    return mods;
}

function mobilityModel(loadout: Loadout, config?: RenderConfig): TooltipModel {
    const phrases = config?.phrases;
    const { Rules } = movement;
    const character = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
    const active = resolveMovement(loadout).filter((source) => source.active);
    const sources = active.map(({ input }) => input);
    const weapon = heldWeaponInput(loadout);
    const aiming = weapon && aimingWalkSpeedPenalty(movement, weapon);
    const input = (activity: ActivityMode) => ({
        classHash: character.ClassHash,
        activity,
        sources,
        ...(weapon ? { weapon } : {}),
    });
    const jump = {
        PVE: movementJumpHeight(input('PVE'), movement),
        PVP: movementJumpHeight(input('PVP'), movement),
    };
    const base = (activity: ActivityMode) => activityValue(character.BaseMobility, activity);
    const bonus = active
        .flatMap((source) => effectValues(source).values)
        .reduce((total, { effect, value }) => total + (effect.Type === 'Mobility' ? value : 0), 0);
    const speed = (
        activity: ActivityMode,
        direction: 'Forward' | 'Backward' | 'Sideways',
        posture: 'Standing' | 'Crouched',
        sprint = false,
    ): Cell => {
        const result = movementSpeed({ ...input(activity), direction, posture, sprint }, movement);
        return {
            text:
                result.speedMax === undefined
                    ? formatMovementSpeed(result.speed)
                    : formatPhrase(
                          'value.speedRange',
                          {
                              min: formatMovementSpeed(result.speed),
                              max: formatMovementSpeed(result.speedMax),
                          },
                          phrases,
                      ),
            tone: 'on',
            ...(result.cappedBy ? { capped: true } : {}),
        };
    };
    const meters = formatMovementSpeed;
    const text = (id: string) =>
        resolveText('Movement.' + id, config?.localeOverrides, config?.baseLocale);
    const wielded = equippedWeapons(loadout);
    const lines: Line[] = [
        head(CREDIT, { layout: 'wide', credit: true }),
        // Only the readied weapon counts, so with two equipped the tooltip offers the switch.
        ...(wielded.length > 1
            ? [
                  {
                      kind: 'held' as const,
                      label: 'Held weapon',
                      options: wielded.map(({ hash, name, icon }) => ({
                          hash,
                          name,
                          icon,
                          held: hash === loadout.held,
                      })),
                  },
              ]
            : []),
        ...byActivity(
            'Base Mobility',
            (activity) => ({ cells: wideCell(String(base(activity))) }),
            { layout: 'wide', hint: loadout.guardian },
        ),
        ...mobilityMods(loadout, phrases),
        ...byActivity(
            'Effective Mobility',
            (activity) => {
                const uncapped = base(activity) + bonus;
                return {
                    cells: wideCell(
                        formatPhrase(
                            'value.effectiveMobility',
                            { value: jump[activity].mobility, max: Rules.MaxMobility },
                            phrases,
                        ),
                    ),
                    ...(uncapped > Rules.MaxMobility
                        ? {
                              detail: formatPhrase('hint.mobilityUncapped', { uncapped }, phrases),
                          }
                        : {}),
                };
            },
            { layout: 'wide', total: true },
        ),
        head('Movement Speed', {
            hint: '(m/s)',
            layout: 'pair',
            columns: ['Standing', 'Crouched'],
        }),
        ...(['Forward', 'Backward', 'Sideways'] as const).flatMap((direction) =>
            byActivity(
                direction,
                (activity) => ({
                    cells: [
                        speed(activity, direction, 'Standing'),
                        speed(activity, direction, 'Crouched'),
                    ],
                }),
                { layout: 'pair' },
            ),
        ),
        ...byActivity(
            'Sprint',
            (activity) => ({
                cells: [
                    speed(activity, 'Forward', 'Standing', true),
                    { text: formatPhrase('value.sprintCrouchedNa', {}, phrases), tone: 'off' },
                ],
            }),
            { layout: 'pair' },
        ),
        ...(aiming
            ? [
                  row('ADS Speed Penalty', wideCell(penaltyText(aiming)), {
                      layout: 'wide',
                      hint:
                          aiming.min === aiming.max ? 'before perks' : 'by Handling, before perks',
                  }),
              ]
            : []),
        head('Ground Jump Apex', { hint: '(m)', layout: 'pair', columns: ['Tap', 'Hold'] }),
        ...byActivity(
            'Apex Height',
            (activity) => ({
                cells: [
                    { text: meters(jump[activity].tap), tone: 'on' },
                    {
                        text: formatPhrase(
                            'value.jumpHoldRange',
                            {
                                min: meters(jump[activity].holdMin),
                                max: meters(jump[activity].holdMax),
                            },
                            phrases,
                        ),
                        tone: 'on',
                    },
                ],
            }),
            { layout: 'pair', hint: 'hold: 30 fps to uncapped' },
        ),
    ];
    const rawEntries: { localeId: string; label: string; template: string | undefined }[] = [
        { localeId: 'Movement.Overview', label: 'Overview', template: text('Overview') },
        {
            localeId: 'Movement.Classes.' + character.ClassHash + '.Description',
            label: character.Name + ' baseline',
            template: text('Classes.' + character.ClassHash + '.Description'),
        },
        ...active.map(({ entry }) => ({
            localeId: 'Movement.Sources.' + entry.Hash + '.Description',
            label: displayName(entry.Name),
            template: text('Sources.' + entry.Hash + '.Description'),
        })),
    ];
    const summaryEntries: SummaryEntry[] = rawEntries
        .filter(
            (entry): entry is { localeId: string; label: string; template: string } =>
                entry.template !== undefined,
        )
        .map((entry) => ({
            ...entry,
            paragraphs: entry.template.split('\n\n'),
        }));
    return {
        stat: 'Mobility',
        value: jump.PVE.mobility,
        ...(jump.PVP.mobility === jump.PVE.mobility ? {} : { pvpValue: jump.PVP.mobility }),
        max: Rules.MaxMobility,
        enhanced: false,
        hidden: true,
        columns: [null, jump.PVE.mobility, null],
        lines,
        summary: summaryEntries.flatMap((entry) => entry.paragraphs),
        summaryEntries,
    };
}

/**
 * Lists all Movement rule or class/source locale entries for the Mobility card's live text editor.
 */
export function renderMobilityLocaleEntries(
    group: 'rules' | 'sources',
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
): SummaryEntry[] {
    const text = (id: string) => resolveText('Movement.' + id, localeOverrides, sourceLocale);
    const raw: { localeId: string; label: string; template: string | undefined }[] =
        group === 'rules'
            ? (
                  [
                      ['Overview', 'Overview'],
                      ['WalkSpeed', 'Walk speed'],
                      ['StrafeSpeed', 'Strafe speed'],
                      ['CrouchSpeed', 'Crouch speed'],
                      ['SprintSpeed', 'Sprint speed'],
                      ['WalkSpeedPenalty', 'Walk speed penalty'],
                      ['AimingWalkSpeedPenalty', 'ADS walk speed penalty'],
                      ['TapJumpHeight', 'Tap jump height'],
                      ['HoldJumpHeight', 'Hold jump height'],
                  ] as const
              ).map(([key, label]) => ({
                  localeId: 'Movement.' + key,
                  label,
                  template: text(key),
              }))
            : [
                  ...movement.Classes.map((character) => ({
                      localeId: 'Movement.Classes.' + character.ClassHash + '.Description',
                      label: character.Name + ' class',
                      template: text('Classes.' + character.ClassHash + '.Description'),
                  })),
                  ...movement.Sources.map((source) => ({
                      localeId: 'Movement.Sources.' + source.Hash + '.Description',
                      label: displayName(source.Name),
                      template: text('Sources.' + source.Hash + '.Description'),
                  })),
              ];
    return raw
        .filter(
            (entry): entry is { localeId: string; label: string; template: string } =>
                entry.template !== undefined,
        )
        .map((entry) => ({
            ...entry,
            paragraphs: entry.template.split('\n\n'),
        }));
}

/**
 * Renders one stat locale key (`BaseStatTooltip`, `EnhancedStatTooltip`, or `Overview`) with
 * live placeholder values for the current loadout. Used by both normal tooltips and WYSIWYG-lite
 * editing when inspecting a non-active template variant.
 */
export function renderStatLocaleEntry(
    loadout: Loadout,
    stat: Stat,
    key: 'BaseStatTooltip' | 'EnhancedStatTooltip' | 'Overview',
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
): SummaryEntry | undefined {
    const { source, spec } = stats[stat];
    const rawValue = loadout.points[stat];
    // Previewing EnhancedStatTooltip while below 101 samples at 150 so placeholders show real bonuses.
    const sampleValue = key === 'EnhancedStatTooltip' && rawValue <= 100 ? 150 : rawValue;
    const id = stat + '.' + key;
    const template = resolveText(id, localeOverrides, sourceLocale);
    if (template === undefined) return undefined;
    const context: Record<string, string | number> = {};
    let renderable = template;
    if (stat !== 'Health' && stat !== 'Weapons') {
        const ability = selectedAbility(loadout, stat);
        context.AbilityName = displayName(ability.Name);
        const [pve, pvp] = activities.map((activity) =>
            trim(
                loadoutCooldown(source, ability, sampleValue, loadoutOptions(loadout, activity))
                    .cooldown,
                1,
            ),
        ) as [string, string];
        context.Cooldown = pve;
        if (pve !== pvp) {
            renderable = renderable.replaceAll('{{Cooldown}}{{Time}}', '{{Cooldown}}');
            context.Cooldown = pve + 's (PvE) / ' + pvp + 's (PvP)';
        }
        // The plain field leaves out what the loadout does to it (Prismatic Supers in PvP).
        if (stat === 'Super')
            activities.forEach((activity) => {
                const gain = loadoutSuperEnergyGain(
                    source,
                    ability as SuperAbility,
                    sampleValue,
                    loadoutOptions(loadout, activity),
                );
                renderable = renderable.replaceAll(
                    '{{' + (activity === 'PVP' ? 'PVP' : '') + 'EnergyGainScalar|ScalarPercent}}',
                    trim(gain * 100, 2) + '%',
                );
            });
    }
    const labelMap: Record<typeof key, string> = {
        BaseStatTooltip: 'Base tooltip (0–100)',
        EnhancedStatTooltip:
            rawValue <= 100 ? 'Enhanced tooltip (preview at 150)' : 'Enhanced tooltip (101–200)',
        Overview: 'Stat overview',
    };
    return {
        localeId: id,
        label: labelMap[key],
        template,
        paragraphs: renderTooltip(renderable, source, spec, sampleValue, context).split('\n\n'),
    };
}

/**
 * An armor stat's text from `locale/en.json`, filled in by the core `renderTooltip`: the base
 * text through 100 and the enhanced text above it, plus the charge text for an ability whose
 * stored charges recharge at different rates and the duration text for an enhanced timed Super.
 */
function summaryEntriesForStat(
    loadout: Loadout,
    stat: Stat,
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
): SummaryEntry[] {
    const { source, spec } = stats[stat];
    const value = loadout.points[stat];
    const entries: SummaryEntry[] = [];
    const mainKey = value > 100 ? 'EnhancedStatTooltip' : 'BaseStatTooltip';
    const main = renderStatLocaleEntry(loadout, stat, mainKey, localeOverrides, sourceLocale);
    if (main) entries.push(main);
    if (stat !== 'Health' && stat !== 'Weapons') {
        const ability = selectedAbility(loadout, stat);
        const context: Record<string, string | number> = {
            AbilityName: displayName(ability.Name),
        };
        const charges =
            'ChunkEnergyScalar' in ability
                ? chargeScaling(ability, equippedOverrides(loadout, stat), ruleContext(loadout))
                : [];
        if (chargesScale(charges)) {
            const template = resolveText('ChargeBasedScaling', localeOverrides, sourceLocale);
            if (template !== undefined) {
                Object.assign(context, formatChargeList(charges));
                entries.push({
                    localeId: 'ChargeBasedScaling',
                    label: 'Charge scaling',
                    template,
                    paragraphs: renderTooltip(template, source, spec, value, context).split('\n\n'),
                });
            }
        }
        if ('BaseDuration' in ability && ability.BaseDuration !== undefined && value > 100) {
            const durationId = ability.EnhancedDurationTooltip ?? '';
            const template = resolveText(durationId, localeOverrides, sourceLocale);
            if (durationId && template !== undefined) {
                const durationContext = {
                    ...context,
                    BaseDuration: ability.BaseDuration,
                    SuperDuration: trim(effectiveSuperDuration(source, ability, value)!, 2),
                };
                entries.push({
                    localeId: durationId,
                    label: displayName(ability.Name) + ' duration',
                    template,
                    paragraphs: renderTooltip(template, source, spec, value, durationContext).split(
                        '\n\n',
                    ),
                });
            }
        }
    }
    return entries;
}

function armorLines(
    loadout: Loadout,
    stat: Stat,
    columns: Columns,
    enhanced: boolean,
    config?: RenderConfig,
): Line[] {
    switch (stat) {
        case 'Health':
            return healthLines(loadout, columns, enhanced, config);
        case 'Super':
            return superLines(loadout, columns, enhanced, config);
        case 'Weapons':
            return weaponsLines(loadout, columns, enhanced, config);
        default:
            return abilityLines(loadout, stat, columns, enhanced, config);
    }
}

/**
 * Everything one stat does for this loadout, in PvE and in PvP at once: the lines of a single
 * tooltip, and the stat's locale text.
 */
export function buildTooltip(
    loadout: Loadout,
    stat: StatId,
    {
        compare = true,
        baseLocale = locale,
        localeOverrides,
        phrases,
        lineFormats,
    }: TooltipOptions = {},
): TooltipModel {
    const config: RenderConfig = {
        baseLocale,
        ...(localeOverrides ? { localeOverrides } : {}),
        ...(phrases ? { phrases } : {}),
        ...(lineFormats ? { lineFormats } : {}),
    };
    if (stat === 'Mobility') return mobilityModel(loadout, config);
    const value = loadout.points[stat];
    const columns = neighborColumns(value, MAX_STAT);
    const ability =
        stat === 'Health' || stat === 'Weapons' ? undefined : selectedAbility(loadout, stat);
    const icon = ability && iconFor(ability.Hash);
    const summaryEntries = summaryEntriesForStat(loadout, stat, localeOverrides, baseLocale);
    return {
        stat,
        value,
        max: MAX_STAT,
        enhanced: value > 100,
        hidden: false,
        ...(ability ? { subtitle: displayName(ability.Name) } : {}),
        ...(icon ? { subtitleIcon: icon } : {}),
        columns,
        lines: armorLines(loadout, stat, columns, showsEnhanced(value, compare), config),
        summary: summaryEntries.flatMap((entry) => entry.paragraphs),
        summaryEntries,
    };
}
