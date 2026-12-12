import { useState } from 'react';
import {
    localeFields,
    localeId,
    resolveLocale,
    type LocaleData,
    type StatSource,
    type StatSpec,
} from '../../core';
import { useEditor } from '../state/store';
import { LOCALE_FILE } from '../state/paths';
import { localeEntryLabel, localeTextIds, updateLocaleText } from '../state/localeText';
import { useManifest } from '../manifest';
import { isPreviewAbility, previewCollections, tooltipAbilityContext } from './previewData';
import { Collapse, FieldName, LongPage, Modified, StatControl } from './EditorPrimitives';
import { LocaleTextField } from './LocaleTextField';
export function TextEditor({
    spec,
    source,
    entrySource,
    movementKeys,
}: {
    spec: StatSpec;
    source: StatSource;
    entrySource: Record<string, unknown>;
    movementKeys?: readonly string[];
}) {
    const { locale, originalValues, dispatch } = useEditor(),
        [statValue, setStatValue] = useState(100),
        [abilityIndex, setAbilityIndex] = useState(0);
    const { lookup, status } = useManifest();
    const saved = (originalValues[LOCALE_FILE] ?? {}) as LocaleData;
    const abilities = previewCollections(source).abilities.filter(isPreviewAbility),
        ability = abilities[abilityIndex];
    const manifestName =
        status.state === 'ready' && ability ? lookup(ability.Hash, 'item')?.name : undefined;
    const context = tooltipAbilityContext(
        source,
        ability,
        statValue,
        manifestName ?? ability?.Name,
    );
    const ids = [
        ...new Set([
            ...(movementKeys
                ? movementKeys.map((key) => `${spec.name}.${key}`)
                : [
                      ...localeFields(
                          Object.values(spec.collections).some(
                              (entity) => entity.role === 'ability',
                          ),
                      ),
                      ...spec.fields.filter((f) => f.kind === 'localeRef'),
                  ].map((f) => localeId(spec.name, f.key))),
            ...localeTextIds(locale, spec.name),
        ]),
    ];
    function change(id: string, text: string | undefined) {
        dispatch({
            type: 'set',
            file: LOCALE_FILE,
            value: updateLocaleText(locale, id, text, saved),
        });
    }
    const hasStatControl =
        spec.fields.some((field) => field.kind === 'curve') ||
        source.Fields.CooldownScalars !== undefined;
    const labels = new Map(
        ids.map((id) => [id, localeEntryLabel(id, spec.name, spec.collections, entrySource)]),
    );
    return (
        <section className="text-editor">
            {(hasStatControl || abilities.length > 0) && (
                <div className="pinned-controls text-controls">
                    {hasStatControl && (
                        <StatControl
                            label={`${spec.name} value`}
                            value={statValue}
                            onChange={setStatValue}
                        />
                    )}
                    {abilities.length > 0 && (
                        <label className="inline">
                            Preview ability
                            <select
                                value={abilityIndex}
                                onChange={(e) => setAbilityIndex(Number(e.target.value))}
                            >
                                {abilities.map((a, i) => (
                                    <option key={i} value={i}>
                                        {a.Name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>
            )}
            <LongPage
                label="Text"
                items={ids.map((id) => ({
                    id,
                    label: labels.get(id) ?? id,
                    title: id,
                }))}
            >
                {ids.map((id) => {
                    const text = resolveLocale(locale, id),
                        old = resolveLocale(saved, id),
                        label = labels.get(id) ?? id;
                    return (
                        <div key={id} data-outline={id}>
                            <Modified
                                field={id}
                                label={label}
                                value={text}
                                saved={old}
                                onRevert={() => change(id, old)}
                            >
                                <Collapse
                                    storageKey={`text:${id}`}
                                    title={<FieldName spec={{ key: id, label }} />}
                                >
                                    <LocaleTextField
                                        id={id}
                                        label={label}
                                        source={source}
                                        spec={spec}
                                        statValue={statValue}
                                        context={context}
                                    />
                                </Collapse>
                            </Modified>
                        </div>
                    );
                })}
            </LongPage>
        </section>
    );
}
