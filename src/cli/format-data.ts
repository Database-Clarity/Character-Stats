import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isRecord, serializeSource, validateSources } from '../core';

/** Tracked data files, relative to the repository root. */
export async function trackedDataFiles(root: string): Promise<string[]> {
    const stats = (await readdir(join(root, 'sources', 'stats')))
        .filter((file) => file.endsWith('.json'))
        .sort()
        .map((file) => `sources/stats/${file}`);
    return [...stats, 'sources/movement.json', 'locale/en.json'];
}

/** The exact text the editor writes on Save (see serializeFile in src/editor/state/store.tsx). */
export function canonicalDataText(path: string, text: string): string {
    return serializeData(path, JSON.parse(text));
}

function serializeData(path: string, value: unknown): string {
    return path === 'locale/en.json'
        ? JSON.stringify(value, null, 4) + '\n'
        : serializeSource(value);
}

/** Rewrites (or, with `check`, lists) tracked data files that differ from the editor's format. */
export async function formatData(
    options: { root?: string; check?: boolean } = {},
): Promise<string[]> {
    const root = resolve(options.root ?? process.cwd());
    const files = await Promise.all(
        (await trackedDataFiles(root)).map(async (path) => {
            const text = await readFile(join(root, path), 'utf8');
            try {
                const value: unknown = JSON.parse(text);
                return { path, text, value };
            } catch (error) {
                throw new Error(path + ': ' + (error as Error).message, { cause: error });
            }
        }),
    );
    const locale = files.find(({ path }) => path === 'locale/en.json')?.value;
    if (!isRecord(locale)) throw new Error('locale/en.json must contain an object');
    const issues = validateSources(
        {
            stats: files
                .filter(({ path }) => path.startsWith('sources/stats/'))
                .map(({ value }) => value),
            movement: files.find(({ path }) => path === 'sources/movement.json')?.value,
        },
        locale,
    ).filter((issue) => issue.severity === 'error');
    if (issues.length) {
        throw new Error(issues.map(({ path, message }) => path + ': ' + message).join('\n'));
    }
    const changed = files
        .map(({ path, text, value }) => ({ path, text, canonical: serializeData(path, value) }))
        .filter(({ text, canonical }) => text !== canonical);
    if (!options.check) {
        for (const { path, canonical } of changed) await writeFile(join(root, path), canonical);
    }
    return changed.map(({ path }) => path);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        const check = process.argv.includes('--check');
        const changed = await formatData({ check });
        if (check && changed.length) {
            console.error(
                `Not in the editor's save format (run npm run format:data): ${changed.join(', ')}`,
            );
            process.exitCode = 1;
        } else {
            console.log(
                changed.length
                    ? `${check ? 'Would format' : 'Formatted'} ${changed.join(', ')}`
                    : 'Data files already use the editor save format',
            );
        }
    } catch (e) {
        console.error((e as Error).message);
        process.exitCode = 1;
    }
}
