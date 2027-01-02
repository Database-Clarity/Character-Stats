import { useId, useMemo } from 'react';
import {
    parseTemplate,
    placeholderOptions,
    renderTooltip,
    resolveLocale,
    validatePlaceholders,
    type Ability,
    type StatSource,
    type StatSpec,
    type SuperAbility,
} from '../../core';
import { useEditor } from '../state/store';
import { LOCALE_FILE } from '../state/paths';
import { updateLocaleText } from '../state/localeText';
import { StatusText } from './EditorPrimitives';
import { TemplateEditor } from './TemplateEditor';
import {
    findMatchingPreviewAbility,
    findUnresolvedPlaceholders,
    splitUnresolvedPlaceholders,
} from './previewData';

/** The shared preview ability of a text page, so an entry can offer a better match. */
export interface LocalePreviewAbilities {
    abilityName: string | undefined;
    abilities: readonly (Ability | SuperAbility)[];
    abilityNameOf(ability: Ability | SuperAbility): string | undefined;
    onSelectAbility(index: number): void;
}

/** True when a stat value changes what this stat's text renders (curves or cooldown scalars). */
export function previewUsesStat(spec: StatSpec, source: StatSource): boolean {
    return (
        spec.fields.some((field) => field.kind === 'curve') ||
        source.Fields.CooldownScalars !== undefined
    );
}

export function LocaleTextField({
    id,
    label,
    source,
    spec,
    statValue,
    context,
    preview,
}: {
    id: string;
    /** Readable title for the textarea's accessible name; defaults to the locale ID. */
    label?: string;
    source: StatSource;
    spec: StatSpec;
    statValue: number;
    context: Record<string, string | number>;
    preview?: LocalePreviewAbilities | undefined;
}) {
    const errorId = useId();
    const { locale, dispatch } = useEditor();
    const text = resolveLocale(locale, id) ?? '';
    const options = useMemo(() => placeholderOptions(id, spec), [id, spec]);
    const issues = validatePlaceholders(
        text,
        spec.fields.map((field) => field.key),
        `locale.${id}`,
    );
    const rendered = renderTooltip(text, source, spec, statValue, context);
    const unresolved = findUnresolvedPlaceholders(rendered).length;
    // Only searched when this entry has gaps and no errors (the footer then offers a switch).
    const match = useMemo(
        () =>
            preview && unresolved > 0 && issues.length === 0
                ? findMatchingPreviewAbility(
                      text,
                      source,
                      spec,
                      statValue,
                      preview.abilities,
                      preview.abilityNameOf,
                  )
                : -1,
        [preview, unresolved, issues.length, text, source, spec, statValue],
    );
    const matchAbility = match >= 0 ? preview?.abilities[match] : undefined;
    const contextName = typeof context.AbilityName === 'string' ? context.AbilityName : undefined;
    const previewName = preview?.abilityName ?? contextName ?? 'This preview';
    // The caption names what the preview is computed from ("Towering Barricade · Class 100"):
    // the ability, and the stat value only where it changes the text.
    const caption = [
        preview?.abilityName ?? contextName,
        previewUsesStat(spec, source) ? `${spec.name} ${statValue}` : undefined,
    ]
        .filter(Boolean)
        .join(' · ');
    const setText = (next: string) =>
        dispatch({ type: 'set', file: LOCALE_FILE, value: updateLocaleText(locale, id, next) });
    const sampleOf = (token: string) => {
        const sample = renderTooltip(token, source, spec, statValue, context);
        return findUnresolvedPlaceholders(sample).length ? undefined : sample;
    };
    return (
        <>
            <div className="text-entry">
                <div className="text-source">
                    <h4>English source</h4>
                    <TemplateEditor
                        label={label ?? id}
                        value={text}
                        onChange={setText}
                        options={options}
                        sampleOf={sampleOf}
                        invalid={issues.length > 0}
                        describedBy={errorId}
                    />
                </div>
                <div className="preview-column">
                    <h4>
                        Live preview
                        {caption && <span className="preview-caption-context">· {caption}</span>}
                    </h4>
                    <div className="tooltip-preview">
                        {splitUnresolvedPlaceholders(rendered).map((part, index) =>
                            part.unresolved ? (
                                <span key={index} className="preview-unresolved">
                                    {part.text}
                                </span>
                            ) : (
                                part.text
                            ),
                        )}
                    </div>
                </div>
            </div>
            {/* Reserved footer: placeholder errors replace the resting count in place (J17). */}
            <p
                id={errorId}
                className={`text-entry-footer ${issues.length ? 'error' : 'muted'}${
                    !issues.length && unresolved > 0 ? ' has-unresolved' : ''
                }`}
                role="status"
            >
                <StatusText
                    tone={issues.length ? 'error' : undefined}
                    text={
                        issues.length
                            ? issues.map((issue) => issue.message).join(' · ')
                            : unresolved > 0
                              ? `${previewName} has no data for ${unresolved} inserted value${unresolved === 1 ? '' : 's'}`
                              : placeholderSummary(text)
                    }
                />
                {!issues.length && matchAbility && preview && (
                    <button
                        type="button"
                        className="preview-switch"
                        onClick={() => preview.onSelectAbility(match)}
                    >
                        Preview with {preview.abilityNameOf(matchAbility) ?? matchAbility.Name}
                    </button>
                )}
            </p>
        </>
    );
}

/** Resting footer text: how many placeholders the entry uses (all of them valid). */
function placeholderSummary(text: string): string {
    const count = parseTemplate(text).filter(({ kind }) => kind === 'token').length;
    return count === 0
        ? 'No inserted values'
        : `${count} inserted value${count === 1 ? '' : 's'}, all valid`;
}
