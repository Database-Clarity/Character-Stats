// Wrangler infers literal types for vars. Deployments can override their string values.
type OAuthBindings = { [K in keyof Cloudflare.Env]: string };

const cookieName = '__Secure-character-stats-refresh';
const githubTokenUrl = 'https://github.com/login/oauth/access_token';
const githubUserUrl = 'https://api.github.com/user';
const paths = ['/start', '/exchange', '/refresh', '/logout'];
const tokenPattern = /^[A-Za-z0-9_-]+$/;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/;
const noncePattern = /^[A-Za-z0-9_-]{43}$/;
const basePathPattern = /^(\/[A-Za-z0-9_-]+)+$/;
const stateLifetimeMs = 10 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function csv(value: string) {
    return value.split(',').map((entry) => entry.trim());
}

async function readJson(request: Request) {
    if (
        request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
        'application/json'
    )
        return null;
    const reader = request.body?.getReader();
    if (!reader) return null;
    const buffer = new Uint8Array(4096);
    let length = 0;
    try {
        for (;;) {
            const chunk = await reader.read();
            if (chunk.done) break;
            if (length + chunk.value.byteLength > buffer.byteLength) {
                await reader.cancel();
                return null;
            }
            buffer.set(chunk.value, length);
            length += chunk.value.byteLength;
        }
        const body: unknown = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
        return isRecord(body) ? body : null;
    } catch {
        return null;
    } finally {
        reader.releaseLock();
    }
}

function base64Url(value: string) {
    return btoa(value).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decodeBase64Url(value: string) {
    return atob(value.replaceAll('-', '+').replaceAll('_', '/'));
}

async function stateKey(secret: string) {
    return crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(`character-stats-oauth:v1:${secret}`),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign', 'verify'],
    );
}

async function signState(origin: string, nonce: string, secret: string) {
    const payload = base64Url(`${origin}\n${Date.now() + stateLifetimeMs}\n${nonce}`);
    const signature = await crypto.subtle.sign(
        'HMAC',
        await stateKey(secret),
        new TextEncoder().encode(payload),
    );
    return `${payload}.${base64Url(String.fromCharCode(...new Uint8Array(signature)))}`;
}

async function verifyState(state: unknown, secret: string) {
    if (typeof state !== 'string' || state.length > 1024) return null;
    const [payload, signature, extra] = state.split('.');
    if (
        !payload ||
        !signature ||
        extra !== undefined ||
        !tokenPattern.test(payload) ||
        !noncePattern.test(signature)
    )
        return null;
    try {
        const valid = await crypto.subtle.verify(
            'HMAC',
            await stateKey(secret),
            Uint8Array.from(decodeBase64Url(signature), (char) => char.charCodeAt(0)),
            new TextEncoder().encode(payload),
        );
        if (!valid) return null;
        const [origin, expiry] = decodeBase64Url(payload).split('\n');
        return origin && Number(expiry) > Date.now() ? origin : null;
    } catch {
        return null;
    }
}

function isCode(code: unknown): code is string {
    return typeof code === 'string' && code.length <= 512 && tokenPattern.test(code);
}

function readRefreshCookie(request: Request) {
    const cookie = request.headers
        .get('Cookie')
        ?.split(';')
        .map((entry) => entry.trim())
        .find((entry) => entry.startsWith(`${cookieName}=`));
    const [mode, token, extra] = cookie?.slice(cookieName.length + 1).split('.') ?? [];
    if (extra !== undefined || !token || !tokenPattern.test(token)) return null;
    if (mode !== 'persistent' && mode !== 'session') return null;
    return { token, remember: mode === 'persistent' };
}

export default {
    async fetch(request: Request, env: OAuthBindings): Promise<Response> {
        const headers = new Headers({
            Vary: 'Origin',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
        });
        const basePath = env.BASE_PATH ?? '/stats';
        const cookieFlags = `HttpOnly; Secure; SameSite=Lax; Path=${basePath}`;
        const fail = (status: number, error: string, clear = false) => {
            if (clear) headers.set('Set-Cookie', `${cookieName}=; ${cookieFlags}; Max-Age=0`);
            return Response.json({ error }, { status, headers });
        };
        if (!basePathPattern.test(basePath)) return fail(503, 'not_configured');
        const url = new URL(request.url);
        if (
            url.protocol !== 'https:' &&
            !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        )
            return fail(400, 'https_required');
        const prefix = `${basePath}/auth`;
        const path = url.pathname.startsWith(`${prefix}/`) ? url.pathname.slice(prefix.length) : '';
        const callbackUrl = `${url.origin}${prefix}/callback`;
        const origin = request.headers.get('Origin');
        const allowedOrigins = csv(env.ALLOWED_ORIGINS ?? 'https://character-stats.d2clarity.com');
        const isAllowedOrigin = (value: string | null): value is string => {
            if (!value || !allowedOrigins.includes(value)) return false;
            try {
                const candidate = new URL(value);
                return (
                    ['http:', 'https:'].includes(candidate.protocol) && candidate.origin === value
                );
            } catch {
                return false;
            }
        };
        const { GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = env;

        if (path === '/callback' && request.method === 'GET') {
            if (!GITHUB_CLIENT_SECRET) return fail(503, 'not_configured');
            const state = url.searchParams.get('state');
            const editorOrigin = await verifyState(state, GITHUB_CLIENT_SECRET);
            if (!state || !isAllowedOrigin(editorOrigin)) return fail(400, 'invalid_state');
            const redirect = new URL('/editor/', editorOrigin);
            const code = url.searchParams.get('code');
            const error = url.searchParams.get('error');
            if (error === 'access_denied') redirect.searchParams.set('error', error);
            else if (!error && isCode(code)) redirect.searchParams.set('code', code);
            else redirect.searchParams.set('error', 'authorization_failed');
            redirect.searchParams.set('state', state);
            headers.set('Location', redirect.href);
            return new Response(null, { status: 303, headers });
        }

        if (!isAllowedOrigin(origin)) return fail(403, 'origin_not_allowed');
        headers.set('Access-Control-Allow-Origin', origin);
        headers.set('Access-Control-Allow-Credentials', 'true');

        if (!paths.includes(path)) return fail(404, 'not_found');
        if (request.method === 'OPTIONS') {
            headers.append('Vary', 'Access-Control-Request-Method, Access-Control-Request-Headers');
            const method = request.headers.get('Access-Control-Request-Method');
            const requestedHeaders = request.headers.get('Access-Control-Request-Headers');
            if (
                method !== 'POST' ||
                (requestedHeaders &&
                    csv(requestedHeaders.toLowerCase()).some((h) => h !== 'content-type'))
            )
                return fail(403, 'preflight_not_allowed');
            headers.set('Access-Control-Allow-Methods', 'POST');
            headers.set('Access-Control-Allow-Headers', 'Content-Type');
            return new Response(null, { status: 204, headers });
        }
        if (request.method !== 'POST') {
            headers.set('Allow', 'POST, OPTIONS');
            return fail(405, 'method_not_allowed');
        }
        if (path === '/logout') {
            headers.set('Set-Cookie', `${cookieName}=; ${cookieFlags}; Max-Age=0`);
            return new Response(null, { status: 204, headers });
        }
        if (path === '/start') {
            if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return fail(503, 'not_configured');
            const nonce = (await readJson(request))?.state;
            if (typeof nonce !== 'string' || !noncePattern.test(nonce))
                return fail(400, 'invalid_request');
            const state = await signState(origin, nonce, GITHUB_CLIENT_SECRET);
            return Response.json({ state }, { headers });
        }
        const refreshing = path === '/refresh';
        const invalidSession = () => fail(401, 'invalid_session', true);
        let remember: boolean;
        let params: Record<string, string>;
        if (refreshing) {
            const cookie = readRefreshCookie(request);
            if (!cookie) return invalidSession();
            remember = cookie.remember;
            params = { grant_type: 'refresh_token', refresh_token: cookie.token };
        } else {
            const body = await readJson(request);
            if (!body) return fail(400, 'invalid_request');
            const { code, code_verifier, redirect_uri } = body;
            if (
                !isCode(code) ||
                typeof code_verifier !== 'string' ||
                !verifierPattern.test(code_verifier) ||
                typeof body.remember !== 'boolean'
            )
                return fail(400, 'invalid_request');
            if (redirect_uri !== callbackUrl) return fail(400, 'invalid_redirect_uri');
            if (!GITHUB_CLIENT_SECRET) return fail(503, 'not_configured');
            if ((await verifyState(body.state, GITHUB_CLIENT_SECRET)) !== origin)
                return fail(400, 'invalid_state');
            remember = body.remember;
            params = { code, code_verifier, redirect_uri };
        }
        if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) return fail(503, 'not_configured');

        const githubFailure = () => fail(502, 'github_unavailable');
        try {
            // Cloudflare Workers rejects redirect: 'error'; 'manual' prevents redirects while !response.ok rejects 3xx.
            const response = await fetch(githubTokenUrl, {
                method: 'POST',
                redirect: 'manual',
                headers: {
                    Accept: 'application/json',
                    'User-Agent': 'Character-Stats-Editor',
                },
                body: new URLSearchParams({
                    client_id: GITHUB_CLIENT_ID,
                    client_secret: GITHUB_CLIENT_SECRET,
                    ...params,
                }),
            });
            const tokens: unknown = await response.json().catch(() => null);
            const error = isRecord(tokens) ? tokens.error : undefined;
            if (error === 'incorrect_client_credentials') return fail(503, 'not_configured');
            if (refreshing && (error === 'bad_refresh_token' || response.status === 401))
                return invalidSession();
            if (
                !refreshing &&
                (error === 'bad_verification_code' || error === 'redirect_uri_mismatch')
            )
                return fail(401, 'invalid_code');
            if (!response.ok || !isRecord(tokens)) return githubFailure();
            const { access_token, expires_in, refresh_token, refresh_token_expires_in } = tokens;
            if (
                typeof access_token !== 'string' ||
                !tokenPattern.test(access_token) ||
                !positiveInteger(expires_in) ||
                typeof refresh_token !== 'string' ||
                !tokenPattern.test(refresh_token) ||
                !positiveInteger(refresh_token_expires_in)
            )
                return githubFailure();

            const profile = await fetch(githubUserUrl, {
                redirect: 'manual',
                headers: {
                    Authorization: `Bearer ${access_token}`,
                    Accept: 'application/vnd.github+json',
                    'User-Agent': 'Character-Stats-Editor',
                    'X-GitHub-Api-Version': '2022-11-28',
                },
            });
            if (refreshing && profile.status === 401) return invalidSession();
            if (!profile.ok) return githubFailure();
            const user: unknown = await profile.json();
            if (!isRecord(user) || !positiveInteger(user.id)) return githubFailure();
            const { id, login, avatar_url } = user;
            if (!csv(env.ALLOWED_GITHUB_USER_IDS ?? '117818418').includes(String(id)))
                return fail(403, 'not_allowed', refreshing);
            if (typeof login !== 'string' || typeof avatar_url !== 'string') return githubFailure();

            const mode = remember ? 'persistent' : 'session';
            const maxAge = remember ? `; Max-Age=${refresh_token_expires_in}` : '';
            headers.set(
                'Set-Cookie',
                `${cookieName}=${mode}.${refresh_token}; ${cookieFlags}${maxAge}`,
            );
            return Response.json(
                { access_token, expires_in, user: { id, login, avatar_url } },
                { headers },
            );
        } catch {
            return githubFailure();
        }
    },
};
