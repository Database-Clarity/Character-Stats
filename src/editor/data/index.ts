import { GitHubClient } from '../github/client';
import { LOCALE_FILE } from '../state/paths';
export interface LoadedData {
    files: Record<string, string>;
    head: string;
}
interface BaseDataSource {
    readonly label: string;
    load(): Promise<LoadedData>;
}
export type DataSource = BaseDataSource &
    ({ readonly readOnly: true } | { readonly readOnly: false; readonly client: GitHubClient });

export class GitHubDataSource implements BaseDataSource {
    readonly readOnly = false;
    constructor(readonly client: GitHubClient) {}
    get label() {
        const r = this.client.repo;
        return `${r.owner}/${r.name} @ ${r.branch}`;
    }
    async load(): Promise<LoadedData> {
        const head = await this.client.branchHead();
        const paths = [...(await this.client.listFiles('sources')), LOCALE_FILE];
        const files = Object.fromEntries(
            await Promise.all(paths.map(async (path) => [path, await this.client.getFile(path)])),
        );
        if (head !== (await this.client.branchHead()))
            throw new Error('Branch changed while loading. Please try again.');
        return { files, head };
    }
}
/** The data this copy of the editor was built from: in development and on preview sites. */
export const hasLocalData = import.meta.env.DEV || import.meta.env.MODE === 'preview';

export class LocalDevDataSource implements BaseDataSource {
    readonly label = 'Local (read-only dev)';
    readonly readOnly = true;
    async load(): Promise<LoadedData> {
        if (!hasLocalData) throw new Error('Local data is available only in development.');
        const modules = {
            ...import.meta.glob<string>('../../../sources/**/*.json', {
                query: '?raw',
                import: 'default',
            }),
            ...import.meta.glob<string>('../../../locale/en.json', {
                query: '?raw',
                import: 'default',
            }),
        };
        const files = Object.fromEntries(
            await Promise.all(
                Object.entries(modules).map(async ([path, load]) => [
                    path.replace('../../../', ''),
                    await load(),
                ]),
            ),
        );
        return { files, head: 'local' };
    }
}
