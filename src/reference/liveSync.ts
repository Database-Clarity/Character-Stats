import type { LocaleData } from '../core/locale';
import { defaultLayout, locale as bundledLocale } from './data';
import {
    GitHubClient,
    GitHubError,
    StaleHeadError,
    type Repository,
} from '../editor/github/client';
import { OAuthSession, type GitHubUser } from '../editor/github/oauth';
import {
    emptyLayout,
    LAYOUT_FILE,
    LOCALE_FILE,
    parseLayoutJson,
    type ReferenceLayout,
} from './draft';

export const DEFAULT_REPO: Repository = {
    owner: 'Database-Clarity',
    name: 'Character-Stats',
    branch: 'master',
};

export interface LiveSnapshot {
    locale: LocaleData;
    layout: ReferenceLayout;
    head: string;
    branch: string;
    targetLabel: string;
    branches?: string[];
}

export interface SaveOptions {
    files: Record<string, string>;
    message: string;
    head: string;
    branch: string;
    newBranch?: string;
    createPr?: boolean;
}

export interface SaveResult {
    sha: string;
    branch: string;
    commitUrl?: string;
    prUrl?: string;
}

export interface ReferenceBackend {
    mode: 'github' | 'dev-disk' | 'preview';
    user?: GitHubUser;
    load(branch?: string): Promise<LiveSnapshot>;
    save(options: SaveOptions): Promise<SaveResult>;
}

export { StaleHeadError };

export function createGitHubBackend(
    session: OAuthSession,
    user: GitHubUser,
    repo: Repository = DEFAULT_REPO,
): ReferenceBackend {
    const baseClient = new GitHubClient(session, repo);
    return {
        mode: 'github',
        user,
        async load(branch = repo.branch): Promise<LiveSnapshot> {
            const client = baseClient.forBranch(branch);
            const [head, localeRaw, layoutRaw, branches] = await Promise.all([
                client.branchHead(branch),
                client.getFile(LOCALE_FILE),
                client.getFile(LAYOUT_FILE).catch((error: unknown) => {
                    if (error instanceof GitHubError && error.status === 404) return null;
                    throw error;
                }),
                client.listBranches().catch(() => [branch]),
            ]);
            const locale = JSON.parse(localeRaw) as LocaleData;
            const layout = layoutRaw ? parseLayoutJson(layoutRaw) : emptyLayout();
            return {
                locale,
                layout,
                head,
                branch,
                targetLabel: `${repo.owner}/${repo.name}`,
                branches: branches.includes(branch) ? branches : [branch, ...branches],
            };
        },
        async save({
            files,
            message,
            head,
            branch,
            newBranch,
            createPr,
        }: SaveOptions): Promise<SaveResult> {
            const client = baseClient.forBranch(branch);
            const result = await client.commitFiles(files, message, head, newBranch);
            const commitUrl = `https://github.com/${repo.owner}/${repo.name}/commit/${result.sha}`;
            let prUrl: string | undefined;
            if (newBranch && createPr) {
                prUrl = await client.createPR(
                    result.branch,
                    message,
                    'Updated default reference tooltip layout and/or live locale strings via the reference page.',
                );
            }
            return {
                sha: result.sha,
                branch: result.branch,
                commitUrl,
                ...(prUrl ? { prUrl } : {}),
            };
        },
    };
}

export function createDevDiskBackend(): ReferenceBackend {
    const endpoint = '/reference/__dev/sync';
    return {
        mode: 'dev-disk',
        async load(): Promise<LiveSnapshot> {
            const response = await fetch(endpoint, { cache: 'no-store' });
            if (!response.ok) {
                throw new Error(`Could not load local repo files (${response.status})`);
            }
            const data = (await response.json()) as {
                locale: LocaleData;
                layout: unknown;
                head: string;
                branch: string;
            };
            return {
                locale: data.locale,
                layout: parseLayoutJson(JSON.stringify(data.layout)),
                head: data.head,
                branch: data.branch,
                targetLabel: 'Local repo files',
            };
        },
        async save({ files }: SaveOptions): Promise<SaveResult> {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ files }),
            });
            const payload = (await response.json().catch(() => null)) as {
                sha?: string;
                branch?: string;
                error?: string;
            } | null;
            if (!response.ok || !payload?.sha) {
                throw new Error(
                    payload?.error ?? `Could not save local repo files (${response.status})`,
                );
            }
            return { sha: payload.sha, branch: payload.branch ?? 'local-dev' };
        },
    };
}

/**
 * A pull request's preview site: everyone can try Edit mode on the branch's own text. Saving
 * keeps the changes until the page is reloaded and never reaches the repository.
 */
export function createPreviewBackend(): ReferenceBackend {
    let saved: Pick<LiveSnapshot, 'locale' | 'layout'> = {
        locale: bundledLocale,
        layout: parseLayoutJson(JSON.stringify(defaultLayout)),
    };
    const branch = 'changes stay in this tab';
    return {
        mode: 'preview',
        load: () => Promise.resolve({ ...saved, head: 'preview', branch, targetLabel: 'Preview' }),
        save({ files }) {
            const locale = files[LOCALE_FILE];
            const layout = files[LAYOUT_FILE];
            saved = {
                locale: locale ? (JSON.parse(locale) as LocaleData) : saved.locale,
                layout: layout ? parseLayoutJson(layout) : saved.layout,
            };
            return Promise.resolve({ sha: 'preview', branch });
        },
    };
}

/**
 * Checks whether the current viewer is authorized to edit the committed default layouts & live
 * strings: whitelisted GitHub OAuth session first, falling back to local dev disk sync only
 * when running the local Vite dev server. Anonymous production visitors always get `null`.
 */
export async function detectOwnerBackend(
    session: OAuthSession,
    isDev = import.meta.env.DEV,
    isPreview = import.meta.env.MODE === 'preview',
): Promise<ReferenceBackend | null> {
    if (isPreview) return createPreviewBackend();
    if (!session.configurationError) {
        try {
            const user = await session.restore();
            if (user) return createGitHubBackend(session, user);
        } catch {
            // Fall through to read-only (or dev-disk in local dev).
        }
    }
    if (isDev) return createDevDiskBackend();
    return null;
}
