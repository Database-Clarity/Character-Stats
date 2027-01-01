import type { ActivityMode } from '../core/calc';
import { cleanNumber, formatDecimal, trimDecimal } from '../core/format';
import type { LocaleData } from '../core/locale';
import { MAX_STAT, fieldValue, type Stat, type StatId } from './data';
import type { ValueFormatOverride } from './draft';
import type { Icon } from './icons';
import { activities, type SourceItem } from './loadout';
import { formatPhrase } from './phrases';
import type { Explanation } from './terms';

/** `gold` marks an active enhanced value; `off` marks one that has not started yet. */
export type Tone = 'on' | 'gold' | 'off';
export type Activity = 'PvE' | 'PvP';

export interface Cell {
    text: string;
    tone: Tone;
    /** The unrounded value, when the text rounds it. A desktop extra: it never carries meaning. */
    exact?: string;
    capped?: boolean;
    /** A later step replaces this value, so it no longer counts. */
    replaced?: boolean;
}

/** PvE, then PvP. `null` means the line does nothing in that activity. */
export type ActivityCells = readonly [Cell | null, Cell | null];

/** One line of how a value is worked out: what contributes, which data field holds it, how much. */
export interface Step {
    /** Who or what contributes, such as "Fusion Grenade", "150 Grenade" or "Starfire Protocol". */
    source: string;
    icon?: Icon | undefined;
    /** The data field behind the number, in words. */
    field: string;
    explain?: Explanation;
    /** An equipped item, class or subclass causes this step. The page highlights it. */
    override?: boolean;
    cells: ActivityCells;
}

/** One thing a movement source changes: the data's effect type, what it reaches, and the amount. */
export interface Effect {
    name: string;
    scope?: string;
    value: string;
}

export type Line =
    | {
          kind: 'head';
          label: string;
          hint?: string;
          tone: Tone;
          columns: string[];
      }
    | {
          kind: 'row';
          label: string;
          hint?: string;
          explain?: Explanation;
          strong?: boolean;
          total?: boolean;
          indent?: boolean;
          /** PvE and PvP, or the single value of a line the owner added. */
          cells: readonly (Cell | null)[];
          /** How the value is worked out, from the base value down. */
          steps?: Step[];
          /** The same value ten stat points below and above, when it differs. */
          compare?: { label: string; cells: ActivityCells }[];
          /** Equipped items that change this value, when the steps are in the explanation. */
          changedBy?: SourceItem[];
          /** The owner can change the number format of this row. */
          formattable?: boolean;
      }
    | {
          /** An active movement source and each of its effects. */
          kind: 'mod';
          /** Every item's name, joined with a plus sign. */
          label: string;
          /** The items behind the source, each with its icon. A combo has two. */
          items: SourceItem[];
          /** The perk or set the item carries, and how many copies are stacked. */
          note?: string;
          explain?: Explanation;
          effects: Effect[];
      }
    | {
          /** The equipped weapons, for switching the readied one from inside the tooltip. */
          kind: 'held';
          label: string;
          options: { hash: number; name: string; icon: Icon; held: boolean }[];
      }
    | { kind: 'note'; text: string };

export type Row = Extract<Line, { kind: 'row' }>;

export interface RenderConfig {
    compare?: boolean;
    baseLocale?: LocaleData;
    localeOverrides?: Readonly<Record<string, string>>;
    phrases?: Readonly<Record<string, string>>;
    lineFormats?: Readonly<Record<string, ValueFormatOverride>>;
}

type Unit =
    'time' | 'seconds' | 'percent' | 'rate' | 'hp' | 'scalar' | 'scalarPercent' | 'percentDelta';
export interface Format {
    unit: Unit;
    /** Prefix every value with this sign; the values themselves are magnitudes. */
    sign?: '+' | '−';
    /** Fixed decimals. Without it, a row uses as many as its field ever needs (see fieldDigits). */
    decimals?: number;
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

export function formatTime(seconds: number): string {
    const total = Math.round(seconds);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
}

const decimalsOf = (value: number, limit: number) =>
    trimDecimal(value, limit).split('.')[1]?.length ?? 0;

/**
 * The decimals a row needs anywhere from 0 to 200, so a value keeps its precision (and nearly its
 * width) while the stat is scrubbed: `5.30s` stays `5.30s` instead of turning into `5.3s`.
 */
function fieldDigits(at: (statValue: number) => number, format: Format) {
    const limit = maxDecimals[format.unit];
    let digits = 0;
    for (let statValue = 0; statValue <= MAX_STAT && digits < limit; statValue += 1) {
        digits = Math.max(
            digits,
            decimalsOf(transformNumericValue(at(statValue), format.unit), limit),
        );
    }
    return digits;
}

export function formatValue(
    value: number,
    format: Format,
    tone: Tone = 'on',
    digits?: number,
): Cell {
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
    const shown = formatDecimal(
        magnitude,
        digits ?? format.decimals ?? decimalsOf(magnitude, maxDecimals[format.unit]),
    );
    const text = prefix + shown + unitSuffix;
    // Trailing zeros are precision, not rounding: 5.30s is exact for 5.3.
    if (Number(shown) === cleanNumber(magnitude)) return { text, tone };
    return { text, tone, exact: prefix + cleanNumber(magnitude) + unitSuffix };
}

/** A multiplier in a breakdown: ×0.364. */
export const times = (value: number): Cell => formatValue(value, { unit: 'scalar' });
export const plain = (text: string): Cell => ({ text, tone: 'on' });

/** The same value in PvE and in PvP. */
export const both = (cell: Cell): ActivityCells => [cell, cell];

export const perActivity = (build: (activity: ActivityMode) => Cell | null): ActivityCells =>
    activities.map(build) as unknown as [Cell | null, Cell | null];

/** Enhanced values count from 101. */
export const enhancedTone = (statValue: number): Tone => (statValue > 100 ? 'gold' : 'off');

export const head = (
    label: string,
    options: Partial<Omit<Extract<Line, { kind: 'head' }>, 'kind' | 'label'>> = {},
): Line => ({ kind: 'head', label, tone: 'on', columns: ['PvE', 'PvP'], ...options });

export type RowOptions = Partial<Omit<Row, 'kind' | 'label' | 'cells'>>;
export const row = (
    label: string,
    cells: readonly (Cell | null)[],
    options: RowOptions = {},
): Row => ({ kind: 'row', label, cells, ...options });

/** The stat values to compare with: ten points below and above, inside the stat's range. */
export function neighborValues(value: number, max: number): number[] {
    return [value - 10, value + 10]
        .map((next) => Math.min(max, Math.max(0, next)))
        .filter((next) => next !== value);
}

/**
 * A value that the stat decides, in PvE and in PvP. `at` returns null for an activity where it
 * does not apply. With Compare on, it also lists the values ten points below and above.
 */
export function statRow(
    stat: Stat,
    points: number,
    label: string,
    at: (activity: ActivityMode, statValue: number) => number | null,
    baseFormat: Format,
    config: RenderConfig,
    { tone = () => 'on', ...options }: RowOptions & { tone?: (statValue: number) => Tone } = {},
): Row {
    const format = mergeFormat(baseFormat, config.lineFormats?.[rowKey(stat, label)]);
    const digits =
        format.decimals ??
        Math.max(
            ...activities.map((activity) =>
                fieldDigits((statValue) => at(activity, statValue) ?? 0, format),
            ),
        );
    const cells = (statValue: number) =>
        perActivity((activity) => {
            const value = at(activity, statValue);
            return value === null ? null : formatValue(value, format, tone(statValue), digits);
        });
    const current = cells(points);
    const compare = config.compare
        ? neighborValues(points, MAX_STAT)
              .map((value) => ({
                  label: formatPhrase('compare.at', { value, stat }, config.phrases),
                  cells: cells(value),
              }))
              .filter(({ cells: near }) =>
                  near.some((cell, index) => cell?.text !== current[index]?.text),
              )
        : [];
    return row(label, current, {
        ...options,
        formattable: true,
        ...(compare.length ? { compare } : {}),
    });
}

/** One field of a stat, sampled at a stat value. */
export const field = (stat: Stat, key: string) => (statValue: number) =>
    fieldValue(stat, key, statValue);

/**
 * Marks everything above an override as replaced, separately in PvE and in PvP. Where an override
 * sets the value the ability already has, it changes nothing, so it is left out.
 */
export function markReplaced(all: Step[]): Step[] {
    const current: (string | undefined)[] = [];
    const steps = all.flatMap((step) => {
        const cells = step.cells.map((cell, column) => {
            if (!cell || cell.text === current[column]) return null;
            current[column] = cell.text;
            return cell;
        }) as unknown as ActivityCells;
        return cells.some(Boolean) ? [{ ...step, cells }] : [];
    });
    return steps.map((step, index) => ({
        ...step,
        cells: step.cells.map((cell, column) =>
            cell && steps.slice(index + 1).some((later) => later.override && later.cells[column])
                ? { ...cell, replaced: true }
                : cell,
        ) as unknown as ActivityCells,
    }));
}
