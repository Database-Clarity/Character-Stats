import { Fragment, useState, type ReactNode } from 'react';
import { FORMATTING_TOKENS, type LocaleData } from '../core/locale';
import clarityLogo from '../editor/assets/clarity-logo.svg';
import { statIcons, type StatId } from './data';
import {
    reconcileOrder,
    type CardOverride,
    type CustomLine,
    type DisplayLineMeta,
    type DisplayUnit,
    type LegendEntryOverride,
    type LineDefaults,
    type LineOverride,
    type ReferenceDraft,
    type ReferenceLayout,
    type SignMode,
    type ValueFormatOverride,
} from './draft';
import { GameIcon } from './GameIcon';
import { InlineEdit } from './InlineEdit';
import type { Loadout } from './loadout';
import {
    getPhrase,
    LEGEND_DEFAULT_ENTRIES,
    LEGEND_DEFAULT_SUBTITLE,
    LEGEND_DEFAULT_TITLE,
} from './phrases';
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
const ActivityTag = ({
    activity,
    phrases,
}: {
    activity: Activity;
    phrases?: Readonly<Record<string, string>> | undefined;
}) => (
    <i className="tag" data-activity={activity}>
        {getPhrase(activity === 'PvE' ? 'tag.pve' : 'tag.pvp', phrases)}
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
function ValueCell({
    cell,
    column,
    phrases,
}: {
    cell: Cell | null;
    column: string;
    phrases?: Readonly<Record<string, string>> | undefined;
}) {
    if (!cell) return <span className={'cell' + column} role="cell" />;
    return (
        <span
            className={'cell' + toneClass(cell.tone) + column + (cell.same ? ' same' : '')}
            role="cell"
            title={cell.exact}
            {...(cell.same ? { 'aria-label': cell.text } : {})}
        >
            {cell.capped && <i className="tag">{getPhrase('tag.cap', phrases)}</i>}
            {cell.same ? getPhrase('cell.same', phrases) : cell.text}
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
    onAddCustomLine: (kind: CustomLine['kind']) => void;
    onUpdateCustomLine: (id: string, patch: Partial<Omit<CustomLine, 'id' | 'kind'>>) => void;
    onRemoveCustomLine: (id: string) => void;
    onUpdateCard: (patch: Partial<CardOverride>) => void;
    onChangeLocale: (localeId: string, value: string) => void;
    onResetLocale: (localeId: string) => void;
    onResetCard: () => void;
}

const UNIT_OPTIONS: readonly { value: DisplayUnit; label: string }[] = [
    { value: 'auto', label: 'Default' },
    { value: 'time', label: 'Time (m:ss)' },
    { value: 'seconds', label: 'Seconds (s)' },
    { value: 'percent', label: 'Percent (%)' },
    { value: 'rate', label: 'Rate (%/s)' },
    { value: 'hp', label: 'HP' },
    { value: 'scalar', label: 'Scalar (×)' },
    { value: 'scalarPercent', label: 'Scalar as %' },
    { value: 'percentDelta', label: 'Delta %' },
];

const SIGN_OPTIONS: readonly { value: SignMode; label: string }[] = [
    { value: 'auto', label: 'Default' },
    { value: '+', label: '+ sign' },
    { value: '−', label: '− sign' },
    { value: 'none', label: 'No sign' },
];

function FormatEditor({
    format,
    onChange,
}: {
    format: ValueFormatOverride | undefined;
    onChange: (next: ValueFormatOverride) => void;
}) {
    const current = format ?? {};
    const update = (patch: Partial<ValueFormatOverride>) => {
        const merged: ValueFormatOverride = { ...current, ...patch };
        if (patch.decimals === undefined && Object.hasOwn(patch, 'decimals')) {
            delete merged.decimals;
        }
        onChange(merged);
    };
    return (
        <div className="ln-format-grid" role="group" aria-label="Numeric display format">
            <label>
                <span>Unit</span>
                <select
                    value={current.unit ?? 'auto'}
                    onChange={(event) => update({ unit: event.target.value as DisplayUnit })}
                >
                    {UNIT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                <span>Decimals</span>
                <select
                    value={current.decimals === undefined ? 'auto' : String(current.decimals)}
                    onChange={(event) =>
                        update({
                            decimals:
                                event.target.value === 'auto'
                                    ? undefined
                                    : Number(event.target.value),
                        } as Partial<ValueFormatOverride>)
                    }
                >
                    <option value="auto">Auto</option>
                    {[0, 1, 2, 3, 4].map((d) => (
                        <option key={d} value={d}>
                            {d}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                <span>Sign</span>
                <select
                    value={current.sign ?? 'auto'}
                    onChange={(event) => update({ sign: event.target.value as SignMode })}
                >
                    {SIGN_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                            {opt.label}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                <span>Prefix</span>
                <input
                    type="text"
                    placeholder="none"
                    value={current.prefix ?? ''}
                    onChange={(event) => update({ prefix: event.target.value })}
                />
            </label>
            <label>
                <span>Suffix</span>
                <input
                    type="text"
                    placeholder="auto"
                    value={current.suffix ?? ''}
                    onChange={(event) => update({ suffix: event.target.value })}
                />
            </label>
        </div>
    );
}

function RowToolsBar({
    meta,
    line,
    editor,
}: {
    meta: DisplayLineMeta;
    line: Line;
    editor: TooltipEditorProps;
}) {
    const [formatOpen, setFormatOpen] = useState(Boolean(meta.formatOverride));
    const canHaveHint = (line.kind === 'row' && !line.continued) || line.kind === 'head';
    const hasHint = canHaveHint && Boolean(line.hint);
    const isRow = line.kind === 'row';

    const updateFlag = (patch: Partial<LineOverride>) => {
        if (meta.isCustom) {
            editor.onUpdateCustomLine(meta.id, patch);
        } else {
            editor.onUpdateLine(meta.id, patch, meta.defaults);
        }
    };

    return (
        <div className="ln-tools-wrap">
            <div className="ln-tools" role="toolbar" aria-label="Row actions">
                {(meta.canMoveUp || meta.canMoveDown) && (
                    <>
                        <button
                            type="button"
                            className="mini"
                            disabled={!meta.canMoveUp}
                            title="Move up"
                            onClick={() => editor.onMoveLine(meta.id, -1)}
                        >
                            ↑
                        </button>
                        <button
                            type="button"
                            className="mini"
                            disabled={!meta.canMoveDown}
                            title="Move down"
                            onClick={() => editor.onMoveLine(meta.id, 1)}
                        >
                            ↓
                        </button>
                    </>
                )}
                {meta.isCustom ? (
                    <button
                        type="button"
                        className="mini danger"
                        onClick={() => editor.onRemoveCustomLine(meta.id)}
                    >
                        Delete
                    </button>
                ) : (
                    <button
                        type="button"
                        className="mini"
                        aria-pressed={meta.hidden}
                        onClick={() =>
                            editor.onUpdateLine(meta.id, { hidden: !meta.hidden }, meta.defaults)
                        }
                    >
                        {meta.hidden ? 'Show' : 'Hide'}
                    </button>
                )}
                {canHaveHint && !hasHint && (
                    <button
                        type="button"
                        className="mini"
                        onClick={() => updateFlag({ hint: 'note' })}
                    >
                        + Hint
                    </button>
                )}
                {isRow && (
                    <>
                        <button
                            type="button"
                            className="mini"
                            aria-pressed={Boolean(line.strong)}
                            onClick={() => updateFlag({ strong: !line.strong })}
                        >
                            Bold
                        </button>
                        <button
                            type="button"
                            className="mini"
                            aria-pressed={Boolean(line.total)}
                            onClick={() => updateFlag({ total: !line.total })}
                        >
                            Total
                        </button>
                        <button
                            type="button"
                            className="mini"
                            aria-pressed={Boolean(line.indent)}
                            onClick={() => updateFlag({ indent: !line.indent })}
                        >
                            Indent
                        </button>
                    </>
                )}
                <button
                    type="button"
                    className="mini"
                    aria-pressed={Boolean(meta.divider)}
                    onClick={() => updateFlag({ divider: !meta.divider })}
                >
                    Divider
                </button>
                {meta.canFormat && (
                    <button
                        type="button"
                        className="mini"
                        aria-expanded={formatOpen}
                        aria-pressed={formatOpen || Boolean(meta.formatOverride)}
                        onClick={() => setFormatOpen(!formatOpen)}
                    >
                        Format{meta.formatOverride ? ' •' : ''}
                    </button>
                )}
                {!meta.isCustom && meta.modified && (
                    <button
                        type="button"
                        className="mini"
                        onClick={() => editor.onResetLine(meta.id)}
                    >
                        Reset
                    </button>
                )}
            </div>
            {meta.canFormat && formatOpen && (
                <FormatEditor
                    format={meta.formatOverride}
                    onChange={(format) => editor.onUpdateLine(meta.id, { format }, meta.defaults)}
                />
            )}
        </div>
    );
}

function TipLine({
    line,
    primaryLine,
    onHold,
    phrases,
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
    phrases?: Readonly<Record<string, string>> | undefined;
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

    const commitLineField = (patch: Partial<LineOverride>) => {
        if (!meta || !editor) return;
        if (meta.isCustom) {
            editor.onUpdateCustomLine(meta.id, patch);
        } else {
            editor.onUpdateLine(meta.id, patch, meta.defaults);
        }
    };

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
                            title="Style, format, move, hide, or reset row"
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
                    <RowToolsBar meta={meta} line={primaryLine ?? line} editor={editor} />
                )}
            </div>
        );
    };

    const dividerAttr =
        !editing && divider !== undefined ? { 'data-divider': String(divider) } : {};

    switch (line.kind) {
        case 'head':
            return wrapEditable(
                <div
                    className={`ln head ${line.layout}${toneClass(line.tone)}`}
                    role="row"
                    {...dividerAttr}
                >
                    <span className="lbl" role="columnheader">
                        {line.credit ? (
                            <a className="credit" href="https://d2clarity.com">
                                <img src={clarityLogo} width={16} height={16} alt="" />
                                <b>{line.label}</b>
                            </a>
                        ) : isPrimary && meta && editor ? (
                            <>
                                <InlineEdit
                                    className="name"
                                    value={line.label}
                                    ariaLabel={`Edit heading ${meta.defaults.label ?? line.label}`}
                                    modified={
                                        meta.isCustom ||
                                        (meta.defaults.label !== undefined &&
                                            line.label !== meta.defaults.label)
                                    }
                                    onCommit={(next) => commitLineField({ label: next })}
                                />
                                {line.hint !== undefined && (
                                    <InlineEdit
                                        className="hint-edit"
                                        value={line.hint}
                                        allowEmpty
                                        placeholder="+ hint"
                                        ariaLabel={`Edit hint for ${line.label}`}
                                        modified={line.hint !== (meta.defaults.hint ?? '')}
                                        onCommit={(next) => commitLineField({ hint: next })}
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
                    {...dividerAttr}
                >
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
                        {line.tag && <ActivityTag activity={line.tag} phrases={phrases} />}
                        {!line.continued &&
                            (isPrimary && meta && editor ? (
                                <InlineEdit
                                    className="name"
                                    value={line.label}
                                    ariaLabel={`Edit label ${meta.defaults.label ?? line.label}`}
                                    modified={
                                        meta.isCustom ||
                                        (meta.defaults.label !== undefined &&
                                            line.label !== meta.defaults.label)
                                    }
                                    onCommit={(next) => commitLineField({ label: next })}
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
                                    onCommit={(next) => commitLineField({ hint: next })}
                                />
                            ) : null
                        ) : line.continued &&
                          editing &&
                          meta &&
                          editor &&
                          line.hint !== undefined ? (
                            <InlineEdit
                                className="hint-edit"
                                value={line.hint}
                                allowEmpty
                                placeholder="+ PvP hint"
                                ariaLabel={`Edit PvP hint for ${line.label}`}
                                modified={line.hint !== (meta.defaults.pvpHint ?? '')}
                                onCommit={(next) =>
                                    editor.onUpdateLine(meta.id, { pvpHint: next }, meta.defaults)
                                }
                            />
                        ) : (
                            <Hint text={line.hint} />
                        )}
                        {isPrimary && hidden && <i className="tag">Hidden</i>}
                    </span>
                    {meta?.isCustom && isPrimary && editor ? (
                        <span className="cell" role="cell">
                            <InlineEdit
                                className="col-edit"
                                value={line.cells[0]?.text ?? ''}
                                allowEmpty
                                placeholder="+ value"
                                ariaLabel={`Edit value for ${line.label}`}
                                modified
                                onCommit={(next) =>
                                    editor.onUpdateCustomLine(meta.id, { value: next })
                                }
                            />
                        </span>
                    ) : (
                        line.cells.map((cell, index) => (
                            <ValueCell
                                key={index + (cell?.same ? '=' : '') + (cell?.text ?? '')}
                                cell={cell}
                                column={columnClass(line.layout, index)}
                                phrases={phrases}
                            />
                        ))
                    )}
                </div>,
            );
        case 'mod':
            return wrapEditable(
                <div className="ln mod" role="row" {...dividerAttr}>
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
                                {tag && <ActivityTag activity={tag} phrases={phrases} />}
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
                <div className="ln held" role="row" {...dividerAttr}>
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
                                onCommit={(next) => commitLineField({ label: next })}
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
                <small className="ln note" role="row" {...dividerAttr}>
                    <span role="cell">
                        {isPrimary && meta && editor ? (
                            <InlineEdit
                                className="note-edit"
                                multiline
                                value={line.text}
                                ariaLabel="Edit tooltip note"
                                modified={
                                    meta.isCustom ||
                                    (meta.defaults.text !== undefined &&
                                        line.text !== meta.defaults.text)
                                }
                                onCommit={(next) => commitLineField({ text: next })}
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
    /** Active committed/draft layout for card header overrides, dividers, and badge phrases. */
    layout?: ReferenceLayout | undefined;
    /** Line metadata for view-mode explicit dividers. */
    lineMeta?: (DisplayLineMeta | undefined)[] | undefined;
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
    layout,
    lineMeta,
    onHold,
    onClose,
    editor,
}: CardProps) {
    const [activeToolsId, setActiveToolsId] = useState<string | null>(null);
    const split = model.pvpValue !== undefined;
    const phrases = layout?.phrases;
    const cardOverride = layout?.cards?.[model.stat];
    const displayTitle = cardOverride?.title ?? model.stat;
    const hiddenBadgeText = cardOverride?.hiddenTag ?? getPhrase('tag.hidden', phrases);
    const resolvedMeta = editor?.lineMeta ?? lineMeta;

    return (
        <article
            className="tip"
            data-stat={model.stat}
            data-compare={compare}
            data-enhanced={model.enhanced}
            data-editing={Boolean(editor)}
            aria-label={
                split
                    ? `${displayTitle} ${model.value} in PvE, ${model.pvpValue} in PvP, of ${model.max}`
                    : `${displayTitle} ${model.value} of ${model.max}`
            }
        >
            <header className="tip-head">
                <StatIcon stat={model.stat} size={24} />
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>
                            {editor ? (
                                <InlineEdit
                                    value={displayTitle}
                                    ariaLabel={`Edit card title for ${model.stat}`}
                                    modified={displayTitle !== model.stat}
                                    onCommit={(next) => editor.onUpdateCard({ title: next })}
                                />
                            ) : (
                                displayTitle
                            )}
                        </h3>
                        {model.hidden &&
                            (editor ? (
                                <i className="tag">
                                    <InlineEdit
                                        value={hiddenBadgeText}
                                        ariaLabel="Edit Hidden badge text"
                                        modified={Boolean(cardOverride?.hiddenTag)}
                                        onCommit={(next) =>
                                            editor.onUpdateCard({ hiddenTag: next })
                                        }
                                    />
                                </i>
                            ) : (
                                <i className="tag">{hiddenBadgeText}</i>
                            ))}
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
                            <ActivityTag activity="PvE" phrases={phrases} />
                            <b>{model.value}</b>
                            <ActivityTag activity="PvP" phrases={phrases} />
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
            <div className="tip-body" role="table" aria-label={displayTitle + ' effects'}>
                {model.lines.map((line, index) => {
                    const meta = resolvedMeta?.[index];
                    const nextMeta = resolvedMeta?.[index + 1];
                    const hasNextContinuation = Boolean(
                        meta && nextMeta && nextMeta.id === meta.id && nextMeta.isContinuation,
                    );
                    const blockPrimaryMeta =
                        meta?.isContinuation && index > 0 ? resolvedMeta?.[index - 1] : meta;
                    const primaryLine =
                        meta?.isContinuation && index > 0 ? model.lines[index - 1] : line;
                    const divider = meta?.isContinuation ? false : meta?.divider;
                    const key = meta
                        ? meta.id + (meta.isContinuation ? ':cont' : '')
                        : index + line.kind + ('label' in line ? line.label : '');
                    return (
                        <TipLine
                            key={key}
                            line={line}
                            primaryLine={primaryLine}
                            onHold={onHold}
                            phrases={phrases}
                            meta={
                                editor
                                    ? meta?.isContinuation && blockPrimaryMeta
                                        ? { ...blockPrimaryMeta, isContinuation: true }
                                        : meta
                                    : undefined
                            }
                            editor={editor}
                            divider={divider}
                            toolsOpen={Boolean(editor && meta && activeToolsId === meta.id)}
                            renderToolsAfter={Boolean(editor && meta && !hasNextContinuation)}
                            onToggleTools={
                                editor && meta && !meta.isContinuation
                                    ? () =>
                                          setActiveToolsId((current) =>
                                              current === meta.id ? null : meta.id,
                                          )
                                    : undefined
                            }
                        />
                    );
                })}
                {editor && (
                    <div
                        className="tip-add-bar"
                        role="group"
                        aria-label={`Add custom item to ${model.stat}`}
                    >
                        <button
                            type="button"
                            className="mini"
                            onClick={() => editor.onAddCustomLine('head')}
                        >
                            + Heading
                        </button>
                        <button
                            type="button"
                            className="mini"
                            onClick={() => editor.onAddCustomLine('row')}
                        >
                            + Row
                        </button>
                        <button
                            type="button"
                            className="mini"
                            onClick={() => editor.onAddCustomLine('note')}
                        >
                            + Note
                        </button>
                    </div>
                )}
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
                    <section className="tip-summary" aria-label={displayTitle + ' summary text'}>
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

export interface LegendEditorProps {
    onUpdateMeta: (patch: { title?: string; subtitle?: string }) => void;
    onUpdateEntry: (id: string, patch: Partial<LegendEntryOverride>) => void;
    onMoveEntry: (id: string, delta: -1 | 1) => void;
    onReset: () => void;
}

/** How to read the tooltips: the visual grammar a partner app would copy. */
export function LegendCard({
    layout,
    editor,
}: {
    layout?: ReferenceLayout | undefined;
    editor?: LegendEditorProps | undefined;
}) {
    const [openEntry, setOpenEntry] = useState<string | null>(null);
    const phrases = layout?.phrases;
    const legend = layout?.legend;
    const title = legend?.title ?? LEGEND_DEFAULT_TITLE;
    const subtitle = legend?.subtitle ?? LEGEND_DEFAULT_SUBTITLE;

    const samples: Record<string, ReactNode> = {
        activity: (
            <>
                <ActivityTag activity="PvE" phrases={phrases} />
                <ActivityTag activity="PvP" phrases={phrases} />
            </>
        ),
        shared: <span>+15.0%</span>,
        enhanced: <span className="gold">+32.5%</span>,
        preview: <span className="off">+0.0%</span>,
        same: <span className="same">{getPhrase('cell.same', phrases)}</span>,
        cap: (
            <>
                <i className="tag">{getPhrase('tag.cap', phrases)}</i>6.00
            </>
        ),
        combo: (
            <>
                <span className="game-icon letter legend-icon" aria-hidden>
                    A
                </span>
                <span className="plus">+</span>
                <span className="game-icon letter legend-icon" aria-hidden>
                    B
                </span>
            </>
        ),
        hidden: <i className="tag">{getPhrase('tag.hidden', phrases)}</i>,
        clarity: <span className="legend-bar" aria-hidden />,
    };

    const naturalIds = LEGEND_DEFAULT_ENTRIES.map((item) => item.id);
    const orderedIds = reconcileOrder(naturalIds, legend?.order);
    const defaultMap = new Map(LEGEND_DEFAULT_ENTRIES.map((item) => [item.id, item.defaultText]));
    const hasEdits = Boolean(legend);

    return (
        <article className="tip legend" data-editing={Boolean(editor)} aria-label={title}>
            <header className="tip-head">
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>
                            {editor ? (
                                <InlineEdit
                                    value={title}
                                    ariaLabel="Edit Legend title"
                                    modified={title !== LEGEND_DEFAULT_TITLE}
                                    onCommit={(next) => editor.onUpdateMeta({ title: next })}
                                />
                            ) : (
                                title
                            )}
                        </h3>
                        {editor && hasEdits && (
                            <button
                                type="button"
                                className="mini tip-reset"
                                onClick={editor.onReset}
                            >
                                Reset
                            </button>
                        )}
                    </span>
                    <small className="tip-sub">
                        {editor ? (
                            <InlineEdit
                                value={subtitle}
                                allowEmpty
                                placeholder="+ subtitle"
                                ariaLabel="Edit Legend subtitle"
                                modified={subtitle !== LEGEND_DEFAULT_SUBTITLE}
                                onCommit={(next) => editor.onUpdateMeta({ subtitle: next })}
                            />
                        ) : (
                            subtitle
                        )}
                    </small>
                </span>
            </header>
            <div className="tip-body" role="table" aria-label="Legend entries">
                {orderedIds.map((id, index) => {
                    const entryOverride = legend?.entries?.[id];
                    const hidden = Boolean(entryOverride?.hidden);
                    if (hidden && !editor) return null;
                    const defaultText = defaultMap.get(id) ?? '';
                    const text = entryOverride?.text ?? defaultText;
                    const modified = Boolean(entryOverride);
                    const toolsOpen = Boolean(editor && openEntry === id);
                    const row = (
                        <div className="ln legend-row" role="row">
                            <span className="cell" role="cell">
                                {samples[id]}
                            </span>
                            <span className="legend-text" role="cell">
                                {editor ? (
                                    <InlineEdit
                                        value={text}
                                        ariaLabel={`Edit legend text for ${id}`}
                                        modified={text !== defaultText}
                                        onCommit={(next) =>
                                            editor.onUpdateEntry(id, { text: next })
                                        }
                                    />
                                ) : (
                                    text
                                )}
                                {editor && hidden && <i className="tag">Hidden</i>}
                            </span>
                        </div>
                    );
                    if (!editor) return <Fragment key={id}>{row}</Fragment>;
                    return (
                        <div
                            className="ln-edit-item"
                            key={id}
                            data-hidden={hidden}
                            data-modified={modified}
                        >
                            <div className="ln-edit-main">
                                <button
                                    type="button"
                                    className="ln-handle"
                                    aria-label={`Legend actions for ${id}`}
                                    aria-expanded={toolsOpen}
                                    aria-pressed={toolsOpen}
                                    data-modified={modified}
                                    data-hidden={hidden}
                                    onClick={() =>
                                        setOpenEntry((current) => (current === id ? null : id))
                                    }
                                >
                                    ≡
                                </button>
                                <div className="ln-edit-content">{row}</div>
                            </div>
                            {toolsOpen && (
                                <div className="ln-tools-wrap">
                                    <div
                                        className="ln-tools"
                                        role="toolbar"
                                        aria-label="Legend entry actions"
                                    >
                                        <button
                                            type="button"
                                            className="mini"
                                            disabled={index === 0}
                                            onClick={() => editor.onMoveEntry(id, -1)}
                                        >
                                            ↑
                                        </button>
                                        <button
                                            type="button"
                                            className="mini"
                                            disabled={index === orderedIds.length - 1}
                                            onClick={() => editor.onMoveEntry(id, 1)}
                                        >
                                            ↓
                                        </button>
                                        <button
                                            type="button"
                                            className="mini"
                                            aria-pressed={hidden}
                                            onClick={() =>
                                                editor.onUpdateEntry(id, { hidden: !hidden })
                                            }
                                        >
                                            {hidden ? 'Show' : 'Hide'}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </article>
    );
}
