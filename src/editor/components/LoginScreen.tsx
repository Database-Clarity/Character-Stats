import { useEffect, useState, type FormEvent } from 'react';
import {
    GitHubDataSource,
    hasLocalData,
    LocalDevDataSource,
    type DataSource,
    type LoadedData,
} from '../data';
import { GitHubClient } from '../github/client';
import type { GitHubUser, OAuthSession } from '../github/oauth';
import { LOCALE_FILE, MOVEMENT_FILE } from '../state/paths';
import logo from '../assets/clarity-logo.svg';

const repo = { owner: 'Database-Clarity', name: 'Character-Stats', branch: 'master' };

export function LoginScreen({
    session,
    signingOut,
    signOutError,
    onSignOut,
    onLoad,
}: {
    session: OAuthSession;
    signingOut: boolean;
    signOutError: string;
    onSignOut(): void;
    onLoad(source: DataSource, loaded: LoadedData): void;
}) {
    const [user, setUser] = useState<GitHubUser | null>();
    const [remember, setRemember] = useState(false);
    const [pending, setPending] = useState<'sign-in' | 'branch' | 'local' | null>(null);
    const busy = pending !== null;
    const [error, setError] = useState('');
    const [branch, setBranch] = useState(repo.branch);
    const [branches, setBranches] = useState<string[] | null>(null);
    const [branchError, setBranchError] = useState('');
    const [branchAttempt, setBranchAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        void session.restore().then(
            (profile) => {
                if (!cancelled) setUser(profile);
            },
            (reason: Error) => {
                if (cancelled) return;
                setError(reason.message);
                setUser(null);
            },
        );
        return () => {
            cancelled = true;
        };
    }, [session]);

    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        void new GitHubClient(session, repo).listBranches().then(
            (names) => {
                if (cancelled) return;
                setBranches(names);
                setBranch(names.includes(repo.branch) ? repo.branch : (names[0] ?? ''));
            },
            (reason: Error) => {
                if (!cancelled) setBranchError(`Could not load branches. ${reason.message}`);
            },
        );
        return () => {
            cancelled = true;
        };
    }, [branchAttempt, session, user]);

    async function signIn(event: FormEvent) {
        event.preventDefault();
        setPending('sign-in');
        setError('');
        try {
            await session.signIn(remember);
        } catch (reason) {
            setError((reason as Error).message);
        } finally {
            setPending(null);
        }
    }

    async function connect(local = false) {
        if (!local && (!user || !branches?.includes(branch))) return;
        setPending(local ? 'local' : 'branch');
        setError('');
        try {
            const source = local
                ? new LocalDevDataSource()
                : new GitHubDataSource(new GitHubClient(session, { ...repo, branch }));
            const loaded = await source.load();
            for (const [path, text] of Object.entries(loaded.files)) {
                const value: unknown = JSON.parse(text);
                if (!value || typeof value !== 'object' || Array.isArray(value))
                    throw new Error(`${path}: expected a JSON object`);
            }
            if (!loaded.files[MOVEMENT_FILE] || !loaded.files[LOCALE_FILE])
                throw new Error(`Repository is missing ${MOVEMENT_FILE} or ${LOCALE_FILE}.`);
            onLoad(source, loaded);
        } catch (reason) {
            setError((reason as Error).message);
        } finally {
            setPending(null);
        }
    }

    const screenError = signOutError || error || (hasLocalData ? '' : session.configurationError);
    return (
        <main className="login">
            <div className="brand">
                <img src={logo} alt="Clarity" /> Clarity <span>data editor</span>
            </div>
            <h1>Connect to your repository</h1>
            <p className="muted">
                {repo.owner}/{repo.name}
            </p>
            {/* Reserved: the session check, sign-in form and branch form share one fixed-height
                region, so the local-data button below never moves on load (J6). */}
            <div className="login-auth">
                {signingOut || user === undefined ? (
                    <p className="muted" role="status">
                        {signingOut ? 'Signing out…' : 'Checking GitHub session…'}
                    </p>
                ) : user ? (
                    <>
                        <div className="login-account">
                            <img src={user.avatar_url} alt="" width="24" height="24" />
                            <strong>{user.login}</strong>
                            <button className="login-sign-out" disabled={busy} onClick={onSignOut}>
                                Sign out
                            </button>
                        </div>
                        <form
                            onSubmit={(event) => {
                                event.preventDefault();
                                void connect();
                            }}
                        >
                            <fieldset disabled={busy}>
                                <label>
                                    Branch
                                    <select
                                        required
                                        value={branches?.includes(branch) ? branch : ''}
                                        disabled={!branches?.length}
                                        onChange={(event) => setBranch(event.target.value)}
                                    >
                                        {!branches?.length && (
                                            <option value="">
                                                {branchError
                                                    ? 'Branches unavailable'
                                                    : branches
                                                      ? 'No branches found'
                                                      : 'Loading branches…'}
                                            </option>
                                        )}
                                        {branches?.map((name) => (
                                            <option key={name}>{name}</option>
                                        ))}
                                    </select>
                                </label>
                                {branchError && (
                                    <>
                                        <p className="error" role="alert">
                                            {branchError}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setBranchError('');
                                                setBranchAttempt((attempt) => attempt + 1);
                                            }}
                                        >
                                            Retry
                                        </button>
                                    </>
                                )}
                                <button className="primary" disabled={!branches?.includes(branch)}>
                                    {pending === 'branch' ? 'Loading data…' : 'Open branch'}
                                </button>
                            </fieldset>
                        </form>
                    </>
                ) : signOutError ? (
                    <button onClick={onSignOut}>Retry sign-out</button>
                ) : (
                    <form onSubmit={signIn}>
                        <fieldset disabled={busy || !!session.configurationError}>
                            <label className="check">
                                <input
                                    type="checkbox"
                                    checked={remember}
                                    onChange={(event) => setRemember(event.target.checked)}
                                />
                                Remember on this device
                            </label>
                            <button className="primary">
                                {pending === 'sign-in' ? 'Opening GitHub…' : 'Sign in with GitHub'}
                            </button>
                        </fieldset>
                    </form>
                )}
            </div>
            {hasLocalData && (
                <button
                    className="local-button"
                    aria-busy={pending === 'local'}
                    disabled={busy || signingOut}
                    onClick={() => void connect(true)}
                >
                    {pending === 'local'
                        ? 'Loading local data…'
                        : import.meta.env.DEV
                          ? 'Use local dev data'
                          : 'Try this version without signing in'}
                </button>
            )}
            {import.meta.env.DEV && session.configurationError && !screenError && (
                <p className="muted">{session.configurationError}</p>
            )}
            {screenError && (
                <p className="error" role="alert">
                    {screenError}
                </p>
            )}
        </main>
    );
}
