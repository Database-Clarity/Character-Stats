import { useMemo, useState } from 'react';
import { locale } from './data';
import {
    buildMergedLocale,
    buildReviewMarkdown,
    countDraftEdits,
    exportDraftJson,
    parseDraftJson,
    type ReferenceDraft,
} from './draft';

type ExportTab = 'locale' | 'summary' | 'draft';

interface EditBarProps {
    draft: ReferenceDraft;
    onImport: (next: ReferenceDraft) => void;
    onResetAll: () => void;
    onDone: () => void;
}

function downloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}

/**
 * Compact flat toolbar shown while WYSIWYG-lite edit mode is active, with an inline export/import
 * drawer for `locale/en.json`, a Markdown summary of display changes, and lossless draft JSON.
 */
export function EditBar({ draft, onImport, onResetAll, onDone }: EditBarProps) {
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [tab, setTab] = useState<ExportTab>('locale');
    const [copied, setCopied] = useState(false);
    const [confirmReset, setConfirmReset] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [importText, setImportText] = useState('');
    const [importError, setImportError] = useState<string | null>(null);

    const editCount = countDraftEdits(draft);
    const localeCount = Object.keys(draft.locale).length;
    const displayCount = Object.keys(draft.lines).length + Object.keys(draft.order).length;

    const mergedLocale = useMemo(() => buildMergedLocale(draft, locale), [draft]);
    const reviewMarkdown = useMemo(() => buildReviewMarkdown(draft, locale), [draft]);
    const draftJson = useMemo(() => exportDraftJson(draft), [draft]);

    const activeExport =
        tab === 'locale'
            ? {
                  content: mergedLocale.json,
                  filename: 'en.json',
                  mime: 'application/json',
                  note:
                      mergedLocale.changes.length > 0
                          ? `${mergedLocale.changes.length} locale ${mergedLocale.changes.length === 1 ? 'key' : 'keys'} modified — ready to drop into locale/en.json`
                          : 'No locale text edits yet — matches locale/en.json',
              }
            : tab === 'summary'
              ? {
                    content: reviewMarkdown,
                    filename: 'reference-tooltip-edits.md',
                    mime: 'text/markdown',
                    note: 'Concise list of every renamed label, hint, hidden/reordered row, and locale change',
                }
              : {
                    content: draftJson,
                    filename: 'reference-draft.json',
                    mime: 'application/json',
                    note: 'Full draft state — import this later to resume editing',
                };

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(activeExport.content);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // Fallback: user can still copy directly from the readonly textarea.
        }
    };

    const handleImport = () => {
        const parsed = parseDraftJson(importText);
        if (!parsed) {
            setImportError('Invalid draft JSON. Paste a file exported from the Draft JSON tab.');
            return;
        }
        setImportError(null);
        setImportOpen(false);
        setImportText('');
        onImport(parsed);
    };

    return (
        <section className="edit-bar" aria-label="WYSIWYG-lite editing controls">
            <div className="edit-bar-row">
                <div className="edit-bar-info">
                    <strong className="edit-bar-title">Edit mode</strong>
                    <span className="edit-bar-hint">
                        Click any label, hint, heading, or tooltip text to edit live. Use{' '}
                        <span className="edit-glyph-hint" aria-hidden>
                            ≡
                        </span>{' '}
                        on a row to move or hide it.
                    </span>
                </div>
                <div className="edit-bar-actions">
                    <span className="edit-count" data-dirty={editCount > 0}>
                        {editCount === 0
                            ? 'No edits'
                            : `${editCount} ${editCount === 1 ? 'edit' : 'edits'}` +
                              (displayCount > 0 && localeCount > 0
                                  ? ` (${displayCount} display · ${localeCount} text)`
                                  : '')}
                    </span>
                    <button
                        type="button"
                        aria-expanded={drawerOpen}
                        aria-pressed={drawerOpen}
                        onClick={() => {
                            setDrawerOpen(!drawerOpen);
                            setConfirmReset(false);
                        }}
                    >
                        Export / Import
                    </button>
                    {confirmReset ? (
                        <span className="edit-confirm" role="group" aria-label="Confirm reset">
                            <button
                                type="button"
                                className="danger"
                                onClick={() => {
                                    onResetAll();
                                    setConfirmReset(false);
                                }}
                            >
                                Confirm reset
                            </button>
                            <button type="button" onClick={() => setConfirmReset(false)}>
                                Cancel
                            </button>
                        </span>
                    ) : (
                        <button
                            type="button"
                            disabled={editCount === 0}
                            onClick={() => setConfirmReset(true)}
                        >
                            Reset all
                        </button>
                    )}
                    <button type="button" className="edit-done" onClick={onDone}>
                        Done
                    </button>
                </div>
            </div>

            {drawerOpen && (
                <div className="edit-drawer">
                    <div className="edit-drawer-head">
                        <div className="seg" role="tablist" aria-label="Export format">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'locale'}
                                aria-pressed={tab === 'locale'}
                                onClick={() => {
                                    setTab('locale');
                                    setImportOpen(false);
                                }}
                            >
                                locale/en.json ({localeCount})
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'summary'}
                                aria-pressed={tab === 'summary'}
                                onClick={() => {
                                    setTab('summary');
                                    setImportOpen(false);
                                }}
                            >
                                Summary (MD)
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === 'draft'}
                                aria-pressed={tab === 'draft'}
                                onClick={() => setTab('draft')}
                            >
                                Draft JSON
                            </button>
                        </div>
                        <div className="edit-drawer-tools">
                            <button type="button" onClick={handleCopy}>
                                {copied ? 'Copied' : 'Copy'}
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    downloadFile(
                                        activeExport.filename,
                                        activeExport.content,
                                        activeExport.mime,
                                    )
                                }
                            >
                                Download {activeExport.filename}
                            </button>
                            <button
                                type="button"
                                aria-pressed={importOpen}
                                onClick={() => {
                                    setImportOpen(!importOpen);
                                    setImportError(null);
                                }}
                            >
                                Import JSON
                            </button>
                        </div>
                    </div>
                    <small className="edit-drawer-note">{activeExport.note}</small>
                    {importOpen ? (
                        <div className="edit-import">
                            <textarea
                                className="edit-code"
                                rows={7}
                                aria-label="Paste draft JSON to import"
                                placeholder='Paste exported draft JSON here ({"locale": {...}, "lines": {...}, "order": {...}})'
                                value={importText}
                                onChange={(event) => {
                                    setImportText(event.target.value);
                                    setImportError(null);
                                }}
                            />
                            {importError && <p className="edit-error">{importError}</p>}
                            <div className="edit-import-actions">
                                <button
                                    type="button"
                                    disabled={!importText.trim()}
                                    onClick={handleImport}
                                >
                                    Apply imported draft
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setImportOpen(false);
                                        setImportError(null);
                                    }}
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    ) : (
                        <textarea
                            className="edit-code"
                            rows={10}
                            readOnly
                            aria-label={`Exported ${activeExport.filename}`}
                            value={activeExport.content}
                            onFocus={(event) => event.currentTarget.select()}
                        />
                    )}
                </div>
            )}
        </section>
    );
}
