import { useRef, useState, type ReactNode } from 'react';
import { resolveLocale, type LocaleData } from '../core/locale';
import type { Stat } from './data';
import { availablePlaceholders, validateLocaleDraft, type ReferenceDraft } from './draft';
import type { Loadout } from './loadout';
import {
    renderMobilityLocaleEntries,
    renderStatLocaleEntry,
    type SummaryEntry,
    type TooltipModel,
} from './tooltip';

type ArmorVariant = 'active' | 'BaseStatTooltip' | 'EnhancedStatTooltip' | 'Overview';
type MobilityVariant = 'active' | 'rules' | 'sources';

interface SummaryEditorProps {
    model: TooltipModel;
    loadout: Loadout;
    draft: ReferenceDraft;
    /** Live `locale/en.json` synced from GitHub/repo. Null until synced (disables string editing). */
    liveLocale: LocaleData | null;
    syncing: boolean;
    renderParagraph: (text: string) => ReactNode;
    onChangeLocale: (localeId: string, value: string) => void;
    onResetLocale: (localeId: string) => void;
}

function EntryEditor({
    entry,
    modified,
    renderParagraph,
    onChange,
    onReset,
}: {
    entry: SummaryEntry;
    modified: boolean;
    renderParagraph: (text: string) => ReactNode;
    onChange: (value: string) => void;
    onReset: () => void;
}) {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const [showTokens, setShowTokens] = useState(false);
    const issues = validateLocaleDraft(entry.localeId, entry.template);
    const tokens = availablePlaceholders(entry.localeId);

    const insertToken = (token: string) => {
        const el = textareaRef.current;
        if (!el) {
            onChange(entry.template + token);
            return;
        }
        const start = el.selectionStart ?? entry.template.length;
        const end = el.selectionEnd ?? start;
        const next = entry.template.slice(0, start) + token + entry.template.slice(end);
        onChange(next);
        window.requestAnimationFrame(() => {
            el.focus();
            const pos = start + token.length;
            el.setSelectionRange(pos, pos);
        });
    };

    return (
        <div className="summary-edit-entry" data-modified={modified}>
            <div className="summary-edit-meta">
                <span className="summary-edit-label">
                    {entry.label}
                    <code className="summary-edit-key">{entry.localeId}</code>
                </span>
                <span className="summary-edit-actions">
                    {tokens.length > 0 && (
                        <button
                            type="button"
                            className="mini"
                            aria-expanded={showTokens}
                            aria-pressed={showTokens}
                            onClick={() => setShowTokens(!showTokens)}
                        >
                            {'{{…}}'}
                        </button>
                    )}
                    {modified && (
                        <button
                            type="button"
                            className="mini"
                            title="Revert to live locale/en.json"
                            onClick={onReset}
                        >
                            Reset
                        </button>
                    )}
                </span>
            </div>
            <div className="summary-live-preview" aria-label={`Live preview for ${entry.localeId}`}>
                {entry.paragraphs.map((text, index) => (
                    <p key={index}>{renderParagraph(text)}</p>
                ))}
            </div>
            <textarea
                ref={textareaRef}
                className="summary-textarea"
                aria-label={`Template for ${entry.localeId}`}
                rows={Math.max(3, Math.min(8, Math.ceil(entry.template.length / 56) + 1))}
                value={entry.template}
                onChange={(event) => onChange(event.target.value)}
            />
            {issues.length > 0 && (
                <ul className="summary-errors" role="alert">
                    {issues.map((issue) => (
                        <li key={issue.message}>{issue.message}</li>
                    ))}
                </ul>
            )}
            {showTokens && tokens.length > 0 && (
                <div className="token-list" role="group" aria-label="Insert placeholder">
                    {tokens.map((token) => (
                        <button
                            key={token}
                            type="button"
                            className="mini token-chip"
                            onClick={() => insertToken(token)}
                        >
                            {token}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/**
 * Live-synced `locale/en.json` editor attached to a tooltip card in owner edit mode. String
 * editing is only active once live strings have been loaded from the repository.
 */
export function SummaryEditor({
    model,
    loadout,
    draft,
    liveLocale,
    syncing,
    renderParagraph,
    onChangeLocale,
    onResetLocale,
}: SummaryEditorProps) {
    const [armorVariant, setArmorVariant] = useState<ArmorVariant>('active');
    const [mobilityVariant, setMobilityVariant] = useState<MobilityVariant>('active');
    const isArmor = model.stat !== 'Mobility';

    if (!liveLocale) {
        return (
            <section className="tip-summary editing" aria-label={model.stat + ' tooltip text'}>
                <h4 className="label">
                    Tooltip text <small>locale/en.json</small>
                </h4>
                <small className="summary-sync-note">
                    {syncing
                        ? 'Syncing live locale/en.json…'
                        : 'Live string sync unavailable — reload live data before editing strings.'}
                </small>
            </section>
        );
    }

    const entries: SummaryEntry[] = (() => {
        if (isArmor) {
            if (armorVariant === 'active') return model.summaryEntries;
            const single = renderStatLocaleEntry(
                loadout,
                model.stat as Stat,
                armorVariant,
                draft.locale,
                liveLocale,
            );
            return single ? [single] : [];
        }
        if (mobilityVariant === 'active') return model.summaryEntries;
        return renderMobilityLocaleEntries(mobilityVariant, draft.locale, liveLocale);
    })();

    return (
        <section className="tip-summary editing" aria-label={model.stat + ' tooltip text editor'}>
            <div className="summary-edit-head">
                <h4 className="label">
                    Tooltip text <small>live locale/en.json</small>
                </h4>
                {isArmor ? (
                    <div className="seg mini" role="group" aria-label="Tooltip text variant">
                        {(
                            [
                                ['active', 'Active'],
                                ['BaseStatTooltip', 'Base'],
                                ['EnhancedStatTooltip', 'Enhanced'],
                                ['Overview', 'Overview'],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={armorVariant === key}
                                onClick={() => setArmorVariant(key)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="seg mini" role="group" aria-label="Movement text group">
                        {(
                            [
                                ['active', 'Active'],
                                ['rules', 'Rules'],
                                ['sources', 'All sources'],
                            ] as const
                        ).map(([key, label]) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={mobilityVariant === key}
                                onClick={() => setMobilityVariant(key)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                )}
            </div>
            {entries.map((entry) => {
                const original = resolveLocale(liveLocale, entry.localeId);
                const modified =
                    Object.hasOwn(draft.locale, entry.localeId) &&
                    draft.locale[entry.localeId] !== original;
                return (
                    <EntryEditor
                        key={entry.localeId}
                        entry={entry}
                        modified={modified}
                        renderParagraph={renderParagraph}
                        onChange={(next) => onChangeLocale(entry.localeId, next)}
                        onReset={() => onResetLocale(entry.localeId)}
                    />
                );
            })}
        </section>
    );
}
