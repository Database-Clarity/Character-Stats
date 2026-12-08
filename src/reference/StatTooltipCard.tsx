import { Fragment, useState, type ReactNode } from 'react';
import { FORMATTING_TOKENS, type LocaleData } from '../core/locale';
import { statIcons, type StatId } from './data';
import type { DisplayLineMeta, LineDefaults, LineOverride, ReferenceDraft } from './draft';
import { GameIcon } from './GameIcon';
import { InlineEdit } from './InlineEdit';
import type { Loadout } from './loadout';
import { SummaryEditor } from './SummaryEditor';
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

export interface TooltipEditorProps {
    loadout: Loadout;
    draft: ReferenceDraft;
    liveLocale: LocaleData | null;
    syncing: boolean;
    lineMeta: (DisplayLineMeta | undefined)[];
    editCount: number;
    onUpdateLine: (lineId: string, patch: Partial<LineOverride>, defaults: LineDefaults) => void;
    onResetLine: (lineId: string) => void;
    onMoveLine: (lineId: string, delta: -1 | 1) => void;
    onChangeLocale: (localeId: string, value: string) => void;
    onResetLocale: (localeId: string) => void;
    onResetCard: () => void;
}

function RowToolsBar({
    meta,
    line,
    onUpdateLine,
    onResetLine,
    onMoveLine,
}: {
    meta: DisplayLineMeta;
    line: Line;
    onUpdateLine: TooltipEditorProps['onUpdateLine'];
    onResetLine: TooltipEditorProps['onResetLine'];
    onMoveLine: TooltipEditorProps['onMoveLine'];
}) {
    const canHaveHint = (line.kind === 'row' && !line.continued) || line.kind === 'head';
    const hasHint = canHaveHint && Boolean(line.hint);
    return (
        <div className="ln-tools" role="toolbar" aria-label="Row actions">
            {(meta.canMoveUp || meta.canMoveDown) && (
                <>
                    <button
                        type="button"
                        className="mini"
                        disabled={!meta.canMoveUp}
                        title="Move up"
                        onClick={() => onMoveLine(meta.id, -1)}
                    >
                        ↑ Up
                    </button>
                    <button
                        type="button"
                        className="mini"
                        disabled={!meta.canMoveDown}
                        title="Move down"
                        onClick={() => onMoveLine(meta.id, 1)}
                    >
                        ↓ Down
                    </button>
                </>
            )}
            <button
                type="button"
                className="mini"
                aria-pressed={meta.hidden}
                onClick={() => onUpdateLine(meta.id, { hidden: !meta.hidden }, meta.defaults)}
            >
                {meta.hidden ? 'Show row' : 'Hide row'}
            </button>
            {canHaveHint && !hasHint && (
                <button
                    type="button"
                    className="mini"
                    onClick={() => onUpdateLine(meta.id, { hint: 'note' }, meta.defaults)}
                >
                    + Add hint
                </button>
            )}
            {meta.modified && (
                <button type="button" className="mini" onClick={() => onResetLine(meta.id)}>
                    Reset
                </button>
            )}
        </div>
    );
}

function TipLine({
    line,
    primaryLine,
    onHold,
    meta,
    editor,
    divider,
    toolsOpen,
    renderToolsAfter,
    onToggleTools,
}: {
    line: Line;
    primaryLine?: Line | undefined;
    onHold: ((hash: number) => void) | undefined;
    meta?: DisplayLineMeta | undefined;
    editor?: TooltipEditorProps | undefined;
    divider?: boolean | undefined;
    toolsOpen?: boolean | undefined;
    renderToolsAfter?: boolean | undefined;
    onToggleTools?: (() => void) | undefined;
}) {
    const editing = Boolean(editor && meta);
    const isPrimary = Boolean(editing && meta && !meta.isContinuation);
    const hidden = Boolean(meta?.hidden);
    const modified = Boolean(meta?.modified);

    const wrapEditable = (content: ReactNode) => {
        if (!editing || !meta || !editor) return content;
        return (
            <div
                className="ln-edit-item"
                data-hidden={hidden}
                data-modified={modified}
                data-continuation={Boolean(meta.isContinuation)}
                data-divider={Boolean(divider)}
            >
                <div className="ln-edit-main">
                    {isPrimary ? (
                        <button
                            type="button"
                            className="ln-handle"
                            aria-label={`Row actions for ${'label' in line ? line.label : 'note'}`}
                            aria-expanded={Boolean(toolsOpen)}
                            aria-pressed={Boolean(toolsOpen)}
                            data-modified={modified}
                            data-hidden={hidden}
                            title="Move, hide, or reset row"
                            onClick={onToggleTools}
                        >
                            ≡
                        </button>
                    ) : (
                        <span className="ln-handle-spacer" aria-hidden />
                    )}
                    <div className="ln-edit-content">{content}</div>
                </div>
                {renderToolsAfter && toolsOpen && (
                    <RowToolsBar
                        meta={meta}
                        line={primaryLine ?? line}
                        onUpdateLine={editor.onUpdateLine}
                        onResetLine={editor.onResetLine}
                        onMoveLine={editor.onMoveLine}
                    />
                )}
            </div>
        );
    };

    switch (line.kind) {
        case 'head':
            return wrapEditable(
                <div className={`ln head ${line.layout}${toneClass(line.tone)}`} role="row">
                    <span className="lbl" role="columnheader">
                        {isPrimary && meta && editor ? (
                            <>
                                <InlineEdit
                                    className="name"
                                    value={line.label}
                                    ariaLabel={`Edit heading ${meta.defaults.label ?? line.label}`}
                                    modified={
                                        meta.defaults.label !== undefined &&
                                        line.label !== meta.defaults.label
                                    }
                                    onCommit={(next) =>
                                        editor.onUpdateLine(meta.id, { label: next }, meta.defaults)
                                    }
                                />
                                {line.hint !== undefined && (
                                    <InlineEdit
                                        className="hint-edit"
                                        value={line.hint}
                                        allowEmpty
                                        placeholder="+ hint"
                                        ariaLabel={`Edit hint for ${line.label}`}
                                        modified={line.hint !== (meta.defaults.hint ?? '')}
                                        onCommit={(next) =>
                                            editor.onUpdateLine(
                                                meta.id,
                                                { hint: next },
                                                meta.defaults,
                                            )
                                        }
                                    />
                                )}
                                {hidden && <i className="tag">Hidden</i>}
                            </>
                        ) : (
                            <>
                                <b className="name">{line.label}</b>
                                <Hint text={line.hint} />
                            </>
                        )}
                    </span>
                    {line.columns.map((column, index) => (
                        <span
                            key={index + column}
                            className={'cell' + columnClass(line.layout, index)}
                            role="columnheader"
                        >
                            {isPrimary && meta && editor && line.layout === 'pair' ? (
                                <InlineEdit
                                    className="col-edit"
                                    value={column}
                                    ariaLabel={`Edit column ${column}`}
                                    modified={column !== meta.defaults.columns?.[index]}
                                    onCommit={(next) => {
                                        const cols = [...line.columns];
                                        cols[index] = next;
                                        editor.onUpdateLine(
                                            meta.id,
                                            { columns: cols },
                                            meta.defaults,
                                        );
                                    }}
                                />
                            ) : (
                                column
                            )}
                        </span>
                    ))}
                </div>,
            );
        case 'row':
            return wrapEditable(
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
                        {!line.continued &&
                            (isPrimary && meta && editor ? (
                                <InlineEdit
                                    className="name"
                                    value={line.label}
                                    ariaLabel={`Edit label ${meta.defaults.label ?? line.label}`}
                                    modified={
                                        meta.defaults.label !== undefined &&
                                        line.label !== meta.defaults.label
                                    }
                                    onCommit={(next) =>
                                        editor.onUpdateLine(meta.id, { label: next }, meta.defaults)
                                    }
                                />
                            ) : (
                                <span className="name">{line.label}</span>
                            ))}
                        {!line.continued && isPrimary && meta && editor ? (
                            line.hint !== undefined ? (
                                <InlineEdit
                                    className="hint-edit"
                                    value={line.hint}
                                    allowEmpty
                                    placeholder="+ hint"
                                    ariaLabel={`Edit hint for ${line.label}`}
                                    modified={line.hint !== (meta.defaults.hint ?? '')}
                                    onCommit={(next) =>
                                        editor.onUpdateLine(meta.id, { hint: next }, meta.defaults)
                                    }
                                />
                            ) : null
                        ) : (
                            <Hint text={line.hint} />
                        )}
                        {isPrimary && hidden && <i className="tag">Hidden</i>}
                    </span>
                    {line.cells.map((cell, index) => (
                        <ValueCell
                            key={index + (cell?.same ? '=' : '') + (cell?.text ?? '')}
                            cell={cell}
                            column={columnClass(line.layout, index)}
                        />
                    ))}
                </div>,
            );
        case 'mod':
            return wrapEditable(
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
                        {isPrimary && hidden && <i className="tag">Hidden</i>}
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
                </div>,
            );
        case 'held':
            return wrapEditable(
                <div className="ln held" role="row">
                    <span className="lbl" role="rowheader">
                        {isPrimary && meta && editor ? (
                            <InlineEdit
                                className="name"
                                value={line.label}
                                ariaLabel={`Edit label ${meta.defaults.label ?? line.label}`}
                                modified={
                                    meta.defaults.label !== undefined &&
                                    line.label !== meta.defaults.label
                                }
                                onCommit={(next) =>
                                    editor.onUpdateLine(meta.id, { label: next }, meta.defaults)
                                }
                            />
                        ) : (
                            line.label
                        )}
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
                </div>,
            );
        case 'note':
            return wrapEditable(
                <small className="ln note" role="row">
                    <span role="cell">
                        {isPrimary && meta && editor ? (
                            <InlineEdit
                                className="note-edit"
                                multiline
                                value={line.text}
                                ariaLabel="Edit tooltip note"
                                modified={
                                    meta.defaults.text !== undefined &&
                                    line.text !== meta.defaults.text
                                }
                                onCommit={(next) =>
                                    editor.onUpdateLine(meta.id, { text: next }, meta.defaults)
                                }
                            />
                        ) : (
                            line.text
                        )}
                    </span>
                </small>,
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
    /** Enables WYSIWYG-lite inline editing on this card. */
    editor?: TooltipEditorProps | undefined;
}

/** One stat's tooltip. The strip popover, the touch sheet, and the grid all render this. */
export function StatTooltipCard({
    model,
    compare,
    summary = false,
    onHold,
    onClose,
    editor,
}: CardProps) {
    const [activeToolsId, setActiveToolsId] = useState<string | null>(null);
    const split = model.pvpValue !== undefined;
    return (
        <article
            className="tip"
            data-stat={model.stat}
            data-compare={compare}
            data-enhanced={model.enhanced}
            data-editing={Boolean(editor)}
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
                        {editor && editor.editCount > 0 && (
                            <button
                                type="button"
                                className="mini tip-reset"
                                title={`Reset all ${model.stat} edits`}
                                onClick={editor.onResetCard}
                            >
                                Reset ({editor.editCount})
                            </button>
                        )}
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
                {model.lines.map((line, index) => {
                    const meta = editor?.lineMeta[index];
                    const nextMeta = editor?.lineMeta[index + 1];
                    const hasNextContinuation = Boolean(
                        meta && nextMeta && nextMeta.id === meta.id && nextMeta.isContinuation,
                    );
                    const blockPrimaryMeta =
                        meta?.isContinuation && index > 0 ? editor?.lineMeta[index - 1] : meta;
                    const primaryLine =
                        meta?.isContinuation && index > 0 ? model.lines[index - 1] : line;
                    const divider =
                        index > 0 &&
                        !meta?.isContinuation &&
                        (line.kind === 'head' || (line.kind === 'row' && Boolean(line.total)));
                    const key = meta
                        ? meta.id + (meta.isContinuation ? ':cont' : '')
                        : index + line.kind + ('label' in line ? line.label : '');
                    return (
                        <TipLine
                            key={key}
                            line={line}
                            primaryLine={primaryLine}
                            onHold={onHold}
                            meta={
                                meta?.isContinuation && blockPrimaryMeta
                                    ? { ...blockPrimaryMeta, isContinuation: true }
                                    : meta
                            }
                            editor={editor}
                            divider={divider}
                            toolsOpen={Boolean(meta && activeToolsId === meta.id)}
                            renderToolsAfter={Boolean(meta && !hasNextContinuation)}
                            onToggleTools={
                                meta && !meta.isContinuation
                                    ? () =>
                                          setActiveToolsId((current) =>
                                              current === meta.id ? null : meta.id,
                                          )
                                    : undefined
                            }
                        />
                    );
                })}
            </div>
            {editor ? (
                <SummaryEditor
                    model={model}
                    loadout={editor.loadout}
                    draft={editor.draft}
                    liveLocale={editor.liveLocale}
                    syncing={editor.syncing}
                    renderParagraph={paragraph}
                    onChangeLocale={editor.onChangeLocale}
                    onResetLocale={editor.onResetLocale}
                />
            ) : (
                summary &&
                model.summary.length > 0 && (
                    <section className="tip-summary" aria-label={model.stat + ' summary text'}>
                        <h4 className="label">
                            Summary text <small>locale/en.json, filled in for this loadout</small>
                        </h4>
                        {model.summary.map((text, index) => (
                            <p key={index}>{paragraph(text)}</p>
                        ))}
                    </section>
                )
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
