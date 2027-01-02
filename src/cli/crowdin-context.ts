import { readFile } from 'node:fs/promises';
import type { LocaleData, SourceSet } from '../core';
import { loadSources } from './io';
import { planContexts, translatorNotes, type CrowdinString } from './translator-notes';

/**
 * Gives translators the context of every English string on Crowdin. The `crowdin-upload.yml`
 * workflow runs it after each upload; `--dry-run` only prints the notes.
 */
const API = 'https://api.crowdin.com/api/v2/projects/';
const PAGE = 500;

async function main() {
    const english = JSON.parse(await readFile('locale/en.json', 'utf8')) as LocaleData;
    const notes = translatorNotes(english, (await loadSources()) as SourceSet);
    if (process.argv.includes('--dry-run')) {
        for (const [id, note] of Object.entries(notes)) console.log(`## ${id}\n${note}\n`);
        return;
    }
    const { CROWDIN_PROJECT_ID: project, CROWDIN_PERSONAL_TOKEN: token } = process.env;
    if (!project || !token)
        throw new Error('Set CROWDIN_PROJECT_ID and CROWDIN_PERSONAL_TOKEN, or pass --dry-run.');
    const request = async (path: string, init: RequestInit = {}) => {
        const response = await fetch(API + project + '/strings' + path, {
            ...init,
            headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        });
        if (!response.ok)
            throw new Error(`Crowdin answered ${response.status}: ${await response.text()}`);
        return response.json() as Promise<unknown>;
    };
    const strings: CrowdinString[] = [];
    for (let offset = 0; ; offset += PAGE) {
        const page = (await request(`?limit=${PAGE}&offset=${offset}`)) as {
            data: { data: CrowdinString }[];
        };
        strings.push(...page.data.map(({ data }) => data));
        if (page.data.length < PAGE) break;
    }
    const { updates, missing } = planContexts(strings, notes, english);
    for (const { id, context } of updates)
        await request('/' + id, {
            method: 'PATCH',
            body: JSON.stringify([{ op: 'replace', path: '/context', value: context }]),
        });
    console.log(
        `Translator notes: ${updates.length} updated, ${Object.keys(notes).length - updates.length - missing.length} already up to date.`,
    );
    if (missing.length) {
        console.error('Not found on Crowdin: ' + missing.join(', '));
        process.exitCode = 1;
    }
}

main().catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
});
