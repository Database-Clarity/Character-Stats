import {
    activityValue,
    calculateChunkEnergy,
    chargeScaling,
    effectiveSuperDuration,
    loadoutActiveRegen,
    loadoutCooldown,
    loadoutSuperEnergyGain,
    matchesRule,
    overrideHashes,
    type ActivityMode,
} from '../core/calc';
import type {
    Ability,
    ActivityValue,
    Override,
    OverrideRule,
    SuperAbility,
    SuperOverride,
    SuperOverrideRule,
} from '../core/entities';
import { trimDecimal as trim } from '../core/format';
import { formatChargeList, renderTooltip, resolveLocale, type LocaleData } from '../core/locale';
import { isSubclassHash } from '../core/subclasses';
import { MAX_STAT, fieldValue, locale, movement, stats, type Stat, type StatId } from './data';
import type { ValueFormatOverride } from './draft';
import { iconFor, type Icon } from './icons';
import {
    both,
    enhancedTone,
    field,
    formatValue,
    head,
    markReplaced,
    perActivity,
    plain,
    row,
    statRow,
    times,
    type Cell,
    type Format,
    type Line,
    type RenderConfig,
    type RowOptions,
    type Step,
} from './lines';
import {
    activities,
    displayName,
    equippedOverrides,
    loadoutOptions,
    ruleContext,
    selectedAbility,
    type Loadout,
} from './loadout';
import { mobilityLines, mobilityTotals } from './mobility';
import { formatPhrase } from './phrases';
import { entityFieldName, explain, statFieldName, type Explanation } from './terms';

export type { Line } from './lines';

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
    /** What the stat does, from its `Overview` text. Mobility has it in `summary` instead. */
    about?: Explanation;
    /** The equipped ability, shown under the stat name with its icon. */
    subtitle?: string;
    subtitleIcon?: Icon;
    lines: Line[];
    /**
     * The stat's text from `locale/en.json` with every placeholder filled in for this loadout,
     * one entry per paragraph. It opens the tooltip.
     */
    summary: string[];
    /** Structured locale entries behind `summary`, used by WYSIWYG-lite editing. */
    summaryEntries: SummaryEntry[];
}

export interface TooltipOptions {
    /**
     * Adds the values ten points below and above. With them, a stat within ten points of 101
     * previews its enhanced rows. Defaults to false.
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

/** Every tooltip opens with who the data is from, as Clarity's usage policy asks of partners. */
export const CREDIT = 'Provided by Clarity';

/**
 * Whether a stat's enhanced rows are worth a section: the stat is above 100, or the values ten
 * points above are shown and reach 101. Below that every enhanced value would read as zero.
 */
export const showsEnhanced = (statValue: number, compare = false) =>
    statValue > 100 || (compare && statValue + 10 > 100);

/**
 * Ability cooldowns are in seconds, so the breakdown under them can be checked by hand. Supers
 * take minutes, so they and their base cooldowns are both in minutes and seconds.
 */
const cooldownFormat = (stat: AbilityStat): Format =>
    stat === 'Super' ? { unit: 'time' } : { unit: 'seconds', decimals: 1 };
const scalar: Format = { unit: 'scalar' };
const percent: Format = { unit: 'percent' };
const bonusPercent: Format = { unit: 'percent', sign: '+' };
const seconds = (value: number): Cell => formatValue(value, { unit: 'seconds' });

const baseHead = (label: string, { phrases }: RenderConfig) =>
    head(label, { hint: formatPhrase('hint.base', {}, phrases) });

/** The section's heading. Until the stat itself passes 100, it previews the values above it. */
const enhancedHead = (statValue: number, { phrases }: RenderConfig) =>
    head(
        'Enhanced',
        statValue > 100
            ? { hint: formatPhrase('hint.enhancedActive', {}, phrases), tone: 'gold' }
            : { hint: formatPhrase('hint.enhancedInactive', {}, phrases), tone: 'off' },
    );

/** A row for one stat field, named by the registry and explained under the field's own path. */
function fieldRow(
    stat: Stat,
    points: number,
    { key, pvpKey, only }: { key: string; pvpKey?: string; only?: ActivityMode },
    format: Format,
    config: RenderConfig,
    enhanced = false,
) {
    const keys = pvpKey ? [key, pvpKey] : [key];
    const label = statFieldName(stat, key);
    // A PvE and PvP pair shares one explanation, under the name without the prefix.
    const term = stat + '.' + (pvpKey ? key.replace(/^PVE/, '') : key);
    return statRow(
        stat,
        points,
        label,
        (activity, statValue) =>
            only && only !== activity
                ? null
                : fieldValue(stat, activity === 'PVP' && pvpKey ? pvpKey : key, statValue),
        format,
        config,
        {
            explain: explain(label, term, ...keys.map((name) => stat + '.' + name)),
            ...(enhanced ? { tone: enhancedTone } : {}),
        },
    );
}

/** A `PVE…` and `PVP…` field pair as one row. */
const pair = (name: string) => ({ key: 'PVE' + name, pvpKey: 'PVP' + name });

function healthLines(loadout: Loadout, enhanced: boolean, config: RenderConfig): Line[] {
    const points = loadout.points.Health;
    const constant = (key: string) => fieldValue('Health', key, 0);
    const bonus = field('Health', 'PVEBonusShieldHP');
    const hp: Format = { unit: 'hp' };
    const show = (spec: Parameters<typeof fieldRow>[2], format: Format, gold = false) =>
        fieldRow('Health', points, spec, format, config, gold);
    const step = (key: string, term: string, cells: Step['cells'], data: string[]): Step => {
        const name = statFieldName('Health', key);
        return { source: name, field: '', explain: explain(name, term, ...data), cells };
    };
    // Through 100 the base values apply, so the base rows leave once the enhanced ones show.
    const recharge = (['Delay', 'Speed'] as const).map((part) => {
        const format: Format = { unit: part === 'Delay' ? 'seconds' : 'rate' };
        const key = 'ShieldRecharge' + part;
        const label = statFieldName('Health', key);
        return statRow(
            'Health',
            points,
            label,
            (_, statValue) => fieldValue('Health', statValue > 100 ? key : 'Base' + key, statValue),
            format,
            config,
            {
                explain: explain(label, 'Health.' + key, 'Health.Base' + key, 'Health.' + key),
                tone: (statValue) => (statValue > 100 ? 'gold' : 'on'),
            },
        );
    });
    return [
        baseHead('Base', config),
        statRow(
            'Health',
            points,
            'Total HP',
            (activity, statValue) =>
                constant(activity + 'HealthHP') +
                constant('BaseShieldHP') +
                (activity === 'PVE' ? bonus(statValue) : 0),
            hp,
            config,
            {
                strong: true,
                explain: explain('Total HP', 'Health.Total'),
                steps: [
                    step(
                        'PVEHealthHP',
                        'Health.HealthHP',
                        perActivity((activity) => formatValue(constant(activity + 'HealthHP'), hp)),
                        ['Health.PVEHealthHP', 'Health.PVPHealthHP'],
                    ),
                    step(
                        'BaseShieldHP',
                        'Health.BaseShieldHP',
                        both(formatValue(constant('BaseShieldHP'), { unit: 'hp', sign: '+' })),
                        ['Health.BaseShieldHP'],
                    ),
                    ...(points > 100
                        ? [
                              step(
                                  'PVEBonusShieldHP',
                                  'Health.PVEBonusShieldHP',
                                  [
                                      formatValue(bonus(points), { unit: 'hp', sign: '+' }, 'gold'),
                                      null,
                                  ],
                                  ['Health.PVEBonusShieldHP'],
                              ),
                          ]
                        : []),
                ],
            },
        ),
        show({ key: 'PVEDamageResistance', only: 'PVE' }, { unit: 'percent', decimals: 2 }),
        show({ key: 'OrbOfPowerHealthRestore' }, hp),
        show({ key: 'FlinchResistance' }, percent),
        show({ key: 'HealthRegenDelay' }, { unit: 'seconds' }),
        show({ key: 'HealthRegenSpeed' }, { unit: 'rate' }),
        ...(enhanced
            ? [
                  enhancedHead(points, config),
                  show({ key: 'PVEBonusShieldHP', only: 'PVE' }, { unit: 'hp', sign: '+' }, true),
              ]
            : []),
        ...recharge,
    ];
}

const classHashes = new Set(movement.Classes.map(({ ClassHash }) => ClassHash));

/** Names an override the way the deck does, saying when it comes with the class or subclass. */
const overrideLabel = ({ Hash, Name }: Override | SuperOverride) =>
    displayName(Name) +
    (classHashes.has(Hash) ? ' class' : isSubclassHash(Hash) ? ' subclass' : '');

type AbilityStat = 'Melee' | 'Grenade' | 'Super' | 'Class';
type Rule = OverrideRule & SuperOverrideRule;
type RuleField = Exclude<keyof Rule, 'Match'>;

interface RuleEffect {
    override: Override | SuperOverride;
    rule: Rule;
}

/** The rules of every equipped override that reach this ability, in the order the core applies. */
function matchingRules(
    loadout: Loadout,
    stat: AbilityStat,
    ability: Ability | SuperAbility,
): RuleEffect[] {
    const overrides = equippedOverrides(loadout, stat);
    const active = overrideHashes(overrides);
    const context = ruleContext(loadout);
    return overrides.flatMap((override) =>
        (override.Rules as Rule[])
            .filter((rule) => matchesRule(rule.Match, ability, context, active))
            .map((rule) => ({ override, rule })),
    );
}

/** A highlighted breakdown line for each rule that sets this field. */
function ruleSteps(
    rules: RuleEffect[],
    stat: AbilityStat,
    key: Exclude<RuleField, 'ExtraCharges'>,
    cell: (value: number, activity: ActivityMode) => Cell | null,
): Step[] {
    return rules.flatMap(({ override, rule }): Step[] => {
        const value = rule[key] as ActivityValue | undefined;
        if (!value) return [];
        const cells = perActivity((activity) => {
            const amount = activityValue(value, activity);
            return amount === undefined ? null : cell(amount, activity);
        });
        if (cells.every((entry) => entry === null)) return [];
        const name = entityFieldName('Rule', key);
        return [
            {
                source: overrideLabel(override),
                icon: iconFor(override.Hash),
                field: name,
                explain: explain(name, 'Rule.' + key, stat + '.Overrides[].Rules[].' + key),
                override: true,
                cells,
            },
        ];
    });
}

/** A multiplier of 1 changes nothing, so it has no line. */
const factor = (value: number) => (value === 1 ? null : times(value));

/** From the base cooldown to the passive cooldown, in the order the core applies everything. */
function cooldownSteps(
    loadout: Loadout,
    stat: AbilityStat,
    ability: Ability | SuperAbility,
    rules: RuleEffect[],
    { phrases }: RenderConfig,
): Step[] {
    const points = loadout.points[stat];
    const entity = stat === 'Super' ? 'SuperAbility' : 'Ability';
    const baseName = entityFieldName(entity, 'BaseCooldown');
    const duration = (value: number) => formatValue(value, cooldownFormat(stat));
    const steps = markReplaced([
        {
            source: displayName(ability.Name),
            icon: iconFor(ability.Hash),
            field: baseName,
            explain: explain(
                baseName,
                entity + '.BaseCooldown',
                stat + '.Abilities[].BaseCooldown',
            ),
            cells: perActivity((activity) =>
                duration(activityValue(ability.BaseCooldown, activity)),
            ),
        },
        ...ruleSteps(rules, stat, 'CooldownOverride', duration),
    ]);
    steps.push(...ruleSteps(rules, stat, 'Scalar', factor));
    if (stat !== 'Super') {
        const stated = fieldValue(stat, 'CooldownScalars', points);
        const name = statFieldName(stat, 'CooldownScalars');
        steps.push({
            source: formatPhrase('step.stat', { value: points, stat }, phrases),
            field: name,
            explain: explain(name, 'CooldownScalars', stat + '.CooldownScalars'),
            cells: both(times(stated)),
        });
        // Each bonus adds to the recharge rate. Its line shows what that does to the cooldown.
        const rate = { PVE: 1 / stated, PVP: 1 / stated };
        const gain = fieldValue(stat, 'EnergyGainScalar', points);
        for (const key of ['FlatRegenBonus', 'ScaledRegenBonus'] as const) {
            steps.push(
                ...ruleSteps(rules, stat, key, (bonus, activity) => {
                    const before = rate[activity];
                    rate[activity] += key === 'ScaledRegenBonus' ? bonus * gain : bonus;
                    return times(before / rate[activity]);
                }).map((entry, index) => {
                    const sources = rules.filter(({ rule }) => rule[key]);
                    const value = sources[index]!.rule[key]!;
                    const amount = value.pve ?? value.pvp!;
                    return { ...entry, field: entry.field + ' +' + trim(amount, 3) };
                }),
            );
        }
    }
    const crucible = fieldValue(stat, 'PVPCooldownScalar', 0);
    if (crucible !== 1) {
        const name = statFieldName(stat, 'PVPCooldownScalar', true);
        steps.push({
            source: formatPhrase('step.crucible', {}, phrases),
            field: name,
            explain: explain(name, 'PVPCooldownScalar', stat + '.PVPCooldownScalar'),
            cells: [null, times(crucible)],
        });
    }
    return steps;
}

/** An ability's own energy scalar and every override that replaces it. */
function ownScalarSteps(
    stat: AbilityStat,
    ability: Ability | SuperAbility,
    rules: RuleEffect[],
    entity: 'Ability' | 'SuperAbility',
    key: 'ChunkEnergyScalar' | 'ActiveRegenScalar',
    overrideKey: 'ChunkEnergyOverride' | 'ActiveRegenOverride',
): Step[] {
    const name = entityFieldName(entity, key);
    const value = (ability as Ability & SuperAbility)[key];
    return markReplaced([
        {
            source: displayName(ability.Name),
            icon: iconFor(ability.Hash),
            field: name,
            explain: explain(name, entity + '.' + key, stat + '.Abilities[].' + key),
            cells: perActivity((activity) => times(activityValue(value, activity))),
        },
        ...ruleSteps(rules, stat, overrideKey, times),
    ]);
}

const resolveText = (
    id: string,
    localeOverrides?: Readonly<Record<string, string>>,
    sourceLocale: LocaleData = locale,
) =>
    localeOverrides && Object.hasOwn(localeOverrides, id)
        ? localeOverrides[id]
        : resolveLocale(sourceLocale, id);

/** Whether an ability's stored charges change how fast the next one recharges. */
const chargesScale = (charges: readonly number[]) => charges.some((rate) => rate !== charges[0]);

/** How many charges the loadout stores, and what adds to them. Abilities with one have no row. */
function chargeRow(
    stat: AbilityStat,
    ability: Ability,
    rules: RuleEffect[],
    total: number,
): Line[] {
    if (total < 2) return [];
    const own = ability.ChargeBasedScaling?.length || 1;
    const extraName = entityFieldName('Rule', 'ExtraCharges');
    const extras = rules.flatMap(({ override, rule }): Step[] =>
        rule.ExtraCharges
            ? [
                  {
                      source: overrideLabel(override),
                      icon: iconFor(override.Hash),
                      field: extraName,
                      explain: explain(
                          extraName,
                          'Rule.ExtraCharges',
                          stat + '.Overrides[].Rules[].ExtraCharges',
                      ),
                      override: true,
                      cells: both(plain('+' + rule.ExtraCharges)),
                  },
              ]
            : [],
    );
    return [
        row('Maximum Charges', both(plain(String(total))), {
            strong: true,
            explain: explain('Maximum Charges', 'Charges'),
            steps: [
                {
                    source: displayName(ability.Name),
                    icon: iconFor(ability.Hash),
                    field: 'Own Charges',
                    explain: explain(
                        'Own Charges',
                        'Ability.Charges',
                        stat + '.Abilities[].ChargeBasedScaling',
                    ),
                    cells: both(plain(String(own))),
                },
                ...extras,
            ],
        }),
    ];
}

function abilityLines(
    loadout: Loadout,
    stat: 'Melee' | 'Grenade' | 'Class',
    enhanced: boolean,
    config: RenderConfig,
): Line[] {
    const { phrases } = config;
    const { source } = stats[stat];
    const points = loadout.points[stat];
    const ability = selectedAbility(loadout, stat) as Ability;
    const rules = matchingRules(loadout, stat, ability);
    const cooldown = (activity: ActivityMode, statValue: number) =>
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
    const chargeName = entityFieldName('Ability', 'ChargeBasedScaling');
    const gainName = statFieldName(stat, 'EnergyGainScalar');
    const computed = (
        label: string,
        term: string,
        at: (activity: ActivityMode, statValue: number) => number,
        format: Format,
        options: RowOptions,
    ) =>
        statRow(stat, points, label, at, format, config, {
            strong: true,
            explain: explain(label, term),
            ...options,
        });
    const lines: Line[] = [
        baseHead('Base', config),
        computed('Passive Cooldown', 'PassiveCooldown', cooldown, cooldownFormat(stat), {
            steps: cooldownSteps(loadout, stat, ability, rules, config),
        }),
        ...chargeRow(stat, ability, rules, charges.length),
        ...(chargesScale(charges) ? charges.slice(1) : []).map((rate, index) => {
            const label = formatPhrase('step.chargesStored', { count: index + 1 }, phrases);
            return computed(
                label,
                'Ability.ChargeBasedScaling',
                (activity, statValue) => cooldown(activity, statValue) / rate,
                cooldownFormat(stat),
                {
                    steps: [
                        {
                            source: displayName(ability.Name),
                            icon: iconFor(ability.Hash),
                            field: chargeName,
                            explain: explain(
                                chargeName,
                                'Ability.ChargeBasedScaling',
                                stat + '.Abilities[].ChargeBasedScaling',
                            ),
                            cells: both(plain('÷' + trim(rate, 3))),
                        },
                    ],
                },
            );
        }),
        computed(
            'Chunk Energy Gain',
            'ChunkEnergy',
            (activity, statValue) => chunk(activity) * gain(statValue),
            scalar,
            {
                steps: [
                    ...ownScalarSteps(
                        stat,
                        ability,
                        rules,
                        'Ability',
                        'ChunkEnergyScalar',
                        'ChunkEnergyOverride',
                    ),
                    {
                        source: formatPhrase('step.stat', { value: points, stat }, phrases),
                        field: gainName,
                        explain: explain(gainName, 'EnergyGainScalar', stat + '.EnergyGainScalar'),
                        cells: both(times(gain(points))),
                    },
                ],
            },
        ),
    ];
    if (!enhanced) return lines;
    const show = (spec: Parameters<typeof fieldRow>[2], format: Format) =>
        fieldRow(stat, points, spec, format, config, true);
    lines.push(enhancedHead(points, config));
    if (stat === 'Class')
        lines.push(
            show(pair('OvershieldHP'), { unit: 'hp', sign: '+' }),
            fieldRow(stat, points, pair('OvershieldDamageResistance'), percent, config),
        );
    lines.push(
        show(
            pair(stat === 'Class' ? 'ClassAbilityDamageIncrease' : stat + 'DamageIncrease'),
            bonusPercent,
        ),
    );
    if (stat === 'Grenade' && displayName(ability.Name) === 'Grapple')
        lines.push(show({ key: 'PVEGrappleMeleeBossDamageIncrease', only: 'PVE' }, bonusPercent));
    return lines;
}

function superLines(loadout: Loadout, enhanced: boolean, config: RenderConfig): Line[] {
    const { phrases } = config;
    const { source } = stats.Super;
    const points = loadout.points.Super;
    const ability = selectedAbility(loadout, 'Super') as SuperAbility;
    const rules = matchingRules(loadout, 'Super', ability);
    const options = (activity: ActivityMode) => loadoutOptions(loadout, activity);
    const gain = (activity: ActivityMode) =>
        fieldValue(
            'Super',
            activity === 'PVP' ? 'PVPEnergyGainScalar' : 'EnergyGainScalar',
            points,
        );
    const gainName = statFieldName('Super', 'EnergyGainScalar');
    const gainStep = (twice: boolean): Step => ({
        source: formatPhrase('step.stat', { value: points, stat: 'Super' }, phrases),
        field: twice ? formatPhrase('step.twice', { field: gainName }, phrases) : gainName,
        explain: explain(
            gainName,
            twice ? 'SuperEnergyGainTwice' : 'SuperEnergyGainScalar',
            'Super.EnergyGainScalar',
            'Super.PVPEnergyGainScalar',
        ),
        cells: perActivity((activity) => {
            const cell = times(gain(activity));
            return twice ? { ...cell, text: cell.text + '²' } : cell;
        }),
    });
    const computed = (
        label: string,
        term: string,
        at: (activity: ActivityMode, statValue: number) => number,
        format: Format,
        steps: Step[],
        gold = false,
    ) =>
        statRow('Super', points, label, at, format, config, {
            strong: true,
            explain: explain(label, term),
            steps,
            ...(gold ? { tone: enhancedTone } : {}),
        });
    const lines: Line[] = [
        baseHead('Base', config),
        computed(
            'Passive Cooldown',
            'SuperCooldown',
            (activity, statValue) =>
                loadoutCooldown(source, ability, statValue, options(activity)).cooldown,
            cooldownFormat('Super'),
            cooldownSteps(loadout, 'Super', ability, rules, config),
        ),
        computed(
            'Super Energy from Damage Dealt',
            'SuperDamageEnergy',
            (activity, statValue) =>
                loadoutActiveRegen(source, ability, statValue, options(activity)),
            scalar,
            [
                ...ownScalarSteps(
                    'Super',
                    ability,
                    rules,
                    'SuperAbility',
                    'ActiveRegenScalar',
                    'ActiveRegenOverride',
                ),
                gainStep(true),
            ],
        ),
        computed(
            'Super Energy from Orbs, Perks and Mods',
            'SuperOrbEnergy',
            (activity, statValue) =>
                loadoutSuperEnergyGain(source, ability, statValue, options(activity)),
            scalar,
            [gainStep(false), ...ruleSteps(rules, 'Super', 'EnergyGainMultiplier', factor)],
        ),
    ];
    if (!enhanced) return lines;
    lines.push(
        enhancedHead(points, config),
        fieldRow(
            'Super',
            points,
            { key: 'SuperDamageIncrease', pvpKey: 'PVPSuperDamageIncrease' },
            bonusPercent,
            config,
            true,
        ),
    );
    if (ability.BaseDuration !== undefined) {
        const baseName = entityFieldName('SuperAbility', 'BaseDuration');
        const increaseName = statFieldName('Super', 'SuperDurationIncrease');
        lines.push(
            computed(
                'Super Duration',
                'SuperDuration',
                (_, statValue) => effectiveSuperDuration(source, ability, statValue)!,
                { unit: 'seconds', decimals: 1 },
                [
                    {
                        source: displayName(ability.Name),
                        icon: iconFor(ability.Hash),
                        field: baseName,
                        explain: explain(
                            baseName,
                            'SuperAbility.BaseDuration',
                            'Super.Abilities[].BaseDuration',
                        ),
                        cells: both(seconds(ability.BaseDuration)),
                    },
                    {
                        source: formatPhrase(
                            'step.stat',
                            { value: points, stat: 'Super' },
                            phrases,
                        ),
                        field: increaseName,
                        explain: explain(
                            increaseName,
                            'Super.SuperDurationIncrease',
                            'Super.SuperDurationIncrease',
                        ),
                        cells: both(
                            formatValue(
                                fieldValue('Super', 'SuperDurationIncrease', points),
                                bonusPercent,
                            ),
                        ),
                    },
                ],
                true,
            ),
        );
    }
    return lines;
}

function weaponsLines(loadout: Loadout, enhanced: boolean, config: RenderConfig): Line[] {
    const points = loadout.points.Weapons;
    const show = (spec: Parameters<typeof fieldRow>[2], format: Format, gold = false) =>
        fieldRow('Weapons', points, spec, format, config, gold);
    const shorter: Format = { unit: 'percent', sign: '−' };
    return [
        baseHead('Base', config),
        show({ key: 'ReloadSpeed' }, shorter),
        show({ key: 'Handling' }, shorter),
        show({ key: 'NonBossDamageIncrease', only: 'PVE' }, bonusPercent),
        ...(enhanced
            ? [
                  enhancedHead(points, config),
                  show({ key: 'SpecialDamageIncrease', only: 'PVE' }, bonusPercent, true),
                  show({ key: 'PowerDamageIncrease', only: 'PVE' }, bonusPercent, true),
                  show({ key: 'PVPDamageIncrease', only: 'PVP' }, bonusPercent, true),
                  // Ammo bricks have one size in PvP and Gambit, so the chance does nothing there.
                  show({ key: 'LargeAmmoBrickChance', only: 'PVE' }, percent, true),
              ]
            : []),
    ];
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

function armorLines(loadout: Loadout, stat: Stat, enhanced: boolean, config: RenderConfig): Line[] {
    switch (stat) {
        case 'Health':
            return healthLines(loadout, enhanced, config);
        case 'Super':
            return superLines(loadout, enhanced, config);
        case 'Weapons':
            return weaponsLines(loadout, enhanced, config);
        default:
            return abilityLines(loadout, stat, enhanced, config);
    }
}

function mobilityModel(loadout: Loadout, config: RenderConfig): TooltipModel {
    const character = movement.Classes.find(({ Name }) => Name === loadout.guardian)!;
    const totals = mobilityTotals(loadout);
    const classId = 'Movement.Classes.' + character.ClassHash + '.Description';
    const summaryEntries = [
        { localeId: 'Movement.Overview', label: 'Overview' },
        { localeId: classId, label: character.Name + ' baseline' },
    ].flatMap((entry): SummaryEntry[] => {
        const template = resolveText(entry.localeId, config.localeOverrides, config.baseLocale);
        return template === undefined
            ? []
            : [{ ...entry, template, paragraphs: template.split('\n\n') }];
    });
    return {
        stat: 'Mobility',
        value: totals.PVE,
        ...(totals.PVP === totals.PVE ? {} : { pvpValue: totals.PVP }),
        max: movement.Rules.MaxMobility,
        enhanced: false,
        hidden: true,
        lines: mobilityLines(loadout, config),
        summary: summaryEntries.flatMap((entry) => entry.paragraphs),
        summaryEntries,
    };
}

/**
 * Everything one stat does for this loadout, in PvE and in PvP at once: the stat's locale text,
 * then the lines of a single tooltip.
 */
export function buildTooltip(
    loadout: Loadout,
    stat: StatId,
    {
        compare = false,
        baseLocale = locale,
        localeOverrides,
        phrases,
        lineFormats,
    }: TooltipOptions = {},
): TooltipModel {
    const config: RenderConfig = {
        compare,
        baseLocale,
        ...(localeOverrides ? { localeOverrides } : {}),
        ...(phrases ? { phrases } : {}),
        ...(lineFormats ? { lineFormats } : {}),
    };
    if (stat === 'Mobility') return mobilityModel(loadout, config);
    const value = loadout.points[stat];
    const ability =
        stat === 'Health' || stat === 'Weapons' ? undefined : selectedAbility(loadout, stat);
    const icon = ability && iconFor(ability.Hash);
    const summaryEntries = summaryEntriesForStat(loadout, stat, localeOverrides, baseLocale);
    const overview = renderStatLocaleEntry(loadout, stat, 'Overview', localeOverrides, baseLocale);
    return {
        stat,
        value,
        max: MAX_STAT,
        enhanced: value > 100,
        hidden: false,
        ...(overview
            ? {
                  about: {
                      title: stat,
                      text: overview.paragraphs.join('\n\n'),
                      localeId: overview.localeId,
                  },
              }
            : {}),
        ...(ability ? { subtitle: displayName(ability.Name) } : {}),
        ...(icon ? { subtitleIcon: icon } : {}),
        lines: armorLines(loadout, stat, showsEnhanced(value, compare), config),
        summary: summaryEntries.flatMap((entry) => entry.paragraphs),
        summaryEntries,
    };
}
