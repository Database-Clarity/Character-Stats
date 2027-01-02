import {
    activityValue,
    aimingWalkSpeedPenalty,
    movementJumpHeight,
    movementSpeed,
    movementWeapon,
    type ActivityMode,
    type MovementValueRange,
} from '../core/calc';
import { MOBILITY_DOMAIN } from '../core/entities';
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
    type ActivityCells,
    type Line,
    type RenderConfig,
    type Row,
    type Step,
} from './lines';
import {
    activities,
    equippedWeapons,
    heldWeapon,
    heldWeaponInput,
    resolveMovement,
    type Loadout,
    type ResolvedSource,
    type SourceItem,
} from './loadout';
import { formatPhrase } from './phrases';
import { entityFieldName, explain, explainLocale, splitName } from './terms';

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
    if (type === 'SprintBoost') return value ? meters(value) : undefined;
    if (!additive.has(type)) return value === 1 ? undefined : '×' + trim(value, 4);
    return value ? (value < 0 ? '−' : '+') + trim(Math.abs(value), 2) : undefined;
}

/** What the held weapon takes off the walking speed by itself: a range while Handling is unknown. */
function walkPenalty(loadout: Loadout, phrases: Phrases): string | undefined {
    const input = heldWeaponInput(loadout);
    const effect =
        input &&
        movementWeapon(movement, input)?.Effects.find(({ Type }) => Type === 'WalkSpeedPenalty');
    if (!effect) return undefined;
    return penaltyText(
        { min: Math.min(...effect.Values), max: Math.max(...effect.Values) },
        phrases,
    );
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

const postures = ['Standing', 'Crouched'] as const satisfies readonly MovementPosture[];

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

/** One direction's speed, standing and crouched. Its steps are in the explanation. */
function speedRow(
    loadout: Loadout,
    label: string,
    activity: ActivityMode,
    lane: Omit<Lane, 'posture'>,
    config: RenderConfig,
): Row {
    const { phrases, localeOverrides, baseLocale } = config;
    const { direction, sprint = false } = lane;
    const character = characterOf(loadout);
    const active = resolveMovement(loadout).filter((source) => source.active);
    const strafe = direction !== 'Forward';
    // Nobody sprints crouched, so that column stays empty.
    const perPosture = (build: (posture: MovementPosture) => Cell | null): ActivityCells =>
        postures.map((posture) =>
            sprint && posture === 'Crouched' ? null : build(posture),
        ) as unknown as ActivityCells;
    const run = (posture: MovementPosture) =>
        movementSpeed({ ...speedInput(loadout, activity), direction, posture, sprint }, movement);
    const standing = run('Standing');
    const results = { Standing: standing, Crouched: sprint ? standing : run('Crouched') };
    const reaches = (
        posture: MovementPosture,
        { Type, Posture }: MovementEffect,
        value: number,
    ): boolean =>
        laneEffects({ direction, posture, sprint }).includes(Type) &&
        (!Posture || Posture === posture) &&
        amountText(Type, value) !== undefined &&
        (Type !== 'SprintBoost' || value > character.BaseSprintSpeed);
    // In the order the core applies them. The crouched lane has every type the standing one has.
    const order = laneEffects({ direction, posture: sprint ? 'Standing' : 'Crouched', sprint });
    const effects = order.flatMap((type) =>
        active.flatMap((source) =>
            effectValues(source)
                .values.filter(
                    ({ effect, value }) =>
                        effect.Type === type &&
                        postures.some((posture) => reaches(posture, effect, value)),
                )
                .map(({ effect, value }) => ({ effect, source, value })),
        ),
    );
    const held = heldWeapon(loadout);
    const penalty = sprint ? undefined : walkPenalty(loadout, phrases);
    const { mobility } = results.Standing;
    const steps: Step[] = [
        sprint
            ? {
                  source: character.Name,
                  field: entityFieldName('Class', 'BaseSprintSpeed'),
                  cells: perPosture(() => plain(meters(character.BaseSprintSpeed))),
              }
            : {
                  source: mobility + ' Mobility',
                  field: entityFieldName('Rules', 'WalkSpeed'),
                  cells: perPosture(() =>
                      plain(meters(evaluateCurve(Rules.WalkSpeed, mobility, [0, 100]))),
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
        ...(sprint
            ? []
            : [
                  {
                      source: 'Crouched',
                      field: entityFieldName('Rules', 'CrouchMultiplier'),
                      cells: [null, times(Rules.CrouchMultiplier)] as const,
                  },
              ]),
        ...effects.map(({ effect, source, value }) => ({
            source: joined(source.items),
            icon: source.items[0]!.icon,
            field: splitName(effect.Type),
            override: true,
            cells: perPosture((posture) =>
                reaches(posture, effect, value) ? plain(amountText(effect.Type, value)!) : null,
            ),
        })),
        ...(penalty && held
            ? [
                  {
                      source: held.name,
                      icon: held.icon,
                      field: 'Walk Speed Penalty',
                      override: true,
                      cells: both(plain(penalty)),
                  },
              ]
            : []),
        ...((sprint ? [postures[0]] : postures).some((posture) => results[posture].cappedBy)
            ? [
                  {
                      source: formatPhrase('step.speedCap', {}, phrases),
                      field: '',
                      cells: perPosture((posture) => {
                          const cap = results[posture].cappedBy;
                          return cap ? plain('max ' + meters(Rules[cap])) : null;
                      }),
                  },
              ]
            : []),
    ];
    const mobilityItems = sprint
        ? []
        : active.filter((source) =>
              effectValues(source).values.some(
                  ({ effect, value }) => effect.Type === 'Mobility' && value,
              ),
          );
    const changedBy = unique([
        ...[...mobilityItems, ...effects.map(({ source }) => source)].flatMap(({ items }) => items),
        ...(penalty && held ? [{ name: held.name, icon: held.icon }] : []),
    ]);
    const walking = strafe ? 'StrafeSpeed' : 'WalkSpeed';
    return row(
        label,
        perPosture((posture): Cell => {
            const { speed, speedMax, cappedBy } = results[posture];
            return {
                text: range(meters(speed), meters(speedMax ?? speed), phrases),
                tone: 'on',
                ...(cappedBy ? { capped: true } : {}),
            };
        }),
        {
            explain: explainLocale(
                label,
                sprint
                    ? ['Movement.SprintSpeed']
                    : [
                          'Movement.' + walking,
                          'Movement.CrouchSpeed',
                          ...(penalty ? ['Movement.WalkSpeedPenalty'] : []),
                      ],
                sprint ? ['Movement.Classes[].BaseSprintSpeed'] : ['Movement.Rules.WalkSpeed'],
                localeOverrides,
                baseLocale,
            ),
            steps,
            stepColumns: postures,
            changedBy,
        },
    );
}

function penaltyText({ min, max }: MovementValueRange, phrases: Phrases) {
    return '−' + range(trim(min * 100, 1), trim(max * 100, 1), phrases) + '%';
}

/** The jump from the ground, tapped and held, with what the loadout does to it. */
function jumpRow(
    loadout: Loadout,
    label: string,
    activity: ActivityMode,
    config: RenderConfig,
): Row {
    const { phrases, localeOverrides, baseLocale } = config;
    const { tap, holdMin, holdMax, mobility } = movementJumpHeight(
        speedInput(loadout, activity),
        movement,
    );
    const height = (key: 'TapJumpHeight' | 'HoldJumpHeightMin' | 'HoldJumpHeightMax') =>
        evaluateCurve(Rules[key], mobility, [0, 100]);
    const own = {
        tap: height('TapJumpHeight'),
        min: height('HoldJumpHeightMin'),
        max: height('HoldJumpHeightMax'),
    };
    const active = resolveMovement(loadout).filter((source) => source.active);
    const having = (type: MovementEffectType) =>
        active
            .filter((source) =>
                effectValues(source).values.some(
                    ({ effect, value }) =>
                        effect.Type === type && amountText(type, value) !== undefined,
                ),
            )
            .flatMap(({ items }) => items);
    const factors = [tap / own.tap, holdMin / own.min, holdMax / own.max] as const;
    const held = heldWeapon(loadout);
    const input = heldWeaponInput(loadout);
    const weaponJump =
        input &&
        movementWeapon(movement, input)?.Effects.some(({ Type }) => Type.includes('JumpHeight'));
    const jumpItems = unique([
        ...having('JumpHeightMultiplier'),
        ...(held && weaponJump ? [{ name: held.name, icon: held.icon }] : []),
    ]);
    const factor = (value: number) => trim(value, 3);
    const steps: Step[] = [
        {
            source: mobility + ' Mobility',
            field: 'Jump Height',
            cells: [
                plain(meters(own.tap)),
                plain(range(meters(own.min), meters(own.max), phrases)),
            ],
        },
        ...(jumpItems.length
            ? [
                  {
                      source: joined(jumpItems),
                      icon: jumpItems[0]!.icon,
                      field: 'Jump Height Multiplier',
                      override: true,
                      cells: [
                          plain('×' + factor(factors[0])),
                          plain('×' + range(factor(factors[1]), factor(factors[2]), phrases)),
                      ] as const,
                  },
              ]
            : []),
    ];
    return row(
        label,
        [plain(meters(tap)), plain(range(meters(holdMin), meters(holdMax), phrases))],
        {
            explain: explainLocale(
                label,
                ['Movement.TapJumpHeight', 'Movement.HoldJumpHeight'],
                ['TapJumpHeight', 'HoldJumpHeightMin', 'HoldJumpHeightMax'].map(
                    (key) => 'Movement.Rules.' + key,
                ),
                localeOverrides,
                baseLocale,
            ),
            steps,
            stepColumns: ['Tap', 'Hold'],
            changedBy: unique([...having('Mobility'), ...jumpItems]),
        },
    );
}

/**
 * Hidden Mobility, then every speed in one table and the jump under it. PvE and PvP are listed
 * apart only where the class's baseline makes them differ.
 */
export function mobilityLines(loadout: Loadout, config: RenderConfig): Line[] {
    const { phrases, localeOverrides, baseLocale } = config;
    const character = characterOf(loadout);
    const active = resolveMovement(loadout).filter((source) => source.active);
    const weapon = heldWeaponInput(loadout);
    const held = heldWeapon(loadout);
    const aiming = weapon && aimingWalkSpeedPenalty(movement, weapon);
    const totals = mobilityTotals(loadout);
    const split = Boolean(config.splitMobility) || totals.PVE !== totals.PVP;
    const wielded = equippedWeapons(loadout);
    const mobilitySources = active.flatMap((source) =>
        effectValues(source)
            .values.filter(({ effect, value }) => effect.Type === 'Mobility' && value)
            .map(({ value }) => ({ source, value })),
    );
    const base = (activity: ActivityMode) => activityValue(character.BaseMobility, activity);
    const bonus = mobilitySources.reduce((total, { value }) => total + value, 0);
    const over = (activity: ActivityMode) => base(activity) + bonus > MOBILITY_DOMAIN[1];
    const baseName = entityFieldName('Class', 'BaseMobility');
    const groups = split ? activities : (['PVE'] as const);
    const named = (label: string, activity: ActivityMode) =>
        split ? label + ' in ' + (activity === 'PVE' ? 'PvE' : 'PvP') : label;
    return [
        head('Mobility'),
        // Only the readied weapon counts, so with two equipped the tooltip offers the switch.
        ...(wielded.length > 1
            ? [
                  {
                      kind: 'held' as const,
                      label: 'Held Weapon',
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
                ...plain(String(totals[activity])),
                ...(over(activity) ? { capped: true } : {}),
            })),
            {
                strong: true,
                explain: explain('Effective Mobility', 'Mobility'),
                steps: [
                    {
                        source: character.Name,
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
        ...groups.flatMap((activity) => [
            head(named('Speed', activity) + ' (m/s)', { columns: [...postures] }),
            ...(['Forward', 'Backward', 'Sideways'] as const).map((direction) =>
                speedRow(loadout, direction, activity, { direction }, config),
            ),
            speedRow(loadout, 'Sprint', activity, { direction: 'Forward', sprint: true }, config),
        ]),
        ...(aiming
            ? [
                  head('While Aiming', { columns: [] }),
                  row('Walking Speed', [plain(penaltyText(aiming, phrases))], {
                      explain: explainLocale(
                          'Walking Speed While Aiming',
                          ['Movement.AimingWalkSpeedPenalty'],
                          ['Movement.Weapons[].Effects[]'],
                          localeOverrides,
                          baseLocale,
                      ),
                      changedBy: [{ name: held!.name, icon: held!.icon }],
                  }),
              ]
            : []),
        head('Ground Jump (m)', { columns: ['Tap', 'Hold'] }),
        ...groups.map((activity) =>
            jumpRow(loadout, named('Jump Height', activity), activity, config),
        ),
    ];
}

const guardianIcon = (name: string) => ({
    src: guardianIcons[name as keyof typeof guardianIcons],
    mask: true as const,
});
