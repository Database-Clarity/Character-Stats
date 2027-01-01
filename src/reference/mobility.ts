import {
    activityValue,
    aimingWalkSpeedPenalty,
    movementJumpHeight,
    movementSpeed,
    movementWeapon,
    type ActivityMode,
    type MovementValueRange,
} from '../core/calc';
import { evaluateCurve } from '../core/curves';
import type {
    MovementDirection,
    MovementEffect,
    MovementEffectType,
    MovementPosture,
} from '../core/entities';
import { formatMovementSpeed, trimDecimal as trim } from '../core/format';
import { movement } from './data';
import { guardianIcons } from './icons';
import {
    both,
    head,
    perActivity,
    plain,
    row,
    times,
    type Cell,
    type Effect,
    type Line,
    type RenderConfig,
    type Row,
    type Step,
} from './lines';
import {
    displayName,
    equippedWeapons,
    heldWeapon,
    heldWeaponInput,
    resolveMovement,
    type Loadout,
    type ResolvedSource,
    type SourceItem,
} from './loadout';
import { formatPhrase, scopePhraseKey } from './phrases';
import { entityFieldName, explain, explainLocale, splitName } from './terms';

type Mod = Extract<Line, { kind: 'mod' }>;
type Phrases = Readonly<Record<string, string>> | undefined;

const { Rules } = movement;
const meters = formatMovementSpeed;
const characterOf = (loadout: Loadout) =>
    movement.Classes.find(({ Name }) => Name === loadout.guardian)!;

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

const range = (min: string, max: string, phrases: Phrases) =>
    min === max ? min : formatPhrase('value.range', { min, max }, phrases);

const additive = new Set<MovementEffectType>(['Mobility', 'StrafeAdditive', 'CrouchAdditive']);

/** An effect's amount with its unit, or nothing when it changes nothing. */
function amountText(type: MovementEffectType, value: number): string | undefined {
    if (type === 'SprintBoost') return value ? meters(value) + ' m/s' : undefined;
    if (!additive.has(type)) return value === 1 ? undefined : '×' + trim(value, 4);
    if (!value) return undefined;
    const signed = (value < 0 ? '−' : '+') + trim(Math.abs(value), 2);
    return type === 'Mobility' ? signed : signed + ' m/s';
}

/** One movement effect: the data's name for it, which movement it reaches, and the amount. */
function effectOf(
    { Type, Posture }: MovementEffect,
    value: number,
    baseSprint: number,
    phrases: Phrases,
): Effect | undefined {
    const amount = amountText(Type, value);
    if (!amount) return undefined;
    if (Type === 'Mobility') return { name: Type, value: amount };
    let scope = formatPhrase(scopePhraseKey(Type), {}, phrases);
    // A floor at or below the class's own sprint speed is real, but it gains nothing.
    if (Type === 'SprintBoost' && value <= baseSprint)
        scope = formatPhrase('scope.noGain', { scope, base: meters(baseSprint) }, phrases);
    if (Posture)
        scope = formatPhrase('scope.posture', { scope, posture: Posture.toLowerCase() }, phrases);
    return { name: splitName(Type), scope, value: amount };
}

/** What the held weapon does to walking and jumping besides the movement source of its perk. */
function weaponEffects(loadout: Loadout, phrases: Phrases): Effect[] {
    const input = heldWeaponInput(loadout);
    const effects = (input && movementWeapon(movement, input)?.Effects) ?? [];
    return effects.flatMap(({ Type, Values }): Effect[] => {
        if (Type === 'AimingWalkSpeedPenalty') return [];
        const sorted = [...Values].sort((a, b) => a - b);
        const [min, max] = [sorted[0]!, sorted.at(-1)!];
        return [
            Type === 'WalkSpeedPenalty'
                ? {
                      name: splitName(Type),
                      scope: formatPhrase('scope.byHandling', {}, phrases),
                      value: '−' + range(trim(min * 100, 1), trim(max * 100, 1), phrases) + '%',
                  }
                : {
                      name: splitName(Type),
                      scope: formatPhrase('scope.byMobility', {}, phrases),
                      value: '×' + range(trim(min, 3), trim(max, 3), phrases),
                  },
        ];
    });
}

/** One line per active movement source, and what the held weapon does by itself. */
export function mobilityMods(loadout: Loadout, config: RenderConfig = {}): Mod[] {
    const { phrases, localeOverrides, baseLocale } = config;
    const { BaseSprintSpeed } = characterOf(loadout);
    const mods = resolveMovement(loadout)
        .filter(({ active }) => active)
        .map((source): Mod => {
            const { stacks, values } = effectValues(source);
            const label = source.items.map(({ name }) => name).join(' + ');
            const note = [source.perk, stacks > 1 ? '×' + stacks : ''].filter(Boolean).join(' ');
            return {
                kind: 'mod',
                label,
                items: source.items,
                ...(note ? { note } : {}),
                explain: explainLocale(
                    displayName(source.entry.Name),
                    'Movement.Sources.' + source.entry.Hash + '.Description',
                    ['Movement.Sources[]'],
                    localeOverrides,
                    baseLocale,
                ),
                effects: values.flatMap(({ effect, value }) => {
                    const text = effectOf(effect, value, BaseSprintSpeed, phrases);
                    return text ? [text] : [];
                }),
            };
        });
    const effects = weaponEffects(loadout, phrases);
    const held = heldWeapon(loadout);
    if (!held || !effects.length) return mods;
    // The held weapon's own perk is one entry with what the weapon does, not a second one.
    const own = mods.find(({ label }) => label === held.name);
    if (own) own.effects = [...own.effects, ...effects];
    else
        mods.push({
            kind: 'mod',
            label: held.name,
            items: [{ name: held.name, icon: held.icon }],
            explain: explainLocale(
                held.name,
                'Movement.WalkSpeedPenalty',
                ['Movement.Weapons[]'],
                localeOverrides,
                baseLocale,
            ),
            effects,
        });
    return mods;
}

const speedInput = (loadout: Loadout, activity: ActivityMode) => {
    const weapon = heldWeaponInput(loadout);
    return {
        classHash: characterOf(loadout).ClassHash,
        activity,
        sources: resolveMovement(loadout).flatMap(({ active, input }) => (active ? [input] : [])),
        ...(weapon ? { weapon } : {}),
    };
};

/** Hidden Mobility in each activity, after every active source and the cap. */
export const mobilityTotals = (loadout: Loadout): Record<ActivityMode, number> => ({
    PVE: movementJumpHeight(speedInput(loadout, 'PVE'), movement).mobility,
    PVP: movementJumpHeight(speedInput(loadout, 'PVP'), movement).mobility,
});

interface Lane {
    direction: MovementDirection;
    posture: MovementPosture;
    sprint?: boolean;
}

/** The effect types that reach a lane, in the order `movementSpeed` applies them. */
function laneEffects({ direction, posture, sprint }: Lane): MovementEffectType[] {
    const strafe = direction !== 'Forward';
    const crouched = posture === 'Crouched';
    if (sprint)
        return [
            'SprintBoost',
            'SprintMultiplier',
            'ForwardMultiplier',
            'LongitudinalMultiplier',
            'GroundedMultiplier',
        ];
    return [
        ...(strafe ? (['StrafeAdditive'] as const) : []),
        ...(crouched ? (['CrouchAdditive'] as const) : []),
        ...(strafe ? [] : (['ForwardMultiplier'] as const)),
        direction === 'Sideways' ? 'SidewaysMultiplier' : 'LongitudinalMultiplier',
        ...(strafe ? (['StrafeMultiplier'] as const) : []),
        ...(crouched ? (['CrouchMultiplier'] as const) : []),
        'GroundedMultiplier',
    ];
}

const joined = (items: SourceItem[]) => items.map(({ name }) => name).join(' + ');

/** The items whose effects reach a row, each once. */
function unique(items: SourceItem[]): SourceItem[] {
    return items.filter(
        (item, index) => items.findIndex(({ name }) => name === item.name) === index,
    );
}

function speedRow(loadout: Loadout, label: string, lane: Lane, config: RenderConfig): Row {
    const { phrases, localeOverrides, baseLocale } = config;
    const { direction, posture, sprint = false } = lane;
    const character = characterOf(loadout);
    const active = resolveMovement(loadout).filter((source) => source.active);
    const results = { PVE: run('PVE'), PVP: run('PVP') };
    function run(activity: ActivityMode) {
        return movementSpeed({ ...speedInput(loadout, activity), ...lane, sprint }, movement);
    }
    const strafe = direction !== 'Forward';
    const crouched = posture === 'Crouched';
    const reaching = (types: MovementEffectType[]) =>
        types.flatMap((type) =>
            active.flatMap((source) =>
                effectValues(source)
                    .values.filter(
                        ({ effect, value }) =>
                            effect.Type === type &&
                            (!effect.Posture || effect.Posture === posture) &&
                            amountText(type, value) !== undefined &&
                            (type !== 'SprintBoost' || value > character.BaseSprintSpeed),
                    )
                    .map(({ value }) => ({ type, source, value })),
            ),
        );
    const effects = reaching(laneEffects(lane));
    const held = heldWeapon(loadout);
    const penalty = sprint
        ? undefined
        : weaponEffects(loadout, phrases).find(({ name }) => name === 'Walk Speed Penalty');
    const steps: Step[] = [
        sprint
            ? {
                  source: character.Name,
                  field: entityFieldName('Class', 'BaseSprintSpeed'),
                  cells: both(plain(meters(character.BaseSprintSpeed))),
              }
            : {
                  source:
                      results.PVE.mobility === results.PVP.mobility
                          ? results.PVE.mobility + ' Mobility'
                          : 'Mobility',
                  field: entityFieldName('Rules', 'WalkSpeed'),
                  cells: perActivity((activity) =>
                      plain(
                          meters(
                              evaluateCurve(Rules.WalkSpeed, results[activity].mobility, [0, 100]),
                          ),
                      ),
                  ),
              },
        ...(strafe
            ? [
                  {
                      source: direction,
                      field: entityFieldName('Rules', 'StrafeMultiplier'),
                      cells: both(times(Rules.StrafeMultiplier)),
                  },
              ]
            : []),
        ...(crouched
            ? [
                  {
                      source: posture,
                      field: entityFieldName('Rules', 'CrouchMultiplier'),
                      cells: both(times(Rules.CrouchMultiplier)),
                  },
              ]
            : []),
        ...effects.map(({ type, source, value }) => ({
            source: joined(source.items),
            icon: source.items[0]!.icon,
            field: splitName(type),
            override: true,
            cells: both(plain(amountText(type, value)!.replace(' m/s', ''))),
        })),
        ...(penalty && held
            ? [
                  {
                      source: held.name,
                      icon: held.icon,
                      field: penalty.name,
                      override: true,
                      cells: both(plain(penalty.value)),
                  },
              ]
            : []),
        ...(results.PVE.cappedBy || results.PVP.cappedBy
            ? [
                  {
                      source: formatPhrase('step.speedCap', {}, phrases),
                      field: '',
                      cells: perActivity((activity) => {
                          const cap = results[activity].cappedBy;
                          return cap ? plain('max ' + meters(Rules[cap])) : null;
                      }),
                  },
              ]
            : []),
    ];
    const localeKey = sprint
        ? 'SprintSpeed'
        : crouched
          ? 'CrouchSpeed'
          : strafe
            ? 'StrafeSpeed'
            : 'WalkSpeed';
    const mobility = sprint ? [] : reaching(['Mobility']);
    const changedBy = unique([
        ...[...mobility, ...effects].flatMap(({ source }) => source.items),
        ...(penalty && held ? [{ name: held.name, icon: held.icon }] : []),
    ]);
    return row(
        label,
        perActivity((activity): Cell => {
            const { speed, speedMax, cappedBy } = results[activity];
            return {
                text: range(meters(speed), meters(speedMax ?? speed), phrases),
                tone: 'on',
                ...(cappedBy ? { capped: true } : {}),
            };
        }),
        {
            explain: explainLocale(
                label,
                'Movement.' + localeKey,
                sprint ? ['Movement.Classes[].BaseSprintSpeed'] : ['Movement.Rules.WalkSpeed'],
                localeOverrides,
                baseLocale,
            ),
            steps,
            ...(changedBy.length ? { changedBy } : {}),
        },
    );
}

const penaltyText = ({ min, max }: MovementValueRange, phrases: Phrases) =>
    '−' + range(trim(min * 100, 1), trim(max * 100, 1), phrases) + '%';

export function mobilityLines(loadout: Loadout, config: RenderConfig): Line[] {
    const { phrases, localeOverrides, baseLocale } = config;
    const character = characterOf(loadout);
    const active = resolveMovement(loadout).filter((source) => source.active);
    const weapon = heldWeaponInput(loadout);
    const held = heldWeapon(loadout);
    const aiming = weapon && aimingWalkSpeedPenalty(movement, weapon);
    const jump = {
        PVE: movementJumpHeight(speedInput(loadout, 'PVE'), movement),
        PVP: movementJumpHeight(speedInput(loadout, 'PVP'), movement),
    };
    const wielded = equippedWeapons(loadout);
    const mobilitySources = active.flatMap((source) =>
        effectValues(source)
            .values.filter(({ effect, value }) => effect.Type === 'Mobility' && value)
            .map(({ value }) => ({ source, value })),
    );
    const base = (activity: ActivityMode) => activityValue(character.BaseMobility, activity);
    const bonus = mobilitySources.reduce((total, { value }) => total + value, 0);
    const over = (activity: ActivityMode) => base(activity) + bonus > Rules.MaxMobility;
    const baseName = entityFieldName('Class', 'BaseMobility');
    const jumpItems = unique([
        ...mobilitySources.flatMap(({ source }) => source.items),
        ...active
            .filter((source) =>
                effectValues(source).values.some(
                    ({ effect, value }) => effect.Type === 'JumpHeightMultiplier' && value !== 1,
                ),
            )
            .flatMap(({ items }) => items),
        ...(held && weaponEffects(loadout, phrases).some(({ name }) => name.includes('Jump'))
            ? [{ name: held.name, icon: held.icon }]
            : []),
    ]);
    const jumpRow = (
        label: string,
        localeId: string,
        keys: string[],
        text: (a: ActivityMode) => string,
    ) =>
        row(
            label,
            perActivity((activity) => plain(text(activity))),
            {
                explain: explainLocale(
                    label,
                    'Movement.' + localeId,
                    keys.map((key) => 'Movement.Rules.' + key),
                    localeOverrides,
                    baseLocale,
                ),
                ...(jumpItems.length ? { changedBy: jumpItems } : {}),
            },
        );
    const mods = mobilityMods(loadout, config);
    const directions = ['Forward', 'Backward', 'Sideways'] as const;
    return [
        head('Hidden Mobility'),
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
        row(
            'Effective Mobility',
            perActivity((activity) => ({
                ...plain(String(jump[activity].mobility)),
                ...(over(activity) ? { capped: true } : {}),
            })),
            {
                strong: true,
                explain: explain('Effective Mobility', 'Mobility', 'Movement.Rules.MaxMobility'),
                steps: [
                    {
                        source: character.Name + ' class',
                        icon: guardianIcon(character.Name),
                        field: baseName,
                        explain: explain(
                            baseName,
                            'Class.BaseMobility',
                            'Movement.Classes[].BaseMobility',
                        ),
                        cells: perActivity((activity) => plain(String(base(activity)))),
                    },
                    ...mobilitySources.map(({ source, value }) => ({
                        source: joined(source.items),
                        icon: source.items[0]!.icon,
                        field: 'Mobility',
                        explain: explain(
                            'Mobility',
                            'Movement.Mobility',
                            'Movement.Sources[].Effects[]',
                        ),
                        override: true,
                        cells: both(plain(amountText('Mobility', value)!)),
                    })),
                ],
            },
        ),
        ...(mods.length ? [head('Active Movement Sources', { columns: [] }), ...mods] : []),
        head('Standing', { hint: 'm/s' }),
        ...directions.map((direction) =>
            speedRow(loadout, direction, { direction, posture: 'Standing' }, config),
        ),
        speedRow(
            loadout,
            'Sprint',
            { direction: 'Forward', posture: 'Standing', sprint: true },
            config,
        ),
        ...(aiming
            ? [
                  row('ADS Walk Speed Penalty', both(plain(penaltyText(aiming, phrases))), {
                      explain: explainLocale(
                          'ADS Walk Speed Penalty',
                          'Movement.AimingWalkSpeedPenalty',
                          ['Movement.Weapons[].Effects[]'],
                          localeOverrides,
                          baseLocale,
                      ),
                      changedBy: [{ name: held!.name, icon: held!.icon }],
                  }),
              ]
            : []),
        head('Crouched', { hint: 'm/s' }),
        ...directions.map((direction) =>
            speedRow(loadout, 'Crouched ' + direction, { direction, posture: 'Crouched' }, config),
        ),
        head('Ground Jump Height', { hint: 'm' }),
        jumpRow('Tap', 'TapJumpHeight', ['TapJumpHeight'], (activity) =>
            meters(jump[activity].tap),
        ),
        jumpRow(
            'Hold, 30 FPS to Uncapped',
            'HoldJumpHeight',
            ['HoldJumpHeightMin', 'HoldJumpHeightMax'],
            (activity) =>
                range(meters(jump[activity].holdMin), meters(jump[activity].holdMax), phrases),
        ),
    ];
}

const guardianIcon = (name: string) => ({
    src: guardianIcons[name as keyof typeof guardianIcons],
    mask: true as const,
});
