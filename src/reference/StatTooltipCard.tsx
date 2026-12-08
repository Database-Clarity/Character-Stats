import { Fragment, useState, type ReactNode } from 'react';
import { FORMATTING_TOKENS } from '../core/locale';
import { statIcons, type StatId } from './data';
import { GameIcon } from './GameIcon';
import type { Activity, Cell, Effect, Layout, Line, Tone, TooltipModel } from './tooltip';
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

/** The badge on a value that holds in one activity. Both are lit: neither is "the other one". */
const ActivityTag = ({ activity }: { activity: Activity }) => (
    <i className="tag" data-activity={activity}>
        {activity}
    </i>
);

// Only stat rows compare neighbors, so only their cells carry a column to dim or hide.
const statColumns = [' c-prev', ' c-now', ' c-next'];
const columnClass = (layout: Layout, index: number) =>
    layout === 'stat' ? statColumns[index]! : '';
const toneClass = (tone: Tone) => (tone === 'on' ? '' : ' ' + tone);

/**
 * A value, right-aligned in its column. A neighbor equal to the current value shows as a dash.
 * The unrounded value is a desktop-only `title`: nothing depends on reading it.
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

/** A label's hint. Each part between dots wraps whole, so a line never ends mid-phrase. */
function Hint({ text }: { text: string | undefined }) {
    const parts = text?.split(' · ') ?? [];
    return parts.map((part, index) => (
        <small key={part}>{index < parts.length - 1 ? part + ' ·' : part}</small>
    ));
}

/** A modifier's effects as lines: one for what holds in both activities, one per tagged activity. */
function effectLines(effects: Effect[]) {
    const lines: { tag: Activity | undefined; texts: string[] }[] = [];
    for (const { tag, text } of effects) {
        const last = lines.at(-1);
        if (last && last.tag === tag) last.texts.push(text);
        else lines.push({ tag, texts: [text] });
    }
    return lines;
}

function TipLine({ line, onHold }: { line: Line; onHold: ((hash: number) => void) | undefined }) {
    switch (line.kind) {
        case 'head':
            return (
                <div className={`ln head ${line.layout}${toneClass(line.tone)}`} role="row">
                    <span className="lbl" role="columnheader">
                        <b className="name">{line.label}</b>
                        <Hint text={line.hint} />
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
                        (line.continued ? ' cont' : '')
                    }
                    role="row"
                >
                    {/*
                     * The badge floats to the end of the label's first line, next to the values
                     * it is for. The PvP half of a pair leaves the label to the row above and
                     * keeps it for screen readers.
                     */}
                    <span
                        className="lbl"
                        role="rowheader"
                        {...(line.continued
                            ? {
                                  'aria-label': [line.tag, line.label, line.hint]
                                      .filter(Boolean)
                                      .join(' '),
                              }
                            : {})}
                    >
                        {line.tag && <ActivityTag activity={line.tag} />}
                        {!line.continued && <span className="name">{line.label}</span>}
                        <Hint text={line.hint} />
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
                <div className="ln mod" role="row">
                    <span className="mod-name" role="rowheader">
                        {line.items.map((item, index) => (
                            <Fragment key={item.name}>
                                {index > 0 && <span className="plus">+</span>}
                                <span className="mod-item">
                                    <GameIcon icon={item.icon} name={item.name} size={16} />
                                    {item.name}
                                </span>
                            </Fragment>
                        ))}
                        {line.note && <small>{line.note}</small>}
                    </span>
                    <span className="mod-effects" role="cell">
                        {effectLines(line.effects).map(({ tag, texts }) => (
                            <span className="eff" key={(tag ?? '') + texts.join()}>
                                {tag && <ActivityTag activity={tag} />}
                                {texts.map((text, index) => (
                                    <Fragment key={text}>
                                        {index > 0 && ' · '}
                                        <span className="chunk">{text}</span>
                                    </Fragment>
                                ))}
                            </span>
                        ))}
                    </span>
                </div>
            );
        case 'held':
            return (
                <div className="ln held" role="row">
                    <span className="lbl" role="rowheader">
                        {line.label}
                    </span>
                    <span className="held-options" role="cell">
                        <span className="seg mini" role="group" aria-label={line.label}>
                            {line.options.map((option) => (
                                <button
                                    key={option.hash}
                                    type="button"
                                    aria-pressed={option.held}
                                    onClick={() => onHold?.(option.hash)}
                                >
                                    <GameIcon icon={option.icon} name={option.name} size={14} />
                                    {option.name}
                                </button>
                            ))}
                        </span>
                    </span>
                </div>
            );
        case 'note':
            return (
                <small className="ln note" role="row">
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

const enhancement = FORMATTING_TOKENS.Enhancement;
/** A paragraph of locale text, with its "Enhanced:" lead in gold like the values it describes. */
const paragraph = (text: string): ReactNode =>
    text.startsWith(enhancement) ? (
        <>
            <b className="gold">{enhancement}</b>
            {text.slice(enhancement.length)}
        </>
    ) : (
        text
    );

interface CardProps {
    model: TooltipModel;
    compare: boolean;
    /** Shows the stat's locale text, filled in for this loadout, under its lines. */
    summary?: boolean;
    /** Readies a weapon from the Mobility tooltip's switch. */
    onHold?: (hash: number) => void;
    /** Shows a close button in the header. The touch sheet passes it. */
    onClose?: () => void;
}

/** One stat's tooltip. The strip popover, the touch sheet, and the grid all render this. */
export function StatTooltipCard({ model, compare, summary = false, onHold, onClose }: CardProps) {
    const split = model.pvpValue !== undefined;
    return (
        <article
            className="tip"
            data-stat={model.stat}
            data-compare={compare}
            data-enhanced={model.enhanced}
            aria-label={
                split
                    ? `${model.stat} ${model.value} in PvE, ${model.pvpValue} in PvP, of ${model.max}`
                    : `${model.stat} ${model.value} of ${model.max}`
            }
        >
            <header className="tip-head">
                <StatIcon stat={model.stat} size={24} />
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>{model.stat}</h3>
                        {model.hidden && <i className="tag">Hidden</i>}
                    </span>
                    {model.subtitle && (
                        <small className="tip-sub">
                            <GameIcon icon={model.subtitleIcon} name={model.subtitle} size={16} />
                            <span>{model.subtitle}</span>
                        </small>
                    )}
                </span>
                <span className="tip-value" key={model.value + ' ' + model.pvpValue}>
                    {split ? (
                        <>
                            <ActivityTag activity="PvE" />
                            <b>{model.value}</b>
                            <ActivityTag activity="PvP" />
                            <b>{model.pvpValue}</b>
                        </>
                    ) : (
                        <b className={model.enhanced ? 'gold' : undefined}>{model.value}</b>
                    )}
                    <small>/ {model.max}</small>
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
                        onHold={onHold}
                    />
                ))}
            </div>
            {summary && model.summary.length > 0 && (
                <section className="tip-summary" aria-label={model.stat + ' summary text'}>
                    <h4 className="label">
                        Summary text <small>locale/en.json, filled in for this loadout</small>
                    </h4>
                    {model.summary.map((text, index) => (
                        <p key={index}>{paragraph(text)}</p>
                    ))}
                </section>
            )}
        </article>
    );
}

/** How to read the tooltips: the visual grammar a partner app would copy. */
export function LegendCard() {
    const entry = (sample: ReactNode, text: string) => (
        <div className="ln legend-row" role="row">
            <span className="cell" role="cell">
                {sample}
            </span>
            <span className="legend-text" role="cell">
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
                {entry(
                    <>
                        <ActivityTag activity="PvE" />
                        <ActivityTag activity="PvP" />
                    </>,
                    'The value for that activity. Both show whenever they differ',
                )}
                {entry(<span>+15.0%</span>, 'No badge: the same in PvE and PvP')}
                {entry(<span className="gold">+32.5%</span>, 'Enhanced bonus, active above 100')}
                {entry(
                    <span className="off">+0.0%</span>,
                    'Enhanced bonus not reached yet: a preview of +10',
                )}
                {entry(<span className="same">–</span>, 'Same as the current value')}
                {entry(
                    <>
                        <i className="tag">cap</i>6.00
                    </>,
                    'Held at a movement speed cap',
                )}
                {entry(
                    <>
                        <span className="game-icon letter legend-icon" aria-hidden>
                            A
                        </span>
                        <span className="plus">+</span>
                        <span className="game-icon letter legend-icon" aria-hidden>
                            B
                        </span>
                    </>,
                    'A combo: active only with both items',
                )}
                {entry(<i className="tag">Hidden</i>, 'Not shown in game')}
                {entry(
                    <span className="legend-bar" aria-hidden />,
                    'Clarity community data, not in game',
                )}
            </div>
        </article>
    );
}
