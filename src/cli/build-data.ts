import { copyFile, mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
    defaultConfig,
    isSchemaVersion,
    isRecord,
    identityValue,
    movementSpec,
    statRegistry,
    type EntitySpec,
} from '../core';
import { reportIssues, validateProject } from './io';
import { serializeUpdate } from './update';

export interface BuildOptions {
    root?: string;
    outDir?: string;
    releaseNotes?: string;
    now?: () => bigint;
}

export function parseArgs(args: string[]): Pick<BuildOptions, 'outDir' | 'releaseNotes'> {
    const result: Pick<BuildOptions, 'outDir' | 'releaseNotes'> = {};
    for (let i = 0; i < args.length; i++) {
        const key = args[i],
            value = args[++i];
        if (
            (key !== '--release-notes' && key !== '--out-dir') ||
            value === undefined ||
            (key === '--out-dir' && (!value || value.startsWith('--')))
        ) {
            throw new Error('Usage: build:data [--release-notes text] [--out-dir directory]');
        }
        if (key === '--release-notes') {
            result.releaseNotes = value;
        } else {
            result.outDir = value;
        }
    }
    return result;
}

async function readOptional(path: string): Promise<string | undefined>;
async function readOptional(path: string, encoding: null): Promise<Buffer | undefined>;
async function readOptional(
    path: string,
    encoding: 'utf8' | null = 'utf8',
): Promise<string | Buffer | undefined> {
    try {
        return encoding ? await readFile(path, encoding) : await readFile(path);
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        return undefined;
    }
}

/** v2+ publishes the minified export and a gzip copy of the same bytes; v1 exports are frozen. */
const exportFile = 'CharacterStatInfo.json';
const compressedFile = exportFile + '.gz';

function versionParts(version: string, legacy = false): [number, number, number] {
    if (!(isSchemaVersion(version) || (legacy && /^1\.(0|[1-9]\d*)$/.test(version)))) {
        throw new Error('Schema version must have format X.Y.Z (legacy v1 X.Y is also readable)');
    }
    const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
    if (![major, minor, patch].every(Number.isSafeInteger)) {
        throw new Error('Schema version components must be safe integers');
    }
    return [major, minor, patch];
}

function summarizeChanges(
    previous: unknown,
    next: unknown,
    path: string,
    collections?: Readonly<Record<string, EntitySpec>>,
    entity?: EntitySpec,
): string[] {
    if (isDeepStrictEqual(previous, next)) return [];
    if (previous === undefined) return [`Added ${path}.`];
    if (next === undefined) return [`Removed ${path}.`];
    if (isRecord(previous) && isRecord(next)) {
        return [...new Set([...Object.keys(previous), ...Object.keys(next)])].flatMap((key) =>
            summarizeChanges(
                previous[key],
                next[key],
                `${path} / ${key}`,
                undefined,
                collections?.[key] ?? entity?.fields.find((field) => field.key === key)?.entity,
            ),
        );
    }
    if (Array.isArray(previous) && Array.isArray(next)) {
        const entities = [...previous, ...next];
        const key = entity?.uniqueKey ?? 'Hash';
        if (entities.length > 0 && entities.every((entry) => isRecord(entry) && key in entry)) {
            const before = new Map(previous.map((entry) => [identityValue(entry[key]), entry])),
                after = new Map(next.map((entry) => [identityValue(entry[key]), entry]));
            if (before.size === previous.length && after.size === next.length) {
                const changes = [...new Set([...before.keys(), ...after.keys()])].flatMap(
                    (hash) => {
                        const old = before.get(hash);
                        const current = after.get(hash);
                        const name = current?.Name ?? old?.Name;
                        const label = name ? `${name} (${hash})` : hash === '{}' ? 'All' : hash;
                        return summarizeChanges(
                            old,
                            current,
                            `${path} / ${label}`,
                            undefined,
                            entity,
                        );
                    },
                );
                const commonBefore = [...before.keys()].filter((hash) => after.has(hash));
                const commonAfter = [...after.keys()].filter((hash) => before.has(hash));
                if (
                    !changes.length ||
                    (entity?.orderSensitive && !isDeepStrictEqual(commonBefore, commonAfter))
                ) {
                    changes.push(`Updated ${path} order.`);
                }
                return changes;
            }
        }
        return [`Updated ${path} values.`];
    }
    return [`Changed ${path} to ${JSON.stringify(next)} (from ${JSON.stringify(previous)}).`];
}

function releaseChangelog(
    existing: string,
    version: string,
    timestamp: bigint,
    previous: Record<string, unknown> | undefined,
    data: Record<string, unknown>,
    notes: string,
    schemaNotice?: string,
): string {
    const instant = new Date(Number(timestamp / 1_000_000n));
    if (timestamp < 0n || !Number.isFinite(instant.getTime())) {
        throw new Error('Publication timestamp must be a non-negative valid date');
    }
    const date = instant.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    });
    const changes = [...new Set([...Object.keys(previous ?? {}), ...Object.keys(data)])].flatMap(
        (key) => {
            const spec =
                key === movementSpec.name
                    ? movementSpec
                    : statRegistry.find((stat) => String(stat.hash) === key);
            return summarizeChanges(
                previous?.[key],
                data[key],
                spec?.name ?? key,
                spec?.collections,
            );
        },
    );
    if (schemaNotice) changes.unshift(schemaNotice);
    if (changes.length === 0) {
        changes.push('Regenerated consumer exports to restore missing or inconsistent output.');
    }
    const body =
        changes.map((change) => '- ' + change).join('\n') +
        (notes.trim() ? '\n\n' + notes.trim() : '');
    // Complete a hand-written upcoming release instead of duplicating its heading.
    const pending = new RegExp(
        `^## v${version.replaceAll('.', '\\.')}\\b([^\\n]*) - TBD\\r?$`,
        'm',
    );
    if (pending.test(existing)) {
        const dated = existing.replace(pending, `## v${version}$1 - ${date}`),
            heading = dated.search(new RegExp(`^## v${version.replaceAll('.', '\\.')}\\b`, 'm')),
            following = dated.indexOf('\n## ', heading + 1),
            end = following < 0 ? dated.length : following;
        return (
            dated.slice(0, end).trimEnd() + '\n\n' + body + '\n\n' + dated.slice(end).trimStart()
        );
    }
    const entry = `## v${version} - ${date}\n\n${body}\n\n`;
    const firstRelease = existing.search(/^## /m);
    return firstRelease < 0
        ? existing.trimEnd() + '\n\n' + entry
        : existing.slice(0, firstRelease) + entry + existing.slice(firstRelease);
}

/** Prepare replacements and backups before touching the published files. */
async function writeRelease(
    out: string,
    expectedUpdate: string | undefined,
    files: readonly (readonly [string, string | Uint8Array])[],
): Promise<void> {
    await mkdir(out, { recursive: true });
    const stage = join(out, '.build-data-lock');
    await mkdir(stage);
    let keepBackups = false;
    try {
        if ((await readOptional(join(out, 'update.json'))) !== expectedUpdate) {
            throw new Error('Release metadata changed during the build. Run build:data again.');
        }
        const prepared: { path: string; replacement: string; backup?: string }[] = [];
        for (const [index, [path, content]] of files.entries()) {
            await mkdir(dirname(path), { recursive: true });
            const replacement = join(stage, 'new-' + index);
            const backup = join(stage, 'previous-' + index);
            await writeFile(replacement, content);
            try {
                await copyFile(path, backup);
                prepared.push({ path, replacement, backup });
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
                prepared.push({ path, replacement });
            }
        }

        const promoted: typeof prepared = [];
        try {
            for (const file of prepared) {
                await rename(file.replacement, file.path);
                promoted.push(file);
            }
        } catch (error) {
            const rollbackErrors: unknown[] = [];
            for (const { path, backup } of promoted.reverse()) {
                try {
                    if (backup) await rename(backup, path);
                    else await unlink(path);
                } catch (rollbackError) {
                    rollbackErrors.push(rollbackError);
                }
            }
            if (rollbackErrors.length) {
                keepBackups = true;
                throw new AggregateError(
                    [error, ...rollbackErrors],
                    'Release rollback failed. Backups are in .build-data-lock.',
                );
            }
            throw error;
        }
    } finally {
        if (!keepBackups) await rm(stage, { recursive: true, force: true });
    }
}

export async function buildData(
    options: BuildOptions = {},
): Promise<{ changed: boolean; version: string }> {
    const root = resolve(options.root ?? process.cwd()),
        out = resolve(options.outDir ?? root);
    let baseline = out;
    const outputUpdateText = await readOptional(join(out, 'update.json'));
    let updateText = outputUpdateText;
    if (updateText === undefined && out !== root) {
        baseline = root;
        updateText = await readOptional(join(root, 'update.json'));
    }
    const update: unknown = updateText === undefined ? {} : JSON.parse(updateText);
    if (!isRecord(update)) throw new Error('update.json must contain an object');
    const [major, minor, configuredPatch] = versionParts(defaultConfig.schemaVersion);
    if (configuredPatch !== 0) throw new Error('Code-defined schemaVersion patch must be 0');
    if (major < 2) throw new Error('build:data publishes schema v2 and later');
    const published = update.schemaVersion;
    if (updateText !== undefined && published === undefined) {
        throw new Error('update.json schemaVersion is required');
    }
    if (published !== undefined && typeof published !== 'string') {
        throw new Error('update.json schemaVersion must be a string');
    }
    const prior = published === undefined ? undefined : versionParts(published, true);
    if (prior && (major < prior[0] || (major === prior[0] && minor < prior[1]))) {
        throw new Error('Refusing to publish an older major.minor than update.json');
    }
    const baselineChanged = !prior || major !== prior[0] || minor !== prior[1];
    let previous: Record<string, unknown> | undefined;
    let previousText: string | undefined;
    let previousCompressed: Buffer | undefined;
    let previousCompressedText: string | undefined;
    if (published !== undefined && prior) {
        // Legacy v1 releases live under their exact X.Y directory; v2+ under the major number.
        const directory = join(baseline, 'versions', prior[0] >= 2 ? String(prior[0]) : published);
        previousText = await readFile(join(directory, exportFile), 'utf8');
        const value: unknown = JSON.parse(previousText);
        if (!isRecord(value)) throw new Error('Previous published export must contain an object');
        previous = value;
        if (prior[0] >= 2) {
            previousCompressed = await readOptional(join(directory, compressedFile), null);
            if (previousCompressed !== undefined) {
                previousCompressedText = gunzipSync(previousCompressed).toString('utf8');
            }
        }
    }
    const { issues, data } = await validateProject(root);
    reportIssues(issues);
    if (issues.some((i) => i.severity === 'error') || !data) {
        throw new Error('Data build blocked by validation errors');
    }
    const minified = JSON.stringify(data);
    const consumerData: unknown = JSON.parse(minified);
    if (!isRecord(consumerData)) throw new Error('Generated export must contain an object');
    const directory = join(out, 'versions', String(major));
    const changelogPath = join(out, 'CHANGELOGS.md');
    const updatePath = join(out, 'update.json');
    const exportPath = join(directory, exportFile);
    const compressedPath = join(directory, compressedFile);
    if (
        published !== undefined &&
        updateText !== undefined &&
        previousText !== undefined &&
        previousCompressed !== undefined &&
        !baselineChanged &&
        previousText === minified &&
        previousCompressedText === minified
    ) {
        if (baseline !== out) {
            const changelog =
                (await readOptional(join(baseline, 'CHANGELOGS.md'))) ?? '# Changelogs\n';
            await writeRelease(out, outputUpdateText, [
                [exportPath, previousText],
                [compressedPath, previousCompressed],
                [changelogPath, changelog],
                [updatePath, updateText],
            ]);
            console.log(`Copied existing release v${published} to the output directory.`);
        } else {
            console.log('No consumer data changes; release metadata and changelog are unchanged.');
        }
        return { changed: false, version: published };
    }
    const patch = prior && !baselineChanged ? prior[2] + 1 : 0;
    if (!Number.isSafeInteger(patch)) throw new Error('Schema version patch exceeds safe integers');
    const version = `${major}.${minor}.${patch}`,
        timestamp = options.now?.() ?? BigInt(Date.now()) * 1_000_000n,
        changelog = (await readOptional(join(baseline, 'CHANGELOGS.md'))) ?? '# Changelogs\n';
    const updatedChangelog = releaseChangelog(
        changelog,
        version,
        timestamp,
        previous,
        consumerData,
        options.releaseNotes ?? '',
        baselineChanged && published !== undefined
            ? `Updated the supported schema/API from v${published} to v${version}.`
            : undefined,
    );
    const metadata = serializeUpdate(version, timestamp, update);
    await writeRelease(out, outputUpdateText, [
        [exportPath, minified],
        [compressedPath, gzipSync(Buffer.from(minified, 'utf8'), { level: 9 })],
        [changelogPath, updatedChangelog],
        [updatePath, metadata],
    ]);
    console.log(`Built versions/${major} (schemaVersion ${version})`);
    return { changed: true, version };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    try {
        await buildData(parseArgs(process.argv.slice(2)));
    } catch (e) {
        console.error((e as Error).message);
        process.exitCode = 1;
    }
}
