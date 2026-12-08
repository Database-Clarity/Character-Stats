import { useState, type CSSProperties } from 'react';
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
 * A value, right-aligned in a box of fixed size. Callers key it by its text: a new value then
 * replaces the node, which the browser does not count as text shifting sideways.
 */
function ValueCell({ cell, column }: { cell: Cell | null; column: string }) {
    if (!cell) return <span className={'cell' + column} role="cell" />;
    return (
        <span className={'cell' + toneClass(cell.tone) + column} role="cell" title={cell.exact}>
            {cell.capped && <i className="tag">cap</i>}
            {cell.text}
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
                        (line.muted ? ' muted' : '')
                    }
                    role="row"
                >
                    <span className="lbl" role="rowheader">
                        <span className="name">
                            <span title={line.label}>{line.label}</span>
                            {line.tag && <i className="tag">{line.tag}</i>}
                        </span>
                        {/* Keyed like a value: a new hint may fit where the old one did not. */}
                        {line.hint && <small key={line.hint}>{line.hint}</small>}
                    </span>
                    {line.cells.map((cell, index) => (
                        <ValueCell
                            key={index + (cell?.text ?? '')}
                            cell={cell}
                            column={columnClass(line.layout, index)}
                        />
                    ))}
                </div>
            );
        case 'mod':
            return (
                <div className={'ln wide ' + (line.plus ? 'mod' : 'row')} role="row">
                    <span className="lbl" role="rowheader">
                        <span className="name">
                            <span>{(line.plus ? '+ ' : '') + line.label}</span>
                        </span>
                    </span>
                    <span className="cell" role="cell" key={`${line.effect} ${line.value}`}>
                        {line.effect && <small>{line.effect}</small>}
                        {/* An en space sets the Mobility change apart from the other effects. */}
                        {line.value && '\u2002' + line.value}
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

/** One stat's tooltip. The strip popover, the touch sheet, and the grid all render this. */
export function StatTooltipCard({ model, compare }: { model: TooltipModel; compare: boolean }) {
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
                <h3>{model.stat}</h3>
                {model.hidden && <i className="tag">Hidden</i>}
                <span className="tip-value" key={model.value}>
                    <b className={model.enhanced ? 'gold' : undefined}>{model.value}</b>
                    <small> / {model.max}</small>
                </span>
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
