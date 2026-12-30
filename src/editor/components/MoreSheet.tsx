import { useManifest } from '../manifest';
import { manifestBadgeState } from './ManifestUI';
import { Modal } from './Modal';

/**
 * Phone "More" sheet (layout class S), opened from the bottom bar so it is two taps away from any
 * scroll position. Everything that lives in the desktop top bar is here, and every unavailable
 * action states its reason as text (no tooltips, no popovers).
 */
export function MoreSheet({
    sourceLabel,
    accountLabel,
    readOnly,
    filePath,
    publishReason,
    changeCount,
    onPublish,
    onStepChange,
    onRecovery,
    onShortcuts,
    exitLabel,
    onExit,
    onClose,
}: {
    sourceLabel: string;
    accountLabel: string;
    readOnly: boolean;
    filePath: string | undefined;
    publishReason: string | undefined;
    changeCount: number;
    onPublish(): void;
    onStepChange(direction: 1 | -1): void;
    onRecovery(): void;
    onShortcuts(): void;
    exitLabel: string;
    onExit(): void;
    onClose(): void;
}) {
    const { status, refresh } = useManifest();
    const manifest = manifestBadgeState(status);
    const run = (action: () => void) => () => {
        onClose();
        action();
    };
    return (
        <Modal title="More" onClose={onClose} sheet className="more-sheet" focusInput={false}>
            <div className="sheet-body more-sheet-body">
                <section className="more-sheet-section" aria-label="Source">
                    <strong className="more-sheet-source">
                        {readOnly ? 'Local dev data (read-only)' : accountLabel}
                    </strong>
                    {!readOnly && <span className="muted mono">{sourceLabel}</span>}
                    {filePath && <span className="muted mono">{filePath}</span>}
                </section>
                <section className="more-sheet-section" aria-label="Publish">
                    <button
                        type="button"
                        disabled={!!publishReason}
                        aria-describedby={publishReason ? 'more-publish-reason' : undefined}
                        onClick={run(onPublish)}
                    >
                        Publish…
                    </button>
                    {publishReason && (
                        <span id="more-publish-reason" className="muted">
                            {publishReason}
                        </span>
                    )}
                </section>
                <section className="more-sheet-section" aria-label="Manifest">
                    <span>
                        <span className={manifest.tone} aria-hidden="true">
                            {manifest.glyph}
                        </span>{' '}
                        {manifest.detail}
                    </span>
                    {manifest.action && (
                        <button type="button" onClick={refresh}>
                            {manifest.action === 'retry' ? 'Retry manifest' : 'Refresh manifest'}
                        </button>
                    )}
                </section>
                <section className="more-sheet-section" aria-label="Changes">
                    <span className="more-sheet-row">
                        <button
                            type="button"
                            disabled={!changeCount}
                            onClick={run(() => onStepChange(-1))}
                        >
                            ‹ Previous change
                        </button>
                        <button
                            type="button"
                            disabled={!changeCount}
                            onClick={run(() => onStepChange(1))}
                        >
                            Next change ›
                        </button>
                    </span>
                    {!changeCount && <span className="muted">No changes yet.</span>}
                </section>
                <section className="more-sheet-section more-sheet-actions" aria-label="Session">
                    <button type="button" onClick={run(onRecovery)}>
                        Recovery…
                    </button>
                    <button type="button" onClick={run(onShortcuts)}>
                        Keyboard shortcuts
                    </button>
                    <button type="button" onClick={run(onExit)}>
                        {exitLabel}
                    </button>
                </section>
            </div>
        </Modal>
    );
}

export const SHORTCUTS: readonly { keys: string; action: string }[] = [
    { keys: 'Ctrl K', action: 'Quick jump to a stat, tab or item' },
    { keys: '/', action: 'Search the item list (Quick jump when there is none)' },
    { keys: 'Alt ↑ / Alt ↓', action: 'Previous / next change' },
    { keys: 'Shift F8 / F8', action: 'Previous / next validation issue' },
    { keys: 'Alt PageUp / PageDown', action: 'Previous / next item in the list' },
    { keys: 'Ctrl Alt + wheel', action: 'Move between stats' },
    { keys: '↑ ↓ (in a number)', action: 'Step the value; Shift+wheel steps too' },
    { keys: 'Esc', action: 'Restore a field draft, or close the open sheet or menu' },
    { keys: '?', action: 'Show this list' },
];

/** The keyboard shortcut sheet (`?`, the ☰ menu, the sidebar and the phone More sheet). */
export function ShortcutsDialog({ onClose }: { onClose(): void }) {
    return (
        <Modal title="Keyboard shortcuts" onClose={onClose} className="shortcuts-dialog">
            <dl className="shortcut-list">
                {SHORTCUTS.map((entry) => (
                    <div key={entry.keys} className="shortcut-row">
                        <dt>
                            <kbd>{entry.keys}</kbd>
                        </dt>
                        <dd>{entry.action}</dd>
                    </div>
                ))}
            </dl>
        </Modal>
    );
}
