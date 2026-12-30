import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import type { Class, Grenade, Melee } from '../character-stats';
import { validateProject } from '../src/cli/io';
import { loadoutCooldown, statRegistry, subclassHashes } from '../src/core';

type Cooldown = (
    stat: Class | Grenade | Melee,
    abilityHash: number,
    equipped: ReadonlySet<number>,
    statValue: number,
    options?: { pvp?: boolean; subclassHash?: number; superHash?: number },
) => number;

/** The function partners copy from the README. */
async function readmeCooldown(): Promise<Cooldown> {
    const readme = await readFile('README.md', 'utf8');
    const block = [...readme.matchAll(/```ts\r?\n([\s\S]*?)```/g)]
        .map((match) => match[1]!)
        .find((code) => code.includes('function cooldown('));
    if (!block) throw new Error('README has no cooldown example');
    const { outputText } = ts.transpileModule(block, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    const body = outputText.replace(/^export \{\};?$/m, '');
    return new Function(`${body}; return cooldown;`)() as Cooldown;
}

describe('README cooldown example', () => {
    it.each(['Grenade', 'Melee', 'Class'])('matches core for every %s override', async (name) => {
        const cooldown = await readmeCooldown();
        const project = await validateProject();
        const source = project.sources?.stats.find((entry) => entry.Name === name);
        const spec = statRegistry.find((entry) => entry.name === name);
        if (!project.data || !source || !spec) throw new Error('Project did not validate');
        const exported = project.data[String(spec.hash)] as unknown as Class | Grenade | Melee;
        const hashes = (source.Overrides ?? []).map(({ Hash }) => Hash);
        const loadouts = [
            [],
            ...hashes.map((hash) => [hash]),
            ...hashes.flatMap((hash, i) => hashes.slice(i + 1).map((other) => [hash, other])),
            hashes,
        ];
        const subclassHash = subclassHashes.Titan.Prismatic;
        let compared = 0;
        for (const ability of source.Abilities ?? [])
            for (const equipped of loadouts)
                for (const statValue of [0, 37, 200])
                    for (const pvp of [false, true]) {
                        const expected = loadoutCooldown(source, ability, statValue, {
                            activeOverrides: equipped,
                            activity: pvp ? 'PVP' : 'PVE',
                            subclassHash,
                        }).cooldown;
                        const actual = cooldown(
                            exported,
                            ability.Hash,
                            new Set(equipped),
                            statValue,
                            { pvp, subclassHash },
                        );
                        compared += 1;
                        // Rounding exactly halfway can differ by one thousandth.
                        if (Math.abs(actual - expected) > 0.0011)
                            expect(actual, `${ability.Name} ${equipped} ${statValue}`).toBe(
                                expected,
                            );
                    }
        expect(compared).toBeGreaterThan(1000);
    });
});
