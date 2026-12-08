import { useState } from 'react';
import { resolveLocale } from '../core/locale';
import { abilityStats, locale, movement, statNames, type Stat } from './data';
import type { Loadout } from './loadout';
import { abilityResult, fieldValue, movementResult, tooltipEntries } from './patternData';

export const number = (value: number, precision = 2) =>
    new Intl.NumberFormat('en', { maximumFractionDigits: precision }).format(value);

function signed(value: number) {
    return (value > 0 ? '+' : '') + number(value);
}

export function StatStrip({ loadout }: { loadout: Loadout }) {
    const [selected, setSelected] = useState<Stat>('Grenade');
    const [preview, setPreview] = useState<Stat>();
    const [tier, setTier] = useState<'auto' | 'base' | 'enhanced'>('auto');
    const [raw, setRaw] = useState(false);
    const stat = preview ?? selected;
    const points = loadout.points[stat];
    const enhanced = tier === 'enhanced' || (tier === 'auto' && points > 100);
    return (
        <section className="panel stat-pattern" id="stat-strip" aria-labelledby="strip-title">
            <header className="panel-heading">
                <h2 id="strip-title">Stat strip & tooltips</h2>
                <p>Inspect a stat to see the benefits at its current value.</p>
            </header>
            <div
                className="strip-content"
                onPointerLeave={() => setPreview(undefined)}
                onKeyDown={(event) => {
                    if (event.key === 'Escape') setPreview(undefined);
                }}
            >
                <div className="badge-strip" role="group" aria-label="Inspect a character stat">
                    {statNames.map((name) => {
                        const value = loadout.points[name];
                        return (
                            <button
                                type="button"
                                className={'stat-badge' + (value > 100 ? ' enhanced' : '')}
                                key={name}
                                aria-pressed={selected === name}
                                aria-controls="stat-tooltip"
                                aria-label={name + ', ' + value + (value > 100 ? ', enhanced' : '')}
                                data-previewed={stat === name}
                                onPointerEnter={(event) => {
                                    if (event.pointerType === 'mouse') setPreview(name);
                                }}
                                onClick={() => {
                                    setSelected(name);
                                    setPreview(undefined);
                                    setTier('auto');
                                }}
                            >
                                <span>{name}</span>
                                <strong>{value}</strong>
                                <span className="badge-meter" aria-hidden="true">
                                    <i style={{ width: value / 2 + '%' }} />
                                </span>
                            </button>
                        );
                    })}
                </div>
                <section
                    id="stat-tooltip"
                    className="tooltip-sheet"
                    aria-label={stat + ' tooltip inspector'}
                >
                    <div className="tooltip-header">
                        <h3>
                            {stat}{' '}
                            <span className={enhanced ? 'enhanced' : ''}>
                                {enhanced ? 'Enhanced' : 'Base'}
                            </span>
                        </h3>
                        <div className="tooltip-actions">
                            <select
                                aria-label="Tooltip tier"
                                value={tier}
                                onChange={(event) => setTier(event.target.value as typeof tier)}
                            >
                                <option value="auto">Current tier</option>
                                <option value="base">Base template</option>
                                <option value="enhanced">Enhanced template</option>
                            </select>
                            <button type="button" aria-pressed={raw} onClick={() => setRaw(!raw)}>
                                Raw template
                            </button>
                        </div>
                    </div>
                    <div className={raw ? 'tooltip-copy raw' : 'tooltip-copy'}>
                        {tooltipEntries(loadout, stat, enhanced).map(
                            ({ id, template, rendered }) => (
                                <div key={id}>
                                    {raw && <code>{id}</code>}
                                    <p>{raw ? template : rendered}</p>
                                </div>
                            ),
                        )}
                    </div>
                </section>
            </div>
        </section>
    );
}

export function CombatSummary({ loadout }: { loadout: Loadout }) {
    const health = (field: string) => fieldValue('Health', field, loadout.points.Health);
    const weapons = (field: string) => fieldValue('Weapons', field, loadout.points.Weapons);
    const pvp = loadout.activity === 'PVP';
    const hp = health(pvp ? 'PVPHealthHP' : 'PVEHealthHP');
    const shield = health('BaseShieldHP') + (pvp ? 0 : health('PVEBonusShieldHP'));
    return (
        <section className="panel" id="combat" aria-labelledby="combat-title">
            <header className="panel-heading">
                <h2 id="combat-title">Cooldowns & combat</h2>
                <p>Ability timers, survivability, and weapon benefits.</p>
            </header>
            <div className="combat-body">
                <div className="cooldown-grid">
                    {abilityStats.map((stat) => {
                        const result = abilityResult(loadout, stat);
                        return (
                            <article className="ability-card" key={stat}>
                                <div className="ability-header">
                                    <div>
                                        <span className="field-label">
                                            {stat === 'Class' ? 'Class Ability' : stat}
                                        </span>
                                        <h3>{result.ability.Name}</h3>
                                    </div>
                                    <strong>
                                        {number(result.cooldown, 3)}
                                        <small> s</small>
                                    </strong>
                                </div>
                                <div className="breakdown">
                                    <span>Base {number(result.base, 3)} s</span>
                                    <span aria-hidden="true">→</span>
                                    <span>With passives {number(result.effectiveBase, 3)} s</span>
                                </div>
                                {result.applied.length > 0 && (
                                    <ul className="override-badges" aria-label="Matched passives">
                                        {result.applied.map(({ Hash, Name }) => (
                                            <li key={Hash}>{Name}</li>
                                        ))}
                                    </ul>
                                )}
                                {result.kind === 'super' ? (
                                    <dl className="inline-metrics">
                                        <div>
                                            <dt>Active regen</dt>
                                            <dd>{number(result.regen, 4)}×</dd>
                                        </div>
                                        {result.duration !== undefined && (
                                            <div>
                                                <dt>Duration</dt>
                                                <dd>
                                                    {number(result.ability.BaseDuration!)} →{' '}
                                                    {number(result.duration)} s
                                                </dd>
                                            </div>
                                        )}
                                    </dl>
                                ) : (
                                    <>
                                        <dl className="inline-metrics">
                                            <div>
                                                <dt>Chunk energy</dt>
                                                <dd>{number(result.chunk, 4)}×</dd>
                                            </div>
                                        </dl>
                                        {result.charges && (
                                            <details className="charge-details">
                                                <summary>Recharge by stored charge</summary>
                                                <dl className="charge-schedule">
                                                    {result.charges.map(
                                                        ({ stored, rate, seconds }) => (
                                                            <div key={stored}>
                                                                <dt>{stored} stored</dt>
                                                                <dd>
                                                                    {number(seconds)} s{' '}
                                                                    <small>
                                                                        ({number(rate, 4)}×)
                                                                    </small>
                                                                </dd>
                                                            </div>
                                                        ),
                                                    )}
                                                </dl>
                                            </details>
                                        )}
                                    </>
                                )}
                            </article>
                        );
                    })}
                </div>
                <div className="combat-facts">
                    <div>
                        <h3>Health</h3>
                        <dl>
                            <div>
                                <dt>Health</dt>
                                <dd>{number(hp)} HP</dd>
                            </div>
                            <div>
                                <dt>Shields</dt>
                                <dd>{number(shield)} HP</dd>
                            </div>
                            <div>
                                <dt>PvE health damage resistance</dt>
                                <dd>
                                    {pvp ? 'PvE only' : number(health('PVEDamageResistance')) + '%'}
                                </dd>
                            </div>
                            <div>
                                <dt>ADS flinch resistance</dt>
                                <dd>{number(health('FlinchResistance'))}%</dd>
                            </div>
                            <div>
                                <dt>Orb of Power heal</dt>
                                <dd>{number(health('OrbOfPowerHealthRestore'))} HP</dd>
                            </div>
                        </dl>
                    </div>
                    <div>
                        <h3>Weapons</h3>
                        <dl>
                            <div>
                                <dt>Reload animation</dt>
                                <dd>{number(weapons('ReloadSpeed'))}% shorter</dd>
                            </div>
                            <div>
                                <dt>Handling animation</dt>
                                <dd>{number(weapons('Handling'))}% shorter</dd>
                            </div>
                            {pvp ? (
                                <div>
                                    <dt>Damage vs. players</dt>
                                    <dd>{signed(weapons('PVPDamageIncrease'))}%</dd>
                                </div>
                            ) : (
                                <>
                                    <div>
                                        <dt>Damage vs. minors and elites</dt>
                                        <dd>{signed(weapons('NonBossDamageIncrease'))}%</dd>
                                    </div>
                                    <div>
                                        <dt>Primary / Special vs. bosses</dt>
                                        <dd>{signed(weapons('SpecialDamageIncrease'))}%</dd>
                                    </div>
                                    <div>
                                        <dt>Power vs. bosses</dt>
                                        <dd>{signed(weapons('PowerDamageIncrease'))}%</dd>
                                    </div>
                                </>
                            )}
                            <div>
                                <dt>Large Ammo Brick chance</dt>
                                <dd>{number(weapons('LargeAmmoBrickChance'))}%</dd>
                            </div>
                        </dl>
                    </div>
                </div>
            </div>
        </section>
    );
}

const capLabels = {
    ForwardSpeedCap: 'Forward cap',
    StrafeSpeedCap: 'Strafe cap',
    CrouchSpeedCap: 'Crouch cap',
};

export function MovementCard({ loadout }: { loadout: Loadout }) {
    const { base, jump, deltas, max, speeds, uncapped, jumpScale } = movementResult(loadout);
    const jumpPercent = (height: number) => (height / jumpScale) * 100 + '%';
    return (
        <section className="panel" id="movement" aria-labelledby="movement-title">
            <header className="panel-heading">
                <h2 id="movement-title">Movement & ground jump</h2>
                <p>Readied weapon and passive equipment effects.</p>
            </header>
            <div className="movement-body">
                <div className="mobility-heading">
                    <h3>Hidden Mobility</h3>
                    <div>
                        <strong>{jump.mobility}</strong>
                        <span> / {max}</span>
                    </div>
                </div>
                <meter min="0" max={max} value={jump.mobility} aria-label="Hidden Mobility" />
                <dl className="mobility-breakdown">
                    <div>
                        <dt>{loadout.guardian} base</dt>
                        <dd>{base}</dd>
                    </div>
                    {deltas.map(({ name, delta }) => (
                        <div key={name}>
                            <dt>{name}</dt>
                            <dd>{signed(delta)}</dd>
                        </div>
                    ))}
                    {jump.mobility !== uncapped && (
                        <div>
                            <dt>Mobility cap</dt>
                            <dd>
                                {uncapped} → {jump.mobility}
                            </dd>
                        </div>
                    )}
                </dl>
                <div className="speeds">
                    {speeds.map(({ label, speed, cappedBy, sprint }) => (
                        <div className={sprint ? 'speed speed-sprint' : 'speed'} key={label}>
                            <span>{label}</span>
                            <strong>
                                {number(speed)} <small>m/s</small>
                            </strong>
                            {cappedBy && (
                                <small
                                    className="cap"
                                    title={cappedBy + ' · ' + movement.Rules[cappedBy] + ' m/s'}
                                >
                                    {capLabels[cappedBy]}
                                </small>
                            )}
                        </div>
                    ))}
                </div>
                <div className="jump">
                    <h3>Initial jump apex</h3>
                    <div className="jump-row">
                        <span>Tap</span>
                        <strong>{number(jump.tap)} m</strong>
                        <span className="jump-track" aria-hidden="true">
                            <i style={{ width: jumpPercent(jump.tap) }} />
                        </span>
                    </div>
                    <div className="jump-row">
                        <span>Hold</span>
                        <strong>
                            {number(jump.holdMin)}–{number(jump.holdMax)} m
                        </strong>
                        <span className="jump-track" aria-hidden="true">
                            <i className="jump-min" style={{ width: jumpPercent(jump.holdMin) }} />
                            <i
                                className="jump-range"
                                style={{
                                    width: jumpPercent(jump.holdMax - jump.holdMin),
                                    left: jumpPercent(jump.holdMin),
                                }}
                            />
                        </span>
                    </div>
                    <div className="jump-legend">
                        <span>30 FPS lower bound</span>
                        <span>High FPS upper bound</span>
                    </div>
                    <details className="jump-note">
                        <summary>About the frame-rate range</summary>
                        <p>{resolveLocale(locale, 'Movement.HoldJumpHeight')}</p>
                    </details>
                </div>
            </div>
        </section>
    );
}
