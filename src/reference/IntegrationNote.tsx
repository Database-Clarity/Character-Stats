import { stats } from './data';

const site = 'https://character-stats.d2clarity.com/';
const repo = 'https://github.com/Database-Clarity/Character-Stats/blob/master/';
const endpoints = [
    ['update.json', 'lastUpdate and schemaVersion. Poll this, then refetch when it changes.'],
    ['versions/2/CharacterStatInfo.json', 'The data, minified. Add .gz for a gzip copy.'],
    ['locale/en.json', 'Text for every locale ID. Other languages sit beside it.'],
    ['character-stats.d.ts', 'CharacterStatInfo and UpdateInfo types, generated from the schema.'],
] as const;

const recipe = `import type { CharacterStatInfo } from './character-stats';

declare const data: CharacterStatInfo; // the fetched versions/2 file
declare const equipped: Set<number>; // class, subclass, abilities, aspects, Exotic perks
declare const pvp: boolean, points: number;
declare const grenadeHash: number, subclassHash: number, superHash: number;

const grenade = data['${stats.Grenade.source.Hash}']; // keys are Manifest stat hashes
const pick = (v?: { pve?: number; pvp?: number }) => (pvp ? (v?.pvp ?? v?.pve) : v?.pve);
const base = Math.max(0, Math.min(100, Math.trunc(points))); // 0–100 curves
const enhanced = Math.max(100, Math.min(200, Math.trunc(points))) - 100; // 101–200 curves

const ability = grenade.Abilities.find((entry) => entry.Hash === grenadeHash)!;
const active = grenade.Overrides
    .filter((o) => equipped.has(o.Hash) || o.AlsoMatches?.some((hash) => equipped.has(hash)));
const isActive = (hash: number) => active.some((o) => o.Hash === hash);
const rules = active
    .flatMap((o) => o.Rules)
    .filter(({ Match }) =>
        (Match.Ability === undefined || Match.Ability === ability.Hash) &&
        (Match.Subclass === undefined || Match.Subclass === subclassHash) &&
        (Match.Super === undefined || Match.Super === superHash) &&
        (Match.Equipped === undefined || isActive(Match.Equipped)) &&
        (Match.NotEquipped === undefined || !isActive(Match.NotEquipped)));

let seconds = pick(ability.BaseCooldown)!;
let chunk = pick(ability.ChunkEnergyScalar)!;
let rate = 1 / grenade.CooldownScalars[base]!;
const charges = [...(ability.ChargeBasedScaling ?? [1])]; // one rate per stored charge
for (const rule of rules) seconds = pick(rule.CooldownOverride) ?? seconds; // last one wins
for (const rule of rules) {
    seconds *= pick(rule.Scalar) ?? 1; // every scalar multiplies
    rate += pick(rule.FlatRegenBonus) ?? 0; // bonuses add to the recharge rate
    rate += (pick(rule.ScaledRegenBonus) ?? 0) * grenade.EnergyGainScalar[base]!;
    chunk = pick(rule.ChunkEnergyOverride) ?? chunk;
    for (let i = 0; i < (rule.ExtraCharges ?? 0); i++) charges.push(charges.at(-1)!);
}
if (pvp) seconds *= grenade.PVPCooldownScalar; // standard Crucible modes

const cooldown = Number((seconds / rate).toFixed(3));
const chunkEnergy = chunk * grenade.EnergyGainScalar[base]!;
const perStoredCharge = charges.map((scale) => cooldown / scale);
const damage = (pvp ? grenade.PVPGrenadeDamageIncrease : grenade.PVEGrenadeDamageIncrease)[enhanced]!;`;

/** How a partner app gets the data behind these tooltips. Collapsed until asked for. */
export function IntegrationNote() {
    return (
        <details className="integration">
            <summary>Integration · v2 endpoints and TypeScript</summary>
            <div className="integration-body">
                <div>
                    <dl>
                        {endpoints.map(([path, description]) => (
                            <div key={path}>
                                <dt>
                                    <code>{site + path}</code>
                                </dt>
                                <dd>{description}</dd>
                            </div>
                        ))}
                    </dl>
                    <p>
                        The directory is the major number of <code>schemaVersion</code>.{' '}
                        <code>versions/2/</code> appears once v2 is published.
                    </p>
                    <p>
                        Supers use the same rules with <code>ActiveRegenOverride</code>, and their
                        passive cooldown ignores the Super stat but not{' '}
                        <code>PVPCooldownScalar</code>. Energy from damage dealt is{' '}
                        <code>ActiveRegenScalar</code> times the square of{' '}
                        <code>EnergyGainScalar</code> (<code>PVPEnergyGainScalar</code> in PvP).
                        Orbs and perks use it once, times any <code>EnergyGainMultiplier</code>.
                        Movement lives under <code>data.Movement</code>: sum the class base and
                        active <code>Mobility</code> effects, clamp to <code>MaxMobility</code>,
                        then read <code>WalkSpeed</code> and the jump curves at that index.
                    </p>
                    <p>
                        A <code>WhileHeld</code> source counts only for the readied weapon. Exotic
                        armor lists what it needs: match <code>HeldWeaponCategories</code> against
                        the weapon’s <code>itemCategoryHashes</code> and <code>HeldAmmoType</code>{' '}
                        against its ammo type. A source with <code>BoostRequiresAll</code> uses{' '}
                        <code>BoostedValues</code> once every listed item is equipped, so a pair of
                        weapons needs no setting of its own.
                    </p>
                    <p>
                        <code>Weapons</code> has what the readied weapon itself does. Use one entry:{' '}
                        an <code>item</code> match first, else its item category. Its{' '}
                        <code>Values</code> run from 0 to 100 Handling or Mobility, and without the
                        weapon’s Handling they are a range. Show <code>AimingWalkSpeedPenalty</code>{' '}
                        as it is: perks scale the penalty, not the speed.
                    </p>
                    <p>
                        Credit Clarity next to the data, the way these tooltips do: the icon, the
                        name and a link to <a href="https://d2clarity.com">d2clarity.com</a>. Link
                        the <a href="https://d2clarity.com/discord">Discord server</a> in your
                        credits for feedback. The{' '}
                        <a href="https://www.d2clarity.com/partnerships">usage guidelines</a> have
                        the details.
                    </p>
                    <p>
                        <a href={repo + 'README.md'}>README</a>
                        {' · '}
                        <a href={repo + 'schema.json'}>schema.json</a>
                        {' · '}
                        <a href={repo + 'docs/DEVELOPMENT.md#movement-data-and-calculations'}>
                            movement formulas
                        </a>
                        {' · '}
                        <a href={repo + 'src/reference/tooltip.ts'}>this page’s tooltip model</a>
                    </p>
                </div>
                <pre tabIndex={0} aria-label="Grenade tooltip values in TypeScript">
                    <code>{recipe}</code>
                </pre>
            </div>
        </details>
    );
}
