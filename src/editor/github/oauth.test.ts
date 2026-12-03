import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthSession } from './oauth';

const editorUrl = 'https://character-stats.d2clarity.com/editor/';
const workerUrl = 'https://oauth.d2clarity.com/stats';
const proxyUrl = `${workerUrl}/auth`;
const pendingKey = 'character-stats-editor-oauth';
const legacyKey = 'character-stats-editor-login';
const user = {
    id: 117818418,
    login: 'StardustD2',
    avatar_url: 'https://avatars.githubusercontent.com/u/117818418',
};

function installBrowser() {
    const location = { href: editorUrl, origin: new URL(editorUrl).origin, assign: vi.fn() };
    const history = {
        state: { selection: 'text' },
        replaceState: vi.fn((_state: unknown, _unused: string, address: string) => {
            location.href = new URL(address, location.href).href;
        }),
    };
    function storage() {
        const map = new Map<string, string>();
        return {
            setItem: (key: string, value: string) => map.set(key, value),
            getItem: (key: string) => map.get(key) ?? null,
            removeItem: (key: string) => map.delete(key),
            map,
        };
    }
    const fakeWindow = {
        history,
        location,
        sessionStorage: storage(),
        localStorage: storage(),
        navigator: {},
    };
    vi.stubGlobal('window', fakeWindow);
    return fakeWindow;
}

function githubSession(token = 'first-access', id = user.id, expiresIn = 28_800) {
    return Response.json({ access_token: token, expires_in: expiresIn, user: { ...user, id } });
}

beforeEach(() => {
    vi.stubEnv('VITE_GITHUB_OAUTH_CLIENT_ID', 'test-client-id');
    vi.stubEnv('VITE_OAUTH_WORKER_URL', workerUrl);
    vi.stubEnv('VITE_GITHUB_OAUTH_PROXY_URL', '');
    vi.stubEnv('VITE_ALLOWED_GITHUB_USER_IDS', '');
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

describe('editor GitHub OAuth', () => {
    it('reports a missing client ID without contacting the Worker', async () => {
        installBrowser();
        vi.stubEnv('VITE_GITHUB_OAUTH_CLIENT_ID', '');
        const fetch = vi.spyOn(globalThis, 'fetch');
        const session = new OAuthSession();
        expect(session.configurationError).toContain('not configured');
        await expect(session.restore()).resolves.toBeNull();
        await expect(session.signIn(false)).rejects.toThrow('not configured');
        expect(fetch).not.toHaveBeenCalled();
    });

    it('stores fresh PKCE S256 and state per attempt before redirecting', async () => {
        const browser = installBrowser();
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(Response.json({ state: 'first.signed-state' }))
            .mockResolvedValueOnce(Response.json({ state: 'second.signed-state' }));
        const session = new OAuthSession();
        await session.signIn(true);
        const first = new URL(browser.location.assign.mock.calls[0]![0]);
        const saved = JSON.parse(browser.sessionStorage.getItem(pendingKey)!);
        expect(first.origin + first.pathname).toBe('https://github.com/login/oauth/authorize');
        expect(Object.fromEntries(first.searchParams)).toEqual({
            client_id: 'test-client-id',
            redirect_uri: `${proxyUrl}/callback`,
            state: 'first.signed-state',
            code_challenge_method: 'S256',
            code_challenge: createHash('sha256').update(saved.verifier).digest('base64url'),
        });
        const firstNonce = JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).state;
        expect(firstNonce).toMatch(/^[\w-]{43}$/);
        expect(saved.verifier).toMatch(/^[\w-]{43}$/);
        expect(firstNonce).not.toBe(saved.verifier);
        expect(saved.state).toBe('first.signed-state');
        expect(saved.remember).toBe(true);
        await session.signIn(false);
        const second = JSON.parse(browser.sessionStorage.getItem(pendingKey)!);
        expect(second.state).not.toBe(saved.state);
        expect(second.verifier).not.toBe(saved.verifier);
        expect(second.remember).toBe(false);
        expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body)).state).not.toBe(firstNonce);
        expect(fetch.mock.calls.map(([url]) => url)).toEqual([
            `${proxyUrl}/start`,
            `${proxyUrl}/start`,
        ]);
    });

    it('scrubs the callback before making one credentialed exchange and keeps credentials in memory', async () => {
        const browser = installBrowser();
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(Response.json({ state: 'request.signed-state' }));
        await new OAuthSession().signIn(true);
        const saved = JSON.parse(browser.sessionStorage.getItem(pendingKey)!);
        browser.localStorage.setItem(legacyKey, 'credential from an earlier release');
        browser.sessionStorage.setItem(legacyKey, 'credential from an earlier release');
        browser.location.href = `${editorUrl}?keep=1&code=one-time-code&state=${saved.state}#locale`;
        fetch.mockClear().mockImplementation(async () => {
            expect(browser.location.href).toBe(`${editorUrl}?keep=1#locale`);
            expect(browser.sessionStorage.getItem(pendingKey)).toBeNull();
            return githubSession();
        });
        const session = new OAuthSession();
        const bootstrap = session.restore();
        expect(session.restore()).toBe(bootstrap);
        await expect(bootstrap).resolves.toEqual(user);
        await expect(session.getToken()).resolves.toBe('first-access');
        expect(browser.history.replaceState).toHaveBeenCalledWith(
            browser.history.state,
            '',
            '/editor/?keep=1#locale',
        );
        expect(fetch).toHaveBeenCalledExactlyOnceWith(
            `${proxyUrl}/exchange`,
            expect.objectContaining({
                method: 'POST',
                credentials: 'include',
            }),
        );
        expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
            code: 'one-time-code',
            code_verifier: saved.verifier,
            redirect_uri: `${proxyUrl}/callback`,
            state: saved.state,
            remember: true,
        });
        expect(browser.localStorage.map.size).toBe(0);
        expect(browser.sessionStorage.map.size).toBe(0);
    });

    it.each([
        ['code=code-from-github&state=mismatch', /could not be verified/],
        ['error=access_denied&error_description=private&state=matches', /was cancelled/],
    ])('consumes and scrubs the attempt without exchanging %s', async (query, expected) => {
        const browser = installBrowser();
        browser.sessionStorage.setItem(
            pendingKey,
            JSON.stringify({
                state: 'matches',
                verifier: 'v'.repeat(43),
                remember: false,
            }),
        );
        browser.location.href = `${editorUrl}?${query}`;
        const fetch = vi.spyOn(globalThis, 'fetch');
        await expect(new OAuthSession().restore()).rejects.toThrow(expected);
        expect(browser.location.href).toBe(editorUrl);
        expect(browser.sessionStorage.getItem(pendingKey)).toBeNull();
        expect(fetch).not.toHaveBeenCalled();
    });

    it('rejects an unapproved numeric user even when GitHub returns the approved login', async () => {
        installBrowser();
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(githubSession('unapproved-access', 999))
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        const session = new OAuthSession();
        await expect(session.restore()).rejects.toThrow('This GitHub account is not allowed');
        await expect(session.getToken()).rejects.toThrow('Sign in again with GitHub');
        expect(fetch.mock.calls.map(([url]) => url)).toEqual([
            `${proxyUrl}/refresh`,
            `${proxyUrl}/logout`,
        ]);
    });

    it('silently accepts a missing refresh cookie on startup and explains a server denial', async () => {
        installBrowser();
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(null, { status: 401 }))
            .mockResolvedValueOnce(new Response(null, { status: 403 }));
        await expect(new OAuthSession().restore()).resolves.toBeNull();
        await expect(new OAuthSession().restore()).rejects.toThrow(
            'This GitHub account is not allowed',
        );
        expect(fetch.mock.calls.map(([url]) => url)).toEqual([
            `${proxyUrl}/refresh`,
            `${proxyUrl}/refresh`,
        ]);
    });

    it('allows additional IDs when the Pages build config matches the Worker', async () => {
        installBrowser();
        vi.stubEnv('VITE_ALLOWED_GITHUB_USER_IDS', '117818418, 123');
        vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(githubSession('next-access', 123));
        const session = new OAuthSession();
        await expect(session.restore()).resolves.toMatchObject({ id: 123 });
        await expect(session.getToken()).resolves.toBe('next-access');
    });

    it('refreshes near expiry, shares the in-flight response and reuses an updated token for late 401s', async () => {
        installBrowser();
        const now = vi.spyOn(Date, 'now').mockReturnValue(0);
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(githubSession('first-access', user.id, 120))
            .mockResolvedValueOnce(githubSession('next-access'));
        const session = new OAuthSession();
        await session.restore();
        now.mockReturnValue(60_000);
        await expect(
            Promise.all([
                session.getToken(),
                session.getToken(),
                session.refreshToken('first-access'),
            ]),
        ).resolves.toEqual(['next-access', 'next-access', 'next-access']);
        await expect(session.refreshToken('first-access')).resolves.toBe('next-access');
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[1]).toEqual([
            `${proxyUrl}/refresh`,
            expect.objectContaining({ credentials: 'include' }),
        ]);
    });

    it('posts logout with credentials and immediately clears local session state', async () => {
        const browser = installBrowser();
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(githubSession())
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        const session = new OAuthSession();
        await session.restore();
        browser.sessionStorage.setItem(pendingKey, 'pending-attempt');
        await session.signOut();
        expect(browser.sessionStorage.getItem(pendingKey)).toBeNull();
        expect(fetch.mock.calls[1]).toEqual([
            `${proxyUrl}/logout`,
            expect.objectContaining({ method: 'POST', credentials: 'include' }),
        ]);
        await expect(session.restore()).resolves.toBeNull();
        await expect(session.getToken()).rejects.toThrow('Sign in again with GitHub');
    });

    it('waits for an in-flight rotation before clearing the cookie', async () => {
        installBrowser();
        let finishRotation!: (response: Response) => void;
        const rotation = new Promise<Response>((resolve) => {
            finishRotation = resolve;
        });
        const fetch = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(githubSession())
            .mockReturnValueOnce(rotation)
            .mockResolvedValueOnce(new Response(null, { status: 204 }));
        const session = new OAuthSession();
        await session.restore();
        const refresh = session.refreshToken('first-access');
        const signOut = session.signOut();
        await expect(session.getToken()).rejects.toThrow('Sign in again with GitHub');
        expect(fetch.mock.calls.map(([url]) => url)).toEqual([
            `${proxyUrl}/refresh`,
            `${proxyUrl}/refresh`,
        ]);
        finishRotation(githubSession('next-access'));
        await expect(refresh).rejects.toThrow('Sign in again with GitHub');
        await signOut;
        expect(fetch.mock.calls[2]?.[0]).toBe(`${proxyUrl}/logout`);
    });
});
