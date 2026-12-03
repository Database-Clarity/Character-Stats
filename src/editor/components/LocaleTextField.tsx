import { useId } from 'react';
import {
    renderTooltip,
    resolveLocale,
    validatePlaceholders,
    type StatSource,
    type StatSpec,
} from '../../core';
import { useEditor } from '../state/store';
import { LOCALE_FILE } from '../state/paths';
import { updateLocaleText } from '../state/localeText';
import { AutoResizeTextarea } from './AutoResizeTextarea';

export function LocaleTextField({
    id,
    label,
    source,
    spec,
    statValue,
    context,
}: {
    id: string;
    /** Readable title for the textarea's accessible name; defaults to the locale ID. */
    label?: string;
    source: StatSource;
    spec: StatSpec;
    statValue: number;
    context: Record<string, string | number>;
}) {
    const errorId = useId();
    const { locale, dispatch } = useEditor();
    const text = resolveLocale(locale, id) ?? '';
    const issues = validatePlaceholders(
        text,
        spec.fields.map((field) => field.key),
        `locale.${id}`,
    );
    return (
        <>
            <div className="text-entry">
                <label className="text-source">
                    English source
                    <AutoResizeTextarea
                        aria-label={label ?? id}
                        rows={4}
                        value={text}
                        aria-invalid={issues.length > 0}
                        aria-describedby={issues.length ? errorId : undefined}
                        onChange={(event) =>
                            dispatch({
                                type: 'set',
                                file: LOCALE_FILE,
                                value: updateLocaleText(locale, id, event.target.value),
                            })
                        }
                    />
                </label>
                <div className="preview-column">
                    <h4>Live preview</h4>
                    <div className="tooltip-preview">
                        {renderTooltip(text, source, spec, statValue, context)}
                    </div>
                </div>
            </div>
            {issues.length > 0 && (
                <div id={errorId}>
                    {issues.map((issue, index) => (
                        <p className="error" key={index}>
                            {issue.message}
                        </p>
                    ))}
                </div>
            )}
        </>
    );
}
