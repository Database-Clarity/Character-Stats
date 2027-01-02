import { GameIcon } from './GameIcon';
import { Explained } from './Explained';
import type { Cell, Step } from './lines';
import { getPhrase } from './phrases';

type Phrases = Readonly<Record<string, string>> | undefined;

/** One value in its activity's column. An empty one says so to screen readers. */
export function ValueCell({
    cell,
    phrases,
    blank = false,
}: {
    cell: Cell | null;
    phrases?: Phrases;
    /** Leave an empty cell blank, as in a breakdown, where the line above still counts. */
    blank?: boolean;
}) {
    if (!cell) {
        return (
            <span className="cell" role="cell">
                <span aria-hidden>{blank ? '' : getPhrase('cell.none', phrases)}</span>
                <span className="sr-only">{blank ? 'No change' : 'Does not apply'}</span>
            </span>
        );
    }
    return (
        <span
            className={'cell' + (cell.tone === 'on' ? '' : ' ' + cell.tone)}
            role="cell"
            title={cell.exact}
        >
            {cell.capped && <i className="tag">{getPhrase('tag.cap', phrases)}</i>}
            {cell.replaced ? (
                <>
                    <s>{cell.text}</s>
                    <span className="sr-only">replaced</span>
                </>
            ) : (
                cell.text
            )}
        </span>
    );
}

/** Whether a breakdown line is called by its data field instead of by who contributes it. */
export const stepShowsField = ({ field, icon, override }: Step) =>
    Boolean(field && icon && !override);

/**
 * One name per line, short enough not to wrap on a phone: an item by its own name, and the equipped
 * ability, which the tooltip's header already names, by its data field. The note has both.
 */
function StepName({ step }: { step: Step }) {
    const { source, field, explain } = step;
    const name = stepShowsField(step) ? field : source;
    if (!explain) return <b>{name}</b>;
    const title = field && source !== field ? `${source}: ${field}` : explain.title;
    return <Explained explanation={{ ...explain, title }}>{name}</Explained>;
}

/** How a value is worked out: one line per contribution, highlighted when an override makes it. */
export function Breakdown({ steps, phrases }: { steps: readonly Step[]; phrases?: Phrases }) {
    return steps.map((step, index) => (
        <div className="ln step" role="row" data-override={Boolean(step.override)} key={index}>
            <span className="lbl" role="rowheader">
                {step.icon && <GameIcon icon={step.icon} name={step.source} size={18} />}
                <span className="step-text">
                    <StepName step={step} />
                </span>
            </span>
            {step.cells.map((cell, column) => (
                <ValueCell key={column} cell={cell} phrases={phrases} blank />
            ))}
        </div>
    ));
}
