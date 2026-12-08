import { useEffect, useId, useRef } from 'react';
import type { ValidationIssue } from '../../core';
import { useEditorSelector } from '../state/store';
import { issueTarget, type ChangeTarget } from '../state/editing';
import { issueLocationLabel } from '../state/locationLabels';
import { badgeCount, plural } from './textFormat';

/** Issues that have a navigable target, in list order (F8 / Shift+F8 walk these). */
export function navigableIssues(
    issues: readonly ValidationIssue[],
    sources: Parameters<typeof issueTarget>[1],
): { issue: ValidationIssue; target: ChangeTarget }[] {
    return issues.flatMap((issue) => {
        const target = issueTarget(issue.path, sources);
        return target ? [{ issue, target }] : [];
    });
}

/** Chip text: a fixed-width status that never resizes the top bar. */
export function statusChipLabel(
    errors: number,
    warnings: number,
    recoveryProblem: boolean,
): { glyph: string; text: string; tone: 'success' | 'warning' | 'error' } {
    if (recoveryProblem)
        return { glyph: '⚠', text: errors ? badgeCount(errors) : 'Draft', tone: 'warning' };
    if (errors) return { glyph: '✕', text: badgeCount(errors), tone: 'error' };
    if (warnings) return { glyph: '▲', text: badgeCount(warnings), tone: 'warning' };
    return { glyph: '✓', text: 'Valid', tone: 'success' };
}

/**
 * Topbar validation and recovery status: a fixed-width chip with ‹ › halves (Shift+F8 / F8) and
 * a pinned overlay list. Nothing here renders into the page flow, so opening the list, choosing
 * an issue or a recovery notice never moves the editor.
 */
export function ValidationStatus({
    open,
    onOpenChange,
    onGo,
    onStep,
    variant = 'chip',
}: {
    open: boolean;
    onOpenChange(open: boolean): void;
    onGo(target: ChangeTarget): void;
    onStep(direction: 1 | -1): void;
    /** `slot`: the phone bottom-bar slot (value above an 11px label); stepping lives in the panel. */
    variant?: 'chip' | 'slot';
}) {
    const issues = useEditorSelector((state) => state.issues);
    const sources = useEditorSelector((state) => state.sources);
    const recoveryError = useEditorSelector((state) => state.recovery.error);
    const recoveryNotice = useEditorSelector((state) => state.recovery.notice);
    const dismissNotice = useEditorSelector((state) => state.recovery.dismissNotice);
    const panelId = useId();
    const panel = useRef<HTMLDivElement>(null);
    const errors = issues.filter((i) => i.severity === 'error').length,
        warnings = issues.length - errors;
    const navigable = navigableIssues(issues, sources);
    const label = statusChipLabel(errors, warnings, !!recoveryError);
    const summary = recoveryError
        ? `Recovery problem. ${plural(errors, 'error')}, ${plural(warnings, 'warning')}`
        : errors || warnings
          ? `${plural(errors, 'error')}, ${plural(warnings, 'warning')}`
          : 'Sources valid';
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
                onOpenChange(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onOpenChange]);
    const trigger = (
        <button
            type="button"
            className={variant === 'slot' ? 'bar-slot status-slot' : 'status-chip-label'}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`Validation: ${summary}`}
            onClick={() => onOpenChange(!open)}
        >
            {variant === 'slot' ? (
                <>
                    <span className={`bar-slot-value ${label.tone}`} aria-hidden="true">
                        {label.glyph}
                        {label.text !== 'Valid' && ` ${label.text}`}
                    </span>
                    <span className="bar-slot-label" aria-hidden="true">
                        {label.text === 'Valid' ? 'Valid' : 'Issues'}
                    </span>
                </>
            ) : (
                <>
                    <span aria-hidden="true" className={label.tone}>
                        {label.glyph}
                    </span>
                    <span aria-hidden="true">{label.text}</span>
                </>
            )}
            {recoveryNotice && !recoveryError && (
                <span className="status-chip-dot" aria-hidden="true" />
            )}
        </button>
    );
    const step = (direction: 1 | -1, glyph: string, name: string, keys: string) => (
        <button
            type="button"
            className="status-chip-step"
            aria-label={`${name} issue`}
            aria-keyshortcuts={keys}
            disabled={!navigable.length}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onStep(direction)}
        >
            {glyph}
        </button>
    );
    return (
        <div
            className={
                variant === 'slot'
                    ? `status-slot-root status-chip-${label.tone}`
                    : `status-chip status-chip-${label.tone}`
            }
        >
            {variant === 'slot' ? (
                trigger
            ) : (
                <>
                    {step(-1, '‹', 'Previous', 'Shift+F8')}
                    {trigger}
                    {step(1, '›', 'Next', 'F8')}
                </>
            )}
            <span className="sr-only" role="status" aria-live="polite">
                {summary}
            </span>
            {recoveryError && (
                <span className="sr-only" role="alert">
                    {recoveryError}
                </span>
            )}
            <div
                id={panelId}
                ref={panel}
                className="status-panel"
                role="dialog"
                aria-modal="false"
                aria-label="Validation and recovery"
                hidden={!open}
            >
                <header className="status-panel-header">
                    <h2>
                        {errors || warnings
                            ? `${plural(errors, 'error')} · ${plural(warnings, 'warning')}`
                            : 'Sources valid'}
                    </h2>
                    <span className="muted status-panel-keys">F8 next · Shift+F8 previous</span>
                    <span className="status-panel-steps">
                        <button
                            type="button"
                            disabled={!navigable.length}
                            onClick={() => onStep(-1)}
                        >
                            ‹ Previous
                        </button>
                        <button
                            type="button"
                            disabled={!navigable.length}
                            onClick={() => onStep(1)}
                        >
                            Next ›
                        </button>
                    </span>
                    <button
                        type="button"
                        className="icon-button"
                        aria-label="Close validation list"
                        onClick={() => onOpenChange(false)}
                    >
                        ×
                    </button>
                </header>
                <div className="scroll-pane status-panel-body">
                    {recoveryError && (
                        <p className="error status-panel-recovery">{recoveryError}</p>
                    )}
                    {recoveryNotice && (
                        <div className="status-panel-recovery recovery-notice">
                            <span>{recoveryNotice}</span>
                            <button type="button" onClick={dismissNotice}>
                                Dismiss
                            </button>
                        </div>
                    )}
                    {!issues.length ? (
                        <p className="success">All sources and English placeholders are valid.</p>
                    ) : (
                        <ul className="status-issues">
                            {issues.map((issue, i) => {
                                const target = issueTarget(issue.path, sources),
                                    location = issueLocationLabel(issue.path, sources);
                                return (
                                    <li className="validation-issue" key={i}>
                                        <p
                                            className={
                                                issue.severity === 'error' ? 'error' : 'warning'
                                            }
                                        >
                                            <strong>{location}</strong>: {issue.message}
                                            <small className="mono muted status-issue-path">
                                                {issue.path}
                                            </small>
                                        </p>
                                        {target && (
                                            <button
                                                type="button"
                                                aria-label={`Go to ${location}`}
                                                onClick={() => onGo(target)}
                                            >
                                                Go to
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>
            </div>
        </div>
    );
}
