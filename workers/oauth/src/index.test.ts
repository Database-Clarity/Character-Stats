import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';

const origin = 'https://character-stats.d2clarity.com';
const localOrigin = 'http://localhost:5174';
const workerOrigin = 'https://oauth.d2clarity.com';
const authUrl = `${workerOrigin}/stats/auth`;
const cookie = '__Secure-character-stats-refresh';
const flags = 'HttpOnly; Secure; SameSite=Lax; Path=/stats';
const env = {
    GITHUB_CLIENT_ID: 'test-client-id',
    GITHUB_CLIENT_SECRET: 'test-client-secret',
    ALLOWED_ORIGINS: origin,
    ALLOWED_GITHUB_USER_IDS: '117818418',
    BASE_PATH: '/stats',
};
const exchangeBody = {
    code: 'code-from-github',
    code_verifier: 'v'.repeat(43),
    redirect_uri: `${authUrl}/callback`,
    remember: true,
};
const githubTokens = {
    access_token: 'ghu_test',
    expires_in: 28_800,
    refresh_token: 'ghr_test',
    refresh_token_expires_in: 15_897_600,
};
const githubUser = {
    id: 117818418,
    login: 'StardustD2',
    avatar_url: 'https://avatars.githubusercontent.com/u/117818418',
};

function post(path: string, headers: HeadersInit = {}) {
    const requestHeaders = new Headers(headers);
    if (!requestHeaders.has('Origin')) requestHeaders.set('Origin', origin);
    return new Request(authUrl + path, { method: 'POST', headers: requestHeaders });
}

function jsonPost(path: string, body: object, requestingOrigin = origin, baseUrl = authUrl) {
    return new Request(baseUrl + path, {
        method: 'POST',
        headers: { Origin: requestingOrigin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
}

async function issueState(config = env, requestingOrigin = origin, baseUrl = authUrl) {
    const response = await worker.fetch(
        jsonPost('/start', { state: 's'.repeat(43) }, requestingOrigin, baseUrl),
        config,
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as { state: string };
    return payload.state;
}

let signedState: string;
beforeEach(async () => {
    signedState = await issueState();
});

function exchange(body: object = exchangeBody, requestingOrigin = origin, baseUrl = authUrl) {
    return jsonPost('/exchange', { state: signedState, ...body }, requestingOrigin, baseUrl);
}

function callback(
    state: string,
    params: Record<string, string> = { code: 'code-from-github' },
    baseUrl = authUrl,
) {
    return new Request(`${baseUrl}/callback?${new URLSearchParams({ ...params, state })}`);
}

function githubReplies(user: typeof githubUser = githubUser) {
    return vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json(githubTokens))
        .mockResolvedValueOnce(Response.json({ ...user, unrelated_profile_field: 'private' }));
}

afterEach(() => vi.restoreAllMocks());

describe('OAuth Worker', () => {
    it('rejects missing and unlisted origins before preflight or any GitHub request', async () => {
        const github = vi.spyOn(globalThis, 'fetch');
        for (const request of [
            new Request(`${authUrl}/refresh`, { method: 'POST' }),
            exchange(exchangeBody, `${origin}.example.org`),
            new Request(`${authUrl}/exchange`, {
                method: 'OPTIONS',
                headers: {
                    Origin: 'https://other.example.org',
                    'Access-Control-Request-Method': 'POST',
                },
            }),
        ]) {
            const response = await worker.fetch(request, env);
            expect(response.status).toBe(403);
            expect(response.headers.get('Vary')).toBe('Origin');
            expect(response.headers.get('Cache-Control')).toBe('no-store');
            expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
            expect(response.headers.get('Access-Control-Allow-Credentials')).toBeNull();
            expect(response.headers.get('Set-Cookie')).toBeNull();
        }
        expect(github).not.toHaveBeenCalled();
    });

    it('allows only credentialed POST preflights from an exact configured origin', async () => {
        const preflight = (method: string, headers = 'content-type') =>
            new Request(`${authUrl}/exchange`, {
                method: 'OPTIONS',
                headers: {
                    Origin: localOrigin,
                    'Access-Control-Request-Method': method,
                    'Access-Control-Request-Headers': headers,
                },
            });
        const local = { ...env, ALLOWED_ORIGINS: `${origin}, ${localOrigin}` };
        const response = await worker.fetch(preflight('POST'), local);
        expect(response.status).toBe(204);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe(localOrigin);
        expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true');
        expect(response.headers.get('Access-Control-Allow-Methods')).toBe('POST');
        expect(response.headers.get('Access-Control-Allow-Headers')).toBe('Content-Type');
        expect(response.headers.get('Cache-Control')).toBe('no-store');
        expect((await worker.fetch(preflight('GET'), local)).status).toBe(403);
        expect(
            (await worker.fetch(preflight('POST', 'content-type, authorization'), local)).status,
        ).toBe(403);
    });

    it('relays a callback only to the allowlisted editor bound into OAuth state', async () => {
        const github = vi.spyOn(globalThis, 'fetch');
        const request = new URL(callback(signedState).url);
        request.searchParams.set('redirect_uri', 'https://outside.example.org/editor/');
        const response = await worker.fetch(new Request(request), env);
        expect(response.status).toBe(303);
        const redirect = new URL(response.headers.get('Location')!);
        expect(redirect.origin + redirect.pathname).toBe(`${origin}/editor/`);
        expect(Object.fromEntries(redirect.searchParams)).toEqual({
            code: exchangeBody.code,
            state: signedState,
        });
        expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
        expect(response.headers.get('Set-Cookie')).toBeNull();
        expect(github).not.toHaveBeenCalled();
    });

    it('relays user denial without copying GitHub error details', async () => {
        const response = await worker.fetch(
            callback(signedState, { error: 'access_denied', error_description: 'private' }),
            env,
        );
        expect(response.status).toBe(303);
        expect(Object.fromEntries(new URL(response.headers.get('Location')!).searchParams)).toEqual(
            {
                error: 'access_denied',
                state: signedState,
            },
        );
    });

    it('rejects callbacks with tampered state or a removed editor origin', async () => {
        for (const [state, config] of [
            [signedState.replace(/^./, signedState.startsWith('a') ? 'b' : 'a'), env],
            [signedState, { ...env, ALLOWED_ORIGINS: localOrigin }],
            ['', env],
        ] as const) {
            const response = await worker.fetch(callback(state), config);
            expect(response.status).toBe(400);
            expect(response.headers.get('Location')).toBeNull();
        }
    });

    it('rejects expired state and exchanges from an allowed origin other than the one that started sign-in', async () => {
        const github = vi.spyOn(globalThis, 'fetch');
        const config = { ...env, ALLOWED_ORIGINS: `${origin}, ${localOrigin}` };
        expect((await worker.fetch(exchange(exchangeBody, localOrigin), config)).status).toBe(400);
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10 * 60 * 1000);
        expect((await worker.fetch(callback(signedState), env)).status).toBe(400);
        expect((await worker.fetch(exchange(), env)).status).toBe(400);
        expect(github).not.toHaveBeenCalled();
    });

    it('mounts a configurable base path and clears only its own cookie path', async () => {
        const config = { ...env, BASE_PATH: '/editor-stats' };
        const alternateUrl = `${workerOrigin}/editor-stats/auth`;
        const state = await issueState(config, origin, alternateUrl);
        expect((await worker.fetch(callback(state, undefined, alternateUrl), config)).status).toBe(
            303,
        );
        expect((await worker.fetch(post('/logout'), config)).status).toBe(404);
        const response = await worker.fetch(jsonPost('/logout', {}, origin, alternateUrl), config);
        expect(response.status).toBe(204);
        expect(response.headers.get('Set-Cookie')).toBe(
            `${cookie}=; HttpOnly; Secure; SameSite=Lax; Path=/editor-stats; Max-Age=0`,
        );
    });

    it.each([
        'https://outside.example.org/editor/',
        `${localOrigin}/editor/`,
        `${origin}/editor/`,
        `${authUrl}/callback?next=https://outside.example.org`,
        `${authUrl}/callback#fragment`,
        `${authUrl}/other/../callback`,
        `${workerOrigin}/sibling/auth/callback`,
    ])('rejects redirect_uri %s before contacting GitHub', async (redirect_uri) => {
        const github = vi.spyOn(globalThis, 'fetch');
        const response = await worker.fetch(exchange({ ...exchangeBody, redirect_uri }), {
            ...env,
            ALLOWED_ORIGINS: `${origin}, ${localOrigin}`,
        });
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: 'invalid_redirect_uri' });
        expect(github).not.toHaveBeenCalled();
    });

    it('validates PKCE and rejects malformed or oversized exchanges', async () => {
        const github = vi.spyOn(globalThis, 'fetch');
        for (const request of [
            exchange({ ...exchangeBody, code_verifier: 'too-short' }),
            exchange({ ...exchangeBody, remember: 'yes' }),
            exchange({ ...exchangeBody, padding: 'x'.repeat(4096) }),
            post('/exchange'),
        ]) {
            expect((await worker.fetch(request, env)).status).toBe(400);
        }
        expect(github).not.toHaveBeenCalled();
    });

    it.each([true, false])(
        'exchanges and verifies an allowed identity with remember=%s',
        async (remember) => {
            const github = githubReplies();
            const response = await worker.fetch(exchange({ ...exchangeBody, remember }), env);
            expect(response.status).toBe(200);
            expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
            expect(response.headers.get('Access-Control-Allow-Credentials')).toBe('true');
            expect(response.headers.get('Vary')).toBe('Origin');
            expect(response.headers.get('Cache-Control')).toBe('no-store');
            expect(response.headers.get('Set-Cookie')).toBe(
                `${cookie}=${remember ? 'persistent' : 'session'}.ghr_test; ${flags}${remember ? '; Max-Age=15897600' : ''}`,
            );
            expect(await response.json()).toEqual({
                access_token: githubTokens.access_token,
                expires_in: githubTokens.expires_in,
                user: githubUser,
            });
            expect(github).toHaveBeenCalledTimes(2);
            expect(github.mock.calls[0]).toEqual([
                'https://github.com/login/oauth/access_token',
                expect.objectContaining({
                    method: 'POST',
                    redirect: 'manual',
                    headers: {
                        Accept: 'application/json',
                        'User-Agent': 'Character-Stats-Editor',
                    },
                }),
            ]);
            expect(Object.fromEntries(github.mock.calls[0]?.[1]?.body as URLSearchParams)).toEqual({
                code: exchangeBody.code,
                code_verifier: exchangeBody.code_verifier,
                redirect_uri: exchangeBody.redirect_uri,
                client_id: env.GITHUB_CLIENT_ID,
                client_secret: env.GITHUB_CLIENT_SECRET,
            });
            expect(github.mock.calls[1]).toEqual([
                'https://api.github.com/user',
                expect.objectContaining({
                    redirect: 'manual',
                    headers: expect.objectContaining({ Authorization: 'Bearer ghu_test' }),
                }),
            ]);
        },
    );

    it('returns 403 without a token or cookie when the ID is denied even if the login matches', async () => {
        githubReplies({ ...githubUser, id: 123 });
        const response = await worker.fetch(exchange(), env);
        expect(response.status).toBe(403);
        expect(response.headers.get('Set-Cookie')).toBeNull();
        expect(await response.json()).toEqual({ error: 'not_allowed' });
    });

    it('accepts a configured additional numeric ID and local callback', async () => {
        githubReplies({ ...githubUser, id: 123 });
        const localAuthUrl = 'http://localhost:8787/stats/auth';
        const config = {
            ...env,
            ALLOWED_GITHUB_USER_IDS: '117818418, 123',
            ALLOWED_ORIGINS: `${origin}, ${localOrigin}`,
        };
        const state = await issueState(config, localOrigin, localAuthUrl);
        const response = await worker.fetch(
            exchange(
                { ...exchangeBody, state, redirect_uri: `${localAuthUrl}/callback` },
                localOrigin,
                localAuthUrl,
            ),
            config,
        );
        expect(response.status).toBe(200);
        expect(response.headers.get('Access-Control-Allow-Origin')).toBe(localOrigin);
    });

    it.each(['persistent', 'session'])(
        'rotates a %s refresh cookie after verifying the user',
        async (mode) => {
            const github = githubReplies();
            const response = await worker.fetch(
                post('/refresh', { Cookie: `another=value; ${cookie}=${mode}.ghr_old` }),
                env,
            );
            expect(response.status).toBe(200);
            const params = github.mock.calls[0]?.[1]?.body as URLSearchParams;
            expect(params.get('grant_type')).toBe('refresh_token');
            expect(params.get('refresh_token')).toBe('ghr_old');
            expect(github.mock.calls[1]?.[0]).toBe('https://api.github.com/user');
            expect(response.headers.get('Set-Cookie')).toBe(
                `${cookie}=${mode}.ghr_test; ${flags}${mode === 'persistent' ? '; Max-Age=15897600' : ''}`,
            );
            expect(await response.json()).toEqual({
                access_token: githubTokens.access_token,
                expires_in: githubTokens.expires_in,
                user: githubUser,
            });
        },
    );

    it('denies a user removed from the allowlist and clears the refresh cookie', async () => {
        githubReplies();
        const response = await worker.fetch(
            post('/refresh', { Cookie: `${cookie}=session.ghr_old` }),
            {
                ...env,
                ALLOWED_GITHUB_USER_IDS: '',
            },
        );
        expect(response.status).toBe(403);
        expect(response.headers.get('Set-Cookie')).toBe(`${cookie}=; ${flags}; Max-Age=0`);
        expect(await response.json()).toEqual({ error: 'not_allowed' });
    });

    it('returns 401 and clears missing, malformed, or expired refresh cookies', async () => {
        const github = vi
            .spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(
                Response.json({ error: 'bad_refresh_token', error_description: 'private' }),
            );
        for (const headers of [
            {},
            { Cookie: `${cookie}=broken` },
            { Cookie: `${cookie}=session.ghr_old` },
        ]) {
            const response = await worker.fetch(post('/refresh', headers), env);
            expect(response.status).toBe(401);
            expect(response.headers.get('Set-Cookie')).toBe(`${cookie}=; ${flags}; Max-Age=0`);
            expect(await response.json()).toEqual({ error: 'invalid_session' });
        }
        expect(github).toHaveBeenCalledTimes(1);
    });

    it('returns an upstream failure without exposing the upstream response or overwriting the cookie', async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
            Response.json({ message: 'private' }, { status: 503 }),
        );
        const response = await worker.fetch(
            post('/refresh', { Cookie: `${cookie}=session.ghr_old` }),
            env,
        );
        expect(response.status).toBe(502);
        expect(response.headers.get('Set-Cookie')).toBeNull();
        expect(await response.json()).toEqual({ error: 'github_unavailable' });
    });

    it('logs out idempotently and clears the host-only cookie', async () => {
        const github = vi.spyOn(globalThis, 'fetch');
        const response = await worker.fetch(post('/logout'), env);
        expect(response.status).toBe(204);
        expect(response.headers.get('Set-Cookie')).toBe(`${cookie}=; ${flags}; Max-Age=0`);
        expect(await response.text()).toBe('');
        expect(github).not.toHaveBeenCalled();
    });
});
