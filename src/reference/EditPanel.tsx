import { stepShowsField } from './Breakdown';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { resolveLocale, type LocaleData } from '../core/locale';
import { TemplateEditor } from '../editor/components/TemplateEditor';
import type { Stat } from './data';
import {
    addCustomLine,
    insertableValues,
    moveLine,
    removeCustomLine,
    resetCard,
    resetLineOverride,
    resetLocaleOverride,
    setCardOverride,
    setLineOverride,
    setLocaleOverride,
    setTermOverride,
    updateCustomLine,
    validateLocaleDraft,
    type AppliedTooltipModel,
    type DisplayLineMeta,
    type DisplayUnit,
    type ReferenceDraft,
    type SignMode,
    type ValueFormatOverride,
} from './draft';
import type { Line } from './lines';
import type { Loadout } from './loadout';
import { SortableList } from './SortableList';
import { defaultTerm, type Explanation } from './terms';
import {
    buildTooltip,
    renderMobilityLocaleEntries,
    renderStatLocaleEntry,
    type SummaryEntry,
} from './tooltip';

export type Edit = (change: (draft: ReferenceDraft) => ReferenceDraft) => void;

interface Props {
    applied: AppliedTooltipModel;
    loadout: Loadout;
    draft: ReferenceDraft;
    /** The texts as they are in the repository. */
    liveLocale: LocaleData;
    edit: Edit;
    /** The line whose settings are open. */
    selected: string | null;
    onSelect: (lineId: string | null) => void;
}

const statTexts = ['BaseStatTooltip', 'EnhancedStatTooltip', 'Overview'] as const;
type StatText = (typeof statTexts)[number];

function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
    const id = useId();
    return (
        <div className="edit-field">
            <label htmlFor={id}>{label}</label>
            {children(id)}
        </div>
    );
}

function TextField({
    label,
    value,
    onChange,
    multiline = false,
    placeholder,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    multiline?: boolean;
    placeholder?: string;
}) {
    return (
        <Field label={label}>
            {(id) =>
                multiline ? (
                    <textarea
                        id={id}
                        rows={3}
                        value={value}
                        onChange={(event) => onChange(event.target.value)}
                    />
                ) : (
                    <input
                        id={id}
                        type="text"
                        value={value}
                        placeholder={placeholder}
                        onChange={(event) => onChange(event.target.value)}
                    />
                )
            }
        </Field>
    );
}

/** One string of `locale/en.json`, which every partner app and every translation is based on. */
function LocaleField({
    entry,
    label = entry.label,
    sampleOf,
    props: { draft, liveLocale, edit },
}: {
    entry: Pick<SummaryEntry, 'localeId' | 'label' | 'template'>;
    label?: string;
    sampleOf?: (token: string) => string | undefined;
    props: Pick<Props, 'draft' | 'liveLocale' | 'edit'>;
}) {
    const { localeId, template } = entry;
    const issues = validateLocaleDraft(localeId, template);
    const modified =
        Object.hasOwn(draft.locale, localeId) &&
        draft.locale[localeId] !== resolveLocale(liveLocale, localeId);
    return (
        <div className="edit-field">
            <div className="edit-field-head">
                <span>{label}</span>
                {modified && (
                    <button
                        type="button"
                        className="mini"
                        onClick={() => edit((current) => resetLocaleOverride(current, localeId))}
                    >
                        Undo changes
                    </button>
                )}
            </div>
            <TemplateEditor
                value={template}
                label={label}
                options={insertableValues(localeId)}
                sampleOf={sampleOf ?? (() => undefined)}
                invalid={issues.length > 0}
                onChange={(value) =>
                    edit((current) => setLocaleOverride(current, localeId, value, liveLocale))
                }
            />
            {issues.map(({ message }) => (
                <p className="edit-error" role="alert" key={message}>
                    {message}
                </p>
            ))}
        </div>
    );
}

/** The tooltip's own text, in each version it has. */
function Texts(props: Props) {
    const { applied, loadout, draft, liveLocale } = props;
    const { stat } = applied.model;
    const armor = stat === 'Mobility' ? undefined : stat;
    const [tab, setTab] = useState('now');
    const tabs: [string, string][] = armor
        ? [
              ['now', 'Shown now'],
              ['BaseStatTooltip', '0–100'],
              ['EnhancedStatTooltip', '101–200'],
              ['Overview', 'What the stat does'],
          ]
        : [
              ['now', 'Shown now'],
              ['rules', 'Rules and classes'],
              ['sources', 'Items'],
          ];
    const render = (key: StatText, locale: Record<string, string>) =>
        armor && renderStatLocaleEntry(loadout, armor as Stat, key, locale, liveLocale);
    const entries =
        tab === 'now'
            ? applied.model.summaryEntries
            : armor
              ? [render(tab as StatText, draft.locale)].filter((entry) => entry !== undefined)
              : renderMobilityLocaleEntries(tab as 'rules' | 'sources', draft.locale, liveLocale);
    /** What a placeholder reads as, by rendering it alone in place of the whole string. */
    const sampleOf = (localeId: string) => (token: string) => {
        const only = { [localeId]: token };
        const key = statTexts.find((name) => localeId === armor + '.' + name);
        const entry = key
            ? render(key, only)
            : buildTooltip(loadout, stat, {
                  baseLocale: liveLocale,
                  localeOverrides: only,
              }).summaryEntries.find((candidate) => candidate.localeId === localeId);
        return entry?.paragraphs.join(' ').trim();
    };
    return (
        <section className="edit-section" aria-label="Text">
            <h3 className="label">Text</h3>
            <div className="seg edit-tabs" role="group" aria-label="Version of the text">
                {tabs.map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={tab === key}
                        onClick={() => setTab(key)}
                    >
                        {label}
                    </button>
                ))}
            </div>
            {entries.map((entry) => (
                <LocaleField
                    key={entry.localeId}
                    entry={entry}
                    sampleOf={sampleOf(entry.localeId)}
                    props={props}
                />
            ))}
        </section>
    );
}

/** The wording behind a name: shared locale strings, or the page's own explanation. */
function ExplanationField({
    explanation,
    label,
    props,
}: {
    explanation: Explanation;
    label: string;
    props: Props;
}) {
    const { draft, liveLocale, edit } = props;
    if (explanation.localeIds)
        return explanation.localeIds.map((localeId) => {
            const template = draft.locale[localeId] ?? resolveLocale(liveLocale, localeId);
            return (
                template !== undefined && (
                    <LocaleField
                        key={localeId}
                        entry={{ localeId, label, template }}
                        label={label}
                        props={props}
                    />
                )
            );
        });
    const shipped = defaultTerm(explanation.key);
    return (
        <TextField
            label={label}
            multiline
            value={draft.terms?.[explanation.key]?.text ?? shipped ?? explanation.text}
            onChange={(text) =>
                edit((current) =>
                    setTermOverride(current, explanation.key, {
                        text: text === shipped ? undefined : text,
                    }),
                )
            }
        />
    );
}

const units: [DisplayUnit, string][] = [
    ['auto', 'As it ships'],
    ['time', 'Minutes (1:45)'],
    ['seconds', 'Seconds (105.4s)'],
    ['percent', 'Percent (10%)'],
    ['rate', 'Percent per second (20%/s)'],
    ['hp', 'Health (100 HP)'],
    ['scalar', 'Multiplier (0.9)'],
    ['scalarPercent', 'Multiplier as percent (90%)'],
    ['percentDelta', 'Multiplier as change (−10%)'],
];
const signs: [SignMode, string][] = [
    ['auto', 'As it ships'],
    ['+', '+'],
    ['−', '−'],
    ['none', 'None'],
];

function FormatFields({
    format = {},
    onChange,
}: {
    format: ValueFormatOverride | undefined;
    onChange: (format: ValueFormatOverride) => void;
}) {
    const set = (patch: {
        [Key in keyof ValueFormatOverride]: ValueFormatOverride[Key] | undefined;
    }) =>
        onChange(
            Object.fromEntries(
                Object.entries({ ...format, ...patch }).filter(([, value]) => value !== undefined),
            ),
        );
    return (
        <div className="edit-columns">
            <Field label="Number format">
                {(id) => (
                    <select
                        id={id}
                        value={format.unit ?? 'auto'}
                        onChange={(event) => set({ unit: event.target.value as DisplayUnit })}
                    >
                        {units.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                )}
            </Field>
            <Field label="Decimals">
                {(id) => (
                    <select
                        id={id}
                        value={format.decimals ?? ''}
                        onChange={({ target: { value } }) =>
                            set({ decimals: value ? Number(value) : undefined })
                        }
                    >
                        <option value="">As it ships</option>
                        {[0, 1, 2, 3, 4].map((count) => (
                            <option key={count}>{count}</option>
                        ))}
                    </select>
                )}
            </Field>
            <Field label="Sign">
                {(id) => (
                    <select
                        id={id}
                        value={format.sign ?? 'auto'}
                        onChange={(event) => set({ sign: event.target.value as SignMode })}
                    >
                        {signs.map(([value, label]) => (
                            <option key={value} value={value}>
                                {label}
                            </option>
                        ))}
                    </select>
                )}
            </Field>
            <TextField
                label="Before the number"
                value={format.prefix ?? ''}
                onChange={(prefix) => set({ prefix })}
            />
            <TextField
                label="After the number"
                value={format.suffix ?? ''}
                onChange={(suffix) => set({ suffix })}
            />
        </div>
    );
}

/** Everything about one line of the tooltip. */
function LineSettings({ line, meta, props }: { line: Line; meta: DisplayLineMeta; props: Props }) {
    const { applied, draft, edit } = props;
    const { stat } = applied.model;
    const { id, defaults } = meta;
    const custom = draft.customLines?.[stat]?.find((entry) => entry.id === id);
    const set = (patch: Parameters<typeof setLineOverride>[2]) =>
        edit((current) =>
            custom
                ? updateCustomLine(current, stat, id, patch)
                : setLineOverride(current, id, patch, defaults),
        );
    const styles =
        line.kind === 'row'
            ? ([
                  ['strong', 'Bold', line.strong],
                  ['total', 'Result of the lines above', line.total],
                  ['indent', 'Indented', line.indent],
                  ['divider', 'Line above', meta.divider],
              ] as const)
            : ([['divider', 'Line above', meta.divider]] as const);
    // The same explanation can stand behind several steps; it is edited once.
    const steps =
        line.kind === 'row'
            ? (line.steps ?? []).filter(
                  ({ explain }, index, all) =>
                      explain &&
                      explain.key !== line.explain?.key &&
                      all.findIndex((step) => step.explain?.key === explain.key) === index,
              )
            : [];
    return (
        <div className="line-settings">
            {line.kind === 'note' ? (
                <TextField
                    label="Text"
                    multiline
                    value={line.text}
                    onChange={(text) => set({ text })}
                />
            ) : (
                <TextField label="Name" value={line.label} onChange={(label) => set({ label })} />
            )}
            {custom?.kind === 'row' && (
                <TextField
                    label="Value"
                    value={custom.value ?? ''}
                    onChange={(value) =>
                        edit((current) => updateCustomLine(current, stat, id, { value }))
                    }
                />
            )}
            {line.kind === 'row' && line.explain && (
                <ExplanationField explanation={line.explain} label="Explanation" props={props} />
            )}
            {meta.canFormat && (
                <FormatFields format={meta.formatOverride} onChange={(format) => set({ format })} />
            )}
            <div className="edit-checks">
                {styles.map(([key, label, checked]) => (
                    <label key={key}>
                        <input
                            type="checkbox"
                            checked={Boolean(checked)}
                            onChange={(event) => set({ [key]: event.target.checked })}
                        />
                        {label}
                    </label>
                ))}
            </div>
            {steps.length > 0 && (
                <fieldset className="edit-steps">
                    <legend>How it is worked out</legend>
                    {steps.map(({ explain, source, field, ...step }) => (
                        <div key={explain!.key}>
                            {field && <b>{source}</b>}
                            {!explain!.localeIds && (
                                <TextField
                                    label={
                                        !field || stepShowsField({ source, field, ...step })
                                            ? 'Name'
                                            : 'Name in its note'
                                    }
                                    value={explain!.title}
                                    onChange={(title) =>
                                        edit((current) =>
                                            setTermOverride(current, explain!.key, { title }),
                                        )
                                    }
                                />
                            )}
                            <ExplanationField
                                explanation={explain!}
                                label={explain!.localeIds ? explain!.title : 'Explanation'}
                                props={props}
                            />
                        </div>
                    ))}
                </fieldset>
            )}
            {custom ? (
                <button
                    type="button"
                    className="danger"
                    onClick={() => edit((current) => removeCustomLine(current, stat, id))}
                >
                    Delete this line
                </button>
            ) : (
                meta.modified && (
                    <button
                        type="button"
                        onClick={() => edit((current) => resetLineOverride(current, id))}
                    >
                        Reset this line
                    </button>
                )
            )}
        </div>
    );
}

function Lines(props: Props) {
    const { applied, draft, edit, selected, onSelect } = props;
    const { model, lineMeta } = applied;
    const { stat } = model;
    const root = useRef<HTMLElement>(null);
    const entries = model.lines.flatMap((line, index) => {
        const meta = lineMeta[index];
        return meta
            ? [
                  {
                      line,
                      meta,
                      name: line.kind === 'note' ? line.text : line.label || 'PvE and PvP headings',
                  },
              ]
            : [];
    });
    useEffect(() => {
        root.current
            ?.querySelector('[data-selected="true"]')
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [selected]);
    const add = (kind: 'head' | 'row' | 'note') => {
        const next = addCustomLine(draft, stat, kind);
        edit(() => next);
        onSelect(next.customLines?.[stat]?.at(-1)?.id ?? null);
    };
    return (
        <section className="edit-section" aria-label="Lines" ref={root}>
            <h3 className="label">Lines</h3>
            <SortableList
                label="Lines of the tooltip"
                items={entries.map(({ meta, name }) => ({
                    id: meta.id,
                    name,
                    fixed: !meta.canMove,
                }))}
                onMove={(id, to) => edit((current) => moveLine(current, applied, id, to))}
            >
                {(id, handle) => {
                    const { line, meta, name } = entries.find((entry) => entry.meta.id === id)!;
                    const open = selected === id;
                    return (
                        <div className="line-item" data-selected={open} data-kind={line.kind}>
                            <div className="line-item-bar">
                                {handle}
                                <input
                                    type="checkbox"
                                    checked={!meta.hidden}
                                    title={meta.hidden ? 'Show' : 'Hide'}
                                    aria-label={'Show ' + name}
                                    onChange={(event) =>
                                        edit((current) =>
                                            setLineOverride(
                                                current,
                                                id,
                                                { hidden: !event.target.checked },
                                                meta.defaults,
                                            ),
                                        )
                                    }
                                />
                                <button
                                    type="button"
                                    className="line-item-name"
                                    aria-expanded={open}
                                    onClick={() => onSelect(open ? null : id)}
                                >
                                    <span>{name}</span>
                                    {meta.modified && <i className="tag">Changed</i>}
                                    <span className="chevron" aria-hidden />
                                </button>
                            </div>
                            {open && <LineSettings line={line} meta={meta} props={props} />}
                        </div>
                    );
                }}
            </SortableList>
            <div className="edit-add" role="group" aria-label="Add a line">
                <button type="button" onClick={() => add('head')}>
                    + Heading
                </button>
                <button type="button" onClick={() => add('row')}>
                    + Value
                </button>
                <button type="button" onClick={() => add('note')}>
                    + Note
                </button>
            </div>
        </section>
    );
}

/** Edits one tooltip, beside the tooltip itself. Every change shows there at once. */
export function EditPanel(props: Props) {
    const { applied, draft, edit, onSelect } = props;
    const { stat } = applied.model;
    const title = draft.cards?.[stat]?.title ?? stat;
    const reset = resetCard(draft, stat);
    return (
        <div className="edit-panel">
            <div className="edit-panel-head">
                <TextField
                    label="Title"
                    value={title}
                    onChange={(value) =>
                        edit((current) => setCardOverride(current, stat, { title: value }))
                    }
                />
                <button
                    type="button"
                    disabled={JSON.stringify(reset) === JSON.stringify(draft)}
                    onClick={() => {
                        onSelect(null);
                        edit((current) => resetCard(current, stat));
                    }}
                >
                    Reset this tooltip
                </button>
            </div>
            <div className="edit-panel-columns">
                <Texts key={stat} {...props} />
                <Lines {...props} />
            </div>
        </div>
    );
}
