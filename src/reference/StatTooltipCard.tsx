import { useState, type CSSProperties, type ReactNode } from 'react';
import { statIcons, type StatId } from './data';
import type { Cell, Layout, Line, Tone, TooltipModel } from './tooltip';
import './tooltip.css';

export function StatIcon({ stat, size }: { stat: StatId; size: number }) {
    const [failed, setFailed] = useState(false);
    if (failed) {
        return (
            <span
                className="stat-icon"
                style={{ width: size, height: size, lineHeight: size - 2 + 'px' }}
                aria-hidden
            >
                {stat[0]}
            </span>
        );
    }
    return (
        <img
            className="stat-icon"
            data-stat={stat}
            src={statIcons[stat]}
            width={size}
            height={size}
            alt=""
            draggable={false}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
        />
    );
}

// Only stat rows compare neighbors, so only their cells carry a column to dim or hide.
const statColumns = [' c-prev', ' c-now', ' c-next'];
const columnClass = (layout: Layout, index: number) =>
    layout === 'stat' ? statColumns[index]! : '';
const toneClass = (tone: Tone) => (tone === 'on' ? '' : ' ' + tone);

/**
 * A value, right-aligned in a box of fixed size. A neighbor equal to the current value shows as
 * a dash. The unrounded value is a desktop-only `title`: nothing depends on reading it.
 */
function ValueCell({ cell, column }: { cell: Cell | null; column: string }) {
    if (!cell) return <span className={'cell' + column} role="cell" />;
    return (
        <span
            className={'cell' + toneClass(cell.tone) + column + (cell.same ? ' same' : '')}
            role="cell"
            title={cell.exact}
            {...(cell.same ? { 'aria-label': cell.text } : {})}
        >
            {cell.capped && <i className="tag">cap</i>}
            {cell.same ? '–' : cell.text}
        </span>
    );
}

function TipLine({ line }: { line: Line }) {
    switch (line.kind) {
        case 'head':
            return (
                <div className={`ln head ${line.layout}${toneClass(line.tone)}`} role="row">
                    <span className="lbl" role="columnheader">
                        <b>{line.label}</b>
                        {line.hint && <small>{line.hint}</small>}
                    </span>
                    {line.columns.map((column, index) => (
                        <span
                            key={index + column}
                            className={'cell' + columnClass(line.layout, index)}
                            role="columnheader"
                        >
                            {column}
                        </span>
                    ))}
                </div>
            );
        case 'row':
            return (
                <div
                    className={
                        `ln row ${line.layout}` +
                        (line.strong ? ' strong' : '') +
                        (line.total ? ' total' : '') +
                        (line.indent ? ' indent' : '') +
                        (line.muted ? ' muted' : '')
                    }
                    role="row"
                >
                    <span className="lbl" role="rowheader">
                        <span className="name">
                            <span>{line.label}</span>
                            {line.tag && <i className="tag">{line.tag}</i>}
                        </span>
                        {/* Keyed like a value: a new hint may fit where the old one did not. */}
                        {line.hint && <small key={line.hint}>{line.hint}</small>}
                    </span>
                    {line.cells.map((cell, index) => (
                        <ValueCell
                            key={index + (cell?.same ? '=' : '') + (cell?.text ?? '')}
                            cell={cell}
                            column={columnClass(line.layout, index)}
                        />
                    ))}
                </div>
            );
        case 'mod':
            return (
                <div
                    className={
                        'ln wide ' + (line.plus ? 'mod' : 'row base') + (line.muted ? ' muted' : '')
                    }
                    role="row"
                >
                    <span className="lbl" role="rowheader">
                        <span className="name">
                            <span>{(line.plus ? '+ ' : '') + line.label}</span>
                        </span>
                    </span>
                    {/* The effect gives way to the name: it ellipsizes rather than overlap. */}
                    <span className="eff" role="cell" key={`${line.effect} ${line.value}`}>
                        {line.effect && <small>{line.effect}</small>}
                        {line.value && <b>{line.value}</b>}
                    </span>
                </div>
            );
        case 'note':
            return (
                <small
                    className="ln note"
                    style={{ '--lines': line.lines } as CSSProperties}
                    role="row"
                >
                    <span role="cell">{line.text}</span>
                </small>
            );
    }
}

function CloseIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden focusable="false">
            <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.6" />
        </svg>
    );
}

interface CardProps {
    model: TooltipModel;
    compare: boolean;
    /** Shows a close button in the header. The touch sheet passes it. */
    onClose?: () => void;
}

/** One stat's tooltip. The strip popover, the touch sheet, and the grid all render this. */
export function StatTooltipCard({ model, compare, onClose }: CardProps) {
    return (
        <article
            className="tip"
            data-stat={model.stat}
            data-compare={compare}
            data-enhanced={model.enhanced}
            aria-label={`${model.stat} ${model.value} of ${model.max}`}
        >
            <header className="tip-head">
                <StatIcon stat={model.stat} size={24} />
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>{model.stat}</h3>
                        {model.hidden && <i className="tag">Hidden</i>}
                    </span>
                    {model.subtitle && <small className="tip-sub">{model.subtitle}</small>}
                </span>
                <span className="tip-value" key={model.value}>
                    <b className={model.enhanced ? 'gold' : undefined}>{model.value}</b>
                    <small> / {model.max}</small>
                </span>
                {onClose && (
                    <button
                        type="button"
                        className="tip-close"
                        aria-label="Close tooltip"
                        onClick={onClose}
                    >
                        <CloseIcon />
                    </button>
                )}
            </header>
            <div className="tip-body" role="table" aria-label={model.stat + ' effects'}>
                {/* A line that changes its label is a new line, not the old one with new text. */}
                {model.lines.map((line, index) => (
                    <TipLine
                        key={index + line.kind + ('label' in line ? line.label : '')}
                        line={line}
                    />
                ))}
            </div>
        </article>
    );
}

/** Lines the legend card holds. The grid reserves them like a tooltip's. */
export const LEGEND_LINES = 8;

/** How to read the tooltips: the visual grammar a partner app would copy. */
export function LegendCard({ activity = 'PVE' }: { activity?: 'PVE' | 'PVP' }) {
    const otherActivity = activity === 'PVE' ? 'PvP' : 'PvE';
    const entry = (sample: ReactNode, text: string, sampleClass = '') => (
        <div className="ln legend-row" role="row">
            <span className={'cell' + sampleClass} role="cell">
                {sample}
            </span>
            <span className="lbl" role="cell">
                {text}
            </span>
        </div>
    );
    return (
        <article className="tip legend" aria-label="Legend">
            <header className="tip-head">
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>Legend</h3>
                    </span>
                    <small className="tip-sub">How to read these tooltips</small>
                </span>
            </header>
            <div className="tip-body" role="table" aria-label="Legend entries">
                {entry(<span className="gold">+32.5%</span>, 'Enhanced bonus, active above 100')}
                {entry(<span className="off">+0.0%</span>, 'Not in effect at this stat value')}
                {entry(
                    <>
                        <i className="tag">{otherActivity}</i>
                        <span>+15.0%</span>
                    </>,
                    'Applies in the other activity only',
                    ' muted',
                )}
                {entry(<span className="same">–</span>, 'Same as the current value')}
                {entry(
                    <>
                        <i className="tag">cap</i>6.00
                    </>,
                    'Held at a movement speed cap',
                )}
                {entry(<span className="legend-mod">+ Name</span>, 'Equipped override or source')}
                {entry(<i className="tag">Hidden</i>, 'Not shown in game')}
                {entry(
                    <span className="legend-bar" aria-hidden />,
                    'Clarity community data, not in game',
                )}
            </div>
        </article>
    );
}
