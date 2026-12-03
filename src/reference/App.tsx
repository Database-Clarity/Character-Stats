import { useRef, useState } from 'react';
import logo from '../editor/assets/clarity-logo.svg';
import { CombatSummary, MovementCard, StatStrip } from './BuildPatterns';
import { Explorer } from './Explorer';
import { PartnerSpec } from './PartnerSpec';
import { Sandbox, activityName, guardianIcons } from './Sandbox';
import { presets, type Loadout } from './loadout';
import type { Stat } from './data';

export default function App() {
    const [loadout, setLoadout] = useState<Loadout>(presets[0]!.loadout);
    const specDrawer = useRef<HTMLDetailsElement>(null);
    const onPoints = (stat: Stat, value: number) =>
        setLoadout((current) => ({ ...current, points: { ...current.points, [stat]: value } }));
    return (
        <>
            <a className="skip" href="#sandbox">
                Skip to loadout controls
            </a>
            <header className="site-header">
                <div className="site-header-inner">
                    <a className="brand" href="#top">
                        <img src={logo} alt="" />
                        <span>
                            Clarity <small>Character Stats</small>
                        </span>
                    </a>
                    <nav aria-label="Reference sections">
                        <a href="#stat-strip">Tooltips</a>
                        <a href="#combat">Combat</a>
                        <a href="#movement">Movement</a>
                        <a href="#breakpoints">Breakpoints</a>
                    </nav>
                    <a
                        className="wiring-link"
                        href="#partner-spec"
                        onClick={() => {
                            const drawer = specDrawer.current;
                            if (!drawer) return;
                            drawer.open = true;
                            requestAnimationFrame(() =>
                                drawer.querySelector('summary')?.focus({ preventScroll: true }),
                            );
                        }}
                    >
                        Integration <span aria-hidden="true">↘</span>
                    </a>
                </div>
            </header>
            <main className="page" id="top">
                <section className="hero" aria-labelledby="page-title">
                    <div className="hero-copy">
                        <h1 id="page-title">Partner Reference</h1>
                        <p>
                            Explore how loadout tools can show what a Guardian’s stats, abilities,
                            and equipment do.
                        </p>
                        <div className="presets" role="group" aria-label="Example loadouts">
                            {presets.map(({ name, loadout: example }) => (
                                <button
                                    key={name}
                                    type="button"
                                    aria-pressed={loadout === example}
                                    onClick={() => setLoadout(example)}
                                >
                                    {name}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="hero-readout" data-element={loadout.element}>
                        <div className="hero-emblem" aria-hidden="true">
                            <img src={guardianIcons[loadout.guardian]} alt="" />
                        </div>
                        <div className="hero-build">
                            <strong>
                                {loadout.element} {loadout.guardian}
                            </strong>
                            <span>{activityName[loadout.activity]} loadout</span>
                        </div>
                    </div>
                </section>
                <div className="workspace">
                    <Sandbox loadout={loadout} setLoadout={setLoadout} onPoints={onPoints} />
                    <div className="gallery">
                        <StatStrip loadout={loadout} />
                        <div className="comparison-patterns">
                            <CombatSummary loadout={loadout} />
                            <MovementCard loadout={loadout} />
                        </div>
                        <Explorer loadout={loadout} onPoints={onPoints} />
                        <PartnerSpec ref={specDrawer} />
                    </div>
                </div>
            </main>
        </>
    );
}
