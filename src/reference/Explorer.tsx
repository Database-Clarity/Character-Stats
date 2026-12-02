import { useMemo, useState } from 'react';
import { number } from './BuildPatterns';
import { milestones, statNames, type Stat } from './data';
import type { Loadout } from './loadout';
import { metricsFor, type Metric } from './patternData';

const plot = { left: 56, right: 623, top: 20, bottom: 177 };
const x = (value: number) => plot.left + (value / 200) * (plot.right - plot.left);

function valueLabel(value: number, unit: Metric['unit']) {
    return number(value, 3) + (unit.startsWith('%') ? '' : ' ') + unit;
}

function deltaLabel(delta: number, unit: Metric['unit']) {
    const rounded = Math.round(delta * 1000) / 1000;
    if (rounded === 0) return 'No change';
    const suffix = unit === '%' ? ' pp' : unit === '%/s' ? ' pp/s' : ' ' + unit;
    return (rounded > 0 ? '+' : '−') + number(Math.abs(rounded), 3) + suffix;
}

export function Explorer({
    loadout,
    onPoints,
}: {
    loadout: Loadout;
    onPoints: (stat: Stat, value: number) => void;
}) {
    const [stat, setStat] = useState<Stat>('Grenade');
    const [metricLabel, setMetricLabel] = useState('');
    const metrics = useMemo(() => metricsFor(loadout, stat), [loadout, stat]);
    const metric = metrics.find(({ label }) => label === metricLabel) ?? metrics[0]!;
    const points = loadout.points[stat];
    const values = useMemo(
        () => Array.from({ length: 201 }, (_, value) => metric.at(value)),
        [metric],
    );
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const ticks = minimum === maximum ? [minimum] : [maximum, (maximum + minimum) / 2, minimum];
    const y = (value: number) =>
        minimum === maximum
            ? (plot.top + plot.bottom) / 2
            : plot.bottom - ((value - minimum) / (maximum - minimum)) * (plot.bottom - plot.top);
    const line = values
        .map((value, index) => x(index).toFixed(2) + ',' + y(value).toFixed(2))
        .join(' ');
    const targets = [
        { label: '+10 points', value: Math.min(points + 10, 200) },
        { label: 'Reach 100', value: 100 },
        { label: 'Reach 200', value: 200 },
    ];

    return (
        <section className="panel explorer" id="breakpoints" aria-labelledby="breakpoints-title">
            <header className="panel-heading">
                <h2 id="breakpoints-title">Stat breakpoint explorer</h2>
                <p>Compare the next investment with the base and enhanced thresholds.</p>
            </header>
            <div className="explorer-body">
                <div className="explorer-controls">
                    <label className="select-label">
                        Stat
                        <select
                            value={stat}
                            onChange={(event) => {
                                setStat(event.target.value as Stat);
                                setMetricLabel('');
                            }}
                        >
                            {statNames.map((name) => (
                                <option key={name}>{name}</option>
                            ))}
                        </select>
                    </label>
                    <label className="select-label">
                        Chart metric
                        <select
                            value={metric.label}
                            onChange={(event) => setMetricLabel(event.target.value)}
                        >
                            {metrics.map(({ label }) => (
                                <option key={label}>{label}</option>
                            ))}
                        </select>
                    </label>
                    <div className="chart-current">
                        <span>
                            {points} {stat}
                        </span>
                        <strong>{valueLabel(metric.at(points), metric.unit)}</strong>
                    </div>
                </div>
                <div className="chart">
                    <svg
                        viewBox="0 0 640 215"
                        role="img"
                        aria-labelledby="curve-title curve-desc"
                        onClick={(event) => {
                            const matrix = event.currentTarget.getScreenCTM();
                            if (!matrix) return;
                            const point = new DOMPoint(
                                event.clientX,
                                event.clientY,
                            ).matrixTransform(matrix.inverse());
                            if (point.x < plot.left || point.x > plot.right) return;
                            onPoints(
                                stat,
                                Math.round(
                                    ((point.x - plot.left) / (plot.right - plot.left)) * 200,
                                ),
                            );
                        }}
                    >
                        <title id="curve-title">
                            {stat} · {metric.label}
                        </title>
                        <desc id="curve-desc">
                            {'At ' +
                                points +
                                ' points, ' +
                                valueLabel(metric.at(points), metric.unit) +
                                '. The background marks enhanced values above 100.'}
                        </desc>
                        <rect
                            x={x(100)}
                            y={8}
                            width={x(200) - x(100)}
                            height={plot.bottom - 8}
                            className="chart-enhanced"
                        />
                        {ticks.map((tick) => (
                            <g key={tick}>
                                <line
                                    x1={plot.left}
                                    x2={plot.right}
                                    y1={y(tick)}
                                    y2={y(tick)}
                                    className="chart-rule"
                                />
                                <text x={plot.left - 8} y={y(tick) + 4} textAnchor="end">
                                    {valueLabel(tick, metric.unit)}
                                </text>
                            </g>
                        ))}
                        {milestones.map((value) => (
                            <g key={value}>
                                <line
                                    x1={x(value)}
                                    x2={x(value)}
                                    y1={8}
                                    y2={plot.bottom}
                                    className="chart-rule"
                                />
                                <text x={x(value)} y={204} textAnchor="middle">
                                    {value}
                                </text>
                            </g>
                        ))}
                        <polyline className="chart-line" points={line} />
                        {milestones.map((value) => (
                            <circle
                                key={value}
                                cx={x(value)}
                                cy={y(values[value]!)}
                                r="3.5"
                                className="chart-milestone"
                            />
                        ))}
                        <line
                            x1={x(points)}
                            x2={x(points)}
                            y1={8}
                            y2={plot.bottom}
                            className="chart-pin-line"
                        />
                        <circle
                            cx={x(points)}
                            cy={y(values[points]!)}
                            r="6"
                            className="chart-pin"
                        />
                    </svg>
                </div>
                <div
                    className="milestone-buttons"
                    role="group"
                    aria-label="Set the chart stat to a milestone"
                >
                    <span>Set {stat}</span>
                    {milestones.map((value) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={points === value}
                            onClick={() => onPoints(stat, value)}
                        >
                            {value}
                        </button>
                    ))}
                </div>
                <div className="comparison">
                    <table>
                        <caption>
                            Change from {points} {stat} <small>pp = percentage points</small>
                        </caption>
                        <thead>
                            <tr>
                                <th scope="col">Benefit</th>
                                {targets.map(({ label, value }) => (
                                    <th key={label} scope="col">
                                        {label}
                                        <small>{value} points</small>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {metrics.map(({ label, unit, at }) => (
                                <tr key={label}>
                                    <th scope="row">{label}</th>
                                    {targets.map((target) => (
                                        <td
                                            key={target.label}
                                            className={target.value > points ? 'delta' : ''}
                                        >
                                            {target.value <= points
                                                ? 'Reached'
                                                : deltaLabel(at(target.value) - at(points), unit)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </section>
    );
}
