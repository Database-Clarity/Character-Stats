import { Fragment, useState, type ReactNode } from 'react';
import { FORMATTING_TOKENS } from '../core/locale';
import clarityLogo from '../editor/assets/clarity-logo.svg';
import { Breakdown, ValueCell } from './Breakdown';
import { statIcons, type StatId } from './data';
import { reconcileOrder, type DisplayLineMeta, type ReferenceLayout } from './draft';
import { Explained } from './Explained';
import { GameIcon } from './GameIcon';
import type { Activity, Cell, Line, Row } from './lines';
import type { SourceItem } from './loadout';
import { getPhrase, LEGEND_DEFAULT_ENTRIES, LEGEND_DEFAULT_TITLE } from './phrases';
import { CREDIT, type TooltipModel } from './tooltip';
import './tooltip.css';

type Phrases = Readonly<Record<string, string>> | undefined;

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
const ActivityTag = ({ activity, phrases }: { activity: Activity; phrases?: Phrases }) => (
    <i className="tag" data-activity={activity}>
        {getPhrase(activity === 'PvE' ? 'tag.pve' : 'tag.pvp', phrases)}
    </i>
);

/** The PvE or PvP column heading, in the same words and color as everywhere else. */
const columnLabel = (column: string, phrases?: Phrases) =>
    column === 'PvE' || column === 'PvP' ? (
        <ActivityTag activity={column} phrases={phrases} />
    ) : (
        column
    );

/** Small icons of the equipped items that change a value, beside its name. */
function ChangedBy({ items }: { items: readonly SourceItem[] }) {
    const names = items.map(({ name }) => name).join(', ');
    return (
        <span className="changed-by" title={'Changed by ' + names}>
            {items.map(({ name, icon }) => (
                <GameIcon key={name} icon={icon} name={name} size={16} />
            ))}
            <span className="sr-only">{'changed by ' + names}</span>
        </span>
    );
}

const rowLabel = (line: Row, phrases: Phrases) => (
    <>
        {line.explain ? (
            <Explained
                explanation={line.explain}
                steps={line.changedBy && line.steps}
                columns={line.stepColumns}
                phrases={phrases}
            >
                {line.label}
            </Explained>
        ) : (
            line.label
        )}
        {line.changedBy && line.changedBy.length > 0 && <ChangedBy items={line.changedBy} />}
    </>
);

const sameText = (a: Cell | null, b: Cell | null) => a?.text === b?.text;

/**
 * A row in Compare: its value at each of the compared stat values, side by side. PvE and PvP
 * share a line where they never differ and get one each where they do.
 */
function CompareRow({
    line,
    value,
    phrases,
}: {
    line: Row & Required<Pick<Row, 'compare'>>;
    value: number;
    phrases?: Phrases;
}) {
    const shared = line.compare.every(({ cells }) => sameText(...cells));
    const lanes = ([0, 1] as const).filter((lane) =>
        shared ? lane === 0 : line.compare.some(({ cells }) => cells[lane]),
    );
    return lanes.map((lane, index) => (
        <div className="ln compare" role="row" key={lane} data-strong={Boolean(line.strong)}>
            <span className="lbl" role="rowheader">
                {index === 0 && rowLabel(line, phrases)}
            </span>
            <span className="lane" role="cell">
                {!shared && <ActivityTag activity={lane ? 'PvP' : 'PvE'} phrases={phrases} />}
            </span>
            {line.compare.map((near) => (
                <span className="near" key={near.value} data-current={near.value === value}>
                    <ValueCell cell={near.cells[lane]} phrases={phrases} />
                </span>
            ))}
        </div>
    ));
}

function TipLine({
    line,
    value,
    comparing,
    onHold,
    phrases,
}: {
    line: Line;
    value: number;
    /** The compared stat values, when Compare is on. */
    comparing: readonly number[] | undefined;
    onHold: ((hash: number) => void) | undefined;
    phrases?: Phrases;
}) {
    switch (line.kind) {
        case 'head':
            return comparing ? (
                <div className={'ln compare head ' + line.tone} role="row">
                    <span className="lbl" role="columnheader">
                        {line.label}
                    </span>
                    <span className="lane" />
                    {comparing.map((near) => (
                        <span
                            className="near"
                            role="columnheader"
                            key={near}
                            data-current={near === value}
                        >
                            {near}
                        </span>
                    ))}
                </div>
            ) : (
                <div className={'ln head ' + line.tone} role="row">
                    <span className="lbl" role="columnheader">
                        {line.label}
                    </span>
                    {line.columns.map((column) => (
                        <span key={column} className="cell" role="columnheader">
                            {columnLabel(column, phrases)}
                        </span>
                    ))}
                </div>
            );
        case 'row': {
            if (comparing && line.compare)
                return (
                    <CompareRow
                        line={{ ...line, compare: line.compare }}
                        value={value}
                        phrases={phrases}
                    />
                );
            // With `changedBy` set, the steps are in the explanation instead of under the value.
            const steps = line.changedBy || comparing ? undefined : line.steps;
            return (
                <div
                    className={
                        'block' +
                        (line.strong ? ' strong' : '') +
                        (line.total ? ' total' : '') +
                        (line.indent ? ' indent' : '') +
                        (steps?.length ? ' worked' : '')
                    }
                    role="rowgroup"
                >
                    <div className={'ln row' + (line.cells.length < 2 ? ' single' : '')} role="row">
                        <span className="lbl" role="rowheader">
                            {rowLabel(line, phrases)}
                        </span>
                        {line.cells.map((cell, index) => (
                            <ValueCell key={index} cell={cell} phrases={phrases} />
                        ))}
                    </div>
                    {steps && <Breakdown steps={steps} phrases={phrases} />}
                </div>
            );
        }
        case 'held':
            return (
                <div className="ln held" role="row">
                    <span className="lbl" role="rowheader">
                        {line.label}
                    </span>
                    <span className="seg mini" role="group" aria-label={line.label}>
                        {line.options.map((option) => (
                            <button
                                key={option.hash}
                                type="button"
                                aria-pressed={option.held}
                                onClick={() => onHold?.(option.hash)}
                            >
                                <GameIcon icon={option.icon} name={option.name} size={16} />
                                {option.name}
                            </button>
                        ))}
                    </span>
                </div>
            );
        case 'note':
            return (
                <p className="ln note" role="row">
                    <span role="cell">{line.text}</span>
                </p>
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

export interface CardProps {
    model: TooltipModel;
    /** Active committed/draft layout for card header overrides and badge phrases. */
    layout?: ReferenceLayout | undefined;
    /** One entry per line: where the owner added dividers, and what a line is called. */
    lineMeta?: readonly (DisplayLineMeta | undefined)[] | undefined;
    /** Readies a weapon from the Mobility tooltip's switch. */
    onHold?: (hash: number) => void;
    /** Shows a close button in the header. The touch sheet passes it. */
    onClose?: () => void;
    /** Edit mode: clicking a line opens it in the panel beside the tooltip. */
    onSelect?: (lineId: string) => void;
    selected?: string | null;
}

/** One stat's tooltip. The strip popover, the touch sheet, and the grid all render this. */
export function StatTooltipCard(props: CardProps) {
    const { model, layout, lineMeta, onHold, onClose, onSelect, selected } = props;
    const split = model.pvpValue !== undefined;
    const phrases = layout?.phrases;
    const card = layout?.cards?.[model.stat];
    const title = card?.title ?? model.stat;
    const comparing = model.lines
        .flatMap((line) => (line.kind === 'row' && line.compare ? [line.compare] : []))[0]
        ?.map(({ value }) => value);

    // A section is a heading with everything under it. It never breaks across two columns, so its
    // values always stand under their PvE and PvP.
    const sections: { line: Line; meta: DisplayLineMeta | undefined }[][] = [];
    model.lines.forEach((line, index) => {
        if (line.kind === 'head' || !sections.length) sections.push([]);
        sections.at(-1)!.push({ line, meta: lineMeta?.[index] });
    });

    return (
        <article
            className="tip"
            data-stat={model.stat}
            data-enhanced={model.enhanced}
            aria-label={
                split
                    ? `${title} ${model.value} in PvE, ${model.pvpValue} in PvP, of ${model.max}`
                    : `${title} ${model.value} of ${model.max}`
            }
        >
            <header className="tip-head">
                <StatIcon stat={model.stat} size={24} />
                <span className="tip-title">
                    <span className="tip-name">
                        <h3>
                            {model.about ? (
                                <Explained explanation={model.about}>{title}</Explained>
                            ) : (
                                title
                            )}
                        </h3>
                        {model.hidden && (
                            <i className="tag">
                                {card?.hiddenTag ?? getPhrase('tag.hidden', phrases)}
                            </i>
                        )}
                    </span>
                    {model.subtitle && (
                        <span className="tip-sub">
                            <GameIcon icon={model.subtitleIcon} name={model.subtitle} size={16} />
                            <span>{model.subtitle}</span>
                        </span>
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
            <a className="credit" href="https://d2clarity.com">
                <img src={clarityLogo} width={18} height={18} alt="" />
                {CREDIT}
            </a>
            <div className="tip-flow">
                <div className="tip-text">
                    {model.summary.map((text, index) => (
                        <p key={index}>{paragraph(text)}</p>
                    ))}
                </div>
                {sections.map((section, index) => (
                    <div
                        className="tip-section"
                        role="table"
                        aria-label={title + ' values'}
                        key={section[0]?.meta?.id ?? index}
                    >
                        {section.map(({ line, meta }, position) => {
                            const content = (
                                <TipLine
                                    line={line}
                                    value={model.value}
                                    comparing={comparing}
                                    onHold={onHold}
                                    phrases={phrases}
                                />
                            );
                            const key = meta?.id ?? position;
                            const divider = line.kind !== 'head' && meta?.divider;
                            if (!onSelect || !meta)
                                return divider ? (
                                    <div className="divided" key={key}>
                                        {content}
                                    </div>
                                ) : (
                                    <Fragment key={key}>{content}</Fragment>
                                );
                            return (
                                <div
                                    className={'pick' + (divider ? ' divided' : '')}
                                    key={key}
                                    data-selected={selected === meta.id}
                                    onClick={() => onSelect(meta.id)}
                                >
                                    {content}
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </article>
    );
}

/** What each mark in the tooltips means, in one glance. */
export function Legend({ layout }: { layout?: ReferenceLayout | undefined }) {
    const phrases = layout?.phrases;
    const legend = layout?.legend;
    const samples: Record<string, ReactNode> = {
        term: <span className="term">Name</span>,
        override: <span className="legend-override">×0.909</span>,
        replaced: <s>105.4s</s>,
        enhanced: <b className="gold">+32.5%</b>,
        none: getPhrase('cell.none', phrases),
        cap: (
            <>
                <i className="tag">{getPhrase('tag.cap', phrases)}</i> 9.00
            </>
        ),
    };
    const order = reconcileOrder(
        LEGEND_DEFAULT_ENTRIES.map(({ id }) => id),
        legend?.order,
    );
    return (
        <section className="legend" aria-label={legend?.title ?? LEGEND_DEFAULT_TITLE}>
            <h2 className="label">{legend?.title ?? LEGEND_DEFAULT_TITLE}</h2>
            <dl>
                {order
                    .filter((id) => !legend?.entries?.[id]?.hidden)
                    .map((id) => (
                        <div key={id}>
                            <dt>{samples[id]}</dt>
                            <dd>
                                {legend?.entries?.[id]?.text ??
                                    LEGEND_DEFAULT_ENTRIES.find((entry) => entry.id === id)
                                        ?.defaultText}
                            </dd>
                        </div>
                    ))}
            </dl>
        </section>
    );
}
