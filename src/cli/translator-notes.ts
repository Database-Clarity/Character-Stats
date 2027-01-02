import {
    FORMATTING_TOKENS,
    isRecord,
    optionFor,
    parseTemplate,
    placeholderOptions,
    renderTooltip,
    statRegistry,
    type Ability,
    type LocaleData,
    type MovementSource,
    type SourceSet,
    type StatSource,
    type SuperAbility,
} from '../core';
import { tooltipAbilityContext } from '../editor/components/previewData';

/** Everything below this line in a string's Crowdin context is rewritten after each upload. */
export const NOTE_START = '— Automatic notes (write your own above this line) —';

export type TranslatorNotes = Record<string, string>;

const where: Readonly<Record<string, (stat: string) => string>> = {
    Overview: (stat) => `Explains what the ${stat} stat does, at any value.`,
    BaseStatTooltip: (stat) =>
        `The tooltip of the ${stat} stat while its value is between 0 and 100.`,
    EnhancedStatTooltip: (stat) =>
        `The tooltip of the ${stat} stat while its value is between 101 and 200. It replaces the text for 0 to 100.`,
};

const movementWhere: Readonly<Record<string, string>> = {
    Overview: 'Explains the hidden Mobility stat.',
    WalkSpeed: 'Explains the walking speed in a list of movement speeds.',
    StrafeSpeed: 'Explains the speed when walking backward or sideways.',
    CrouchSpeed: 'Explains the crouched speed.',
    SprintSpeed: 'Explains the sprint speed.',
    WalkSpeedPenalty: 'Explains why heavy weapons slow the player down.',
    AimingWalkSpeedPenalty: 'Explains how much slower the player walks while aiming.',
    TapJumpHeight: 'Explains the height of a jump when the button is only tapped.',
    HoldJumpHeight: 'Explains the height of a jump when the button is held.',
};

/** Words that have an official translation in the game, as they are written in the English text. */
const gameTerms = [
    'Orbs of Power',
    'Flinch Resistance',
    'Recharge Delay',
    'Recharge Rate',
    'Overshield',
    'Shields',
    'Reload Speed',
    'Reload',
    'Handling',
    'Minor',
    'Elite',
    'Minibosses',
    'Champions',
    'Bosses',
    'Melee Ability',
    'Grenade Ability',
    'Class Ability',
    'Super Ability',
    'Super Energy',
    'Grapple',
    'Well of Radiance',
    'Ward of Dawn',
    'Mobility',
    'Lightweight',
    'Moving Target',
    'MIDA Synergy',
    'MIDA Multi-Tool',
    'Submachine Gun',
    'Shotgun',
    'Sidearm',
    'Hand Cannon',
    'Machine Gun',
    'Rocket Launcher',
    'Primary',
    'Special',
    'Power weapon',
    'Hunter',
    'Titan',
    'Warlock',
];

function* strings(value: LocaleData, path: string[] = []): Generator<[string, string]> {
    for (const [key, entry] of Object.entries(value)) {
        if (typeof entry === 'string') yield [[...path, key].join('.'), entry];
        else if (isRecord(entry)) yield* strings(entry, [...path, key]);
    }
}

const isTimed = (ability: Ability | SuperAbility) =>
    'BaseDuration' in ability && ability.BaseDuration !== undefined;

/** The stat, value and ability an example is worked out with: one whose text has every value. */
function example(id: string, sources: SourceSet) {
    const charges = id === 'ChargeBasedScaling';
    const name = charges ? 'Melee' : id.split('.')[0];
    const spec = statRegistry.find((entry) => entry.name === name);
    const source = sources.stats.find((entry) => entry.Name === name) as StatSource | undefined;
    if (!spec || !source) return undefined;
    const abilities = (source.Abilities ?? []) as (Ability | SuperAbility)[];
    const ability =
        abilities.find(({ Hash }) => id.includes('.' + Hash + '.')) ??
        (charges
            ? abilities.find(
                  (entry) =>
                      'ChargeBasedScaling' in entry &&
                      (entry.ChargeBasedScaling?.length ?? 0) > 1 &&
                      entry.ChargeBasedScaling!.some((scalar) => scalar !== 1),
              )
            : abilities.find((entry) => isTimed(entry) === id.endsWith('DurationTooltip')));
    const value = /Enhanced/.test(id) ? 150 : 70;
    const abilityName = ability?.Name.replace(/ - .*$/, '');
    const context = tooltipAbilityContext(source, ability, value, abilityName);
    for (const [key, entry] of Object.entries(context))
        if (typeof entry === 'number') context[key] = Number(entry.toFixed(1));
    return {
        value,
        abilityName,
        render: (text: string) => renderTooltip(text, source, spec, value, context),
        options: placeholderOptions(id, spec),
    };
}

function placeOf(id: string, movement: MovementSource): { where: string; item?: string } {
    const [root = '', group = '', hash = ''] = id.split('.');
    if (id === 'ChargeBasedScaling')
        return {
            where: 'Added to the tooltip of an ability that recharges faster while it holds charges.',
        };
    if (id.endsWith('EnhancedDurationTooltip'))
        return {
            where: 'Added to the tooltip of the Super stat above 100, for Supers that last longer with it.',
        };
    if (root !== 'Movement') return { where: where[group]?.(root) ?? `Part of the ${root} stat.` };
    if (group === 'Classes') {
        const name =
            movement.Classes.find((entry) => String(entry.ClassHash) === hash)?.Name ?? 'class';
        return { where: `The Mobility and sprint speed a ${name} starts with.`, item: name };
    }
    if (group === 'Sources') {
        const name = movement.Sources.find((entry) => String(entry.Hash) === hash)?.Name ?? 'item';
        const short = name.replace(/ \(.*\)$/, '');
        return { where: `What ${short} does to movement.`, item: short };
    }
    return { where: movementWhere[group] ?? 'Explains a movement value.' };
}

/**
 * For every English string: where players read it, how it comes out with real numbers, what each
 * placeholder stands for and which words have an official translation in the game.
 */
export function translatorNotes(english: LocaleData, sources: SourceSet): TranslatorNotes {
    const notes: TranslatorNotes = {};
    for (const [id, text] of strings(english)) {
        const place = placeOf(id, sources.movement);
        const tokens = parseTemplate(text).filter((segment) => segment.kind === 'token');
        const sample = tokens.length ? example(id, sources) : undefined;
        const lines = [
            'Where: ' + place.where + ' Shown in Destiny 2 companion apps and websites.',
        ];
        if (sample) {
            const at = id === 'ChargeBasedScaling' ? '' : ` at ${sample.value}`;
            const using = sample.abilityName ? ` with ${sample.abilityName}` : '';
            lines.push('', `Example${at}${using}:`, sample.render(text));
            lines.push(
                '',
                'Placeholders. Copy each one exactly and put it where your sentence needs it:',
            );
            const listed = new Set<string>();
            for (const token of tokens) {
                if (listed.has(token.text)) continue;
                listed.add(token.text);
                const label = optionFor(sample.options, token.key, token.text)?.label;
                lines.push(
                    token.key === 'Enhancement'
                        ? `• ${token.text} = the label “${FORMATTING_TOKENS.Enhancement}”, which apps show in gold`
                        : `• ${token.text} = ${sample.render(token.text)}${label ? ` (${label})` : ''}`,
                );
            }
            if (/\}\}\{\{(Percent|HP|Time|PercentPerSecond)\}\}/.test(text))
                lines.push(
                    'The unit is a placeholder of its own, so you can add a space before it or move it.',
                );
        }
        if (/\d\|[+\d]/.test(text) || text.includes('ChargeList'))
            lines.push(
                '',
                'Lists such as 1|2|3 belong together in order: the first number goes with the first, and so on. Keep the | signs.',
            );
        const terms = gameTerms.filter(
            (term, index) =>
                text.includes(term) &&
                // "Reload Speed" already covers "Reload".
                !gameTerms
                    .slice(0, index)
                    .some((longer) => longer.includes(term) && text.includes(longer)),
        );
        const names = [...new Set([...(place.item ? [place.item] : []), ...terms])];
        if (names.length)
            lines.push('', 'Use the game’s own translation for: ' + names.join(', ') + '.');
        if (/\bADS\b/.test(text)) lines.push('ADS means aiming down sights.');
        notes[id] = lines.join('\n');
    }
    return notes;
}

/** Puts the automatic notes under whatever people wrote in the context themselves. */
export function mergeContext(current: string | null | undefined, note: string): string {
    const own = (current ?? '').split(NOTE_START)[0]!.trimEnd();
    return (own ? own + '\n\n' : '') + NOTE_START + '\n' + note;
}

export interface CrowdinString {
    id: number;
    text: unknown;
    identifier?: string | null;
    context?: string | null;
}

const normalize = (identifier: string) =>
    identifier
        .split(/\s*(?:->|::|[./\\])\s*/)
        .filter(Boolean)
        .join('.')
        .toLowerCase();

/** The contexts to change, and the English strings Crowdin has no match for. */
export function planContexts(
    strings: readonly CrowdinString[],
    notes: TranslatorNotes,
    english: LocaleData,
): { updates: { id: number; context: string }[]; missing: string[] } {
    const byIdentifier = new Map(
        strings.flatMap((entry) =>
            entry.identifier ? [[normalize(entry.identifier), entry] as const] : [],
        ),
    );
    const texts = new Map(stringEntries(english));
    const updates: { id: number; context: string }[] = [];
    const missing: string[] = [];
    for (const [id, note] of Object.entries(notes)) {
        const sameText = strings.filter((entry) => entry.text === texts.get(id));
        // Two strings with the same words cannot be told apart by them.
        const match =
            byIdentifier.get(normalize(id)) ?? (sameText.length === 1 ? sameText[0] : undefined);
        if (!match) {
            missing.push(id);
            continue;
        }
        const context = mergeContext(match.context, note);
        if (context !== match.context) updates.push({ id: match.id, context });
    }
    return { updates, missing };
}

const stringEntries = (english: LocaleData) => [...strings(english)];
