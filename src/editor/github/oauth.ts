import type { TokenProvider } from './client';

const pendingKey = 'character-stats-editor-oauth';
const legacyLoginKey = 'character-stats-editor-login';
const expiryBufferMs = 60_000;
const ALLOWED_GITHUB_USER_IDS = [117818418];
const configurationMessage = 'GitHub sign-in is not configured for this editor.';
const unauthorizedMessage = 'This GitHub account is not allowed to use the editor.';
const expiredMessage = 'Your GitHub session expired. Sign in again with GitHub.';

export interface GitHubUser {
    id: number;
    login: string;
    avatar_url: string;
}

interface PendingAuthorization {
    state: string;
    verifier: string;
    remember: boolean;
}

interface Credentials {
    accessToken: string;
    expiresAt: number;
    user: GitHubUser;
}

interface OAuthConfig {
    clientId: string;
    workerUrl: string;
    allowedUserIds: readonly number[];
}

class OAuthError extends Error {
    constructor(
        message: string,
        readonly status = 0,
    ) {
        super(message);
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function configFromEnv(): OAuthConfig | null {
    const clientId = import.meta.env.VITE_GITHUB_OAUTH_CLIENT_ID?.trim();
    const workerUrl =
        import.meta.env.VITE_OAUTH_WORKER_URL?.trim() ||
        import.meta.env.VITE_GITHUB_OAUTH_PROXY_URL?.trim() ||
        (import.meta.env.DEV ? 'http://localhost:8787/stats' : 'https://oauth.d2clarity.com/stats');
    const allowedIds = import.meta.env.VITE_ALLOWED_GITHUB_USER_IDS?.trim();
    try {
        const proxy = new URL(workerUrl);
        const basePath = proxy.pathname.replace(/\/$/, '') || '/stats';
        const localHttp =
            proxy.protocol === 'http:' &&
            ['localhost', '127.0.0.1', '[::1]'].includes(proxy.hostname);
        if (
            !clientId ||
            (!localHttp && proxy.protocol !== 'https:') ||
            proxy.href !== `${proxy.origin}${proxy.pathname}` ||
            !/^(\/[A-Za-z0-9_-]+)+$/.test(basePath)
        )
            return null;
        const allowedUserIds = allowedIds
            ? allowedIds
                  .split(',')
                  .map((id) => id.trim())
                  .filter((id) => /^[1-9][0-9]*$/.test(id))
                  .map(Number)
                  .filter(Number.isSafeInteger)
            : ALLOWED_GITHUB_USER_IDS;
        return { clientId, workerUrl: proxy.origin + basePath, allowedUserIds };
    } catch {
        return null;
    }
}

function base64Url(bytes: Uint8Array) {
    return btoa(String.fromCharCode(...bytes))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '');
}

function readCallback() {
    const url = new URL(window.location.href);
    const { searchParams } = url;
    if (!['code', 'state', 'error'].some((key) => searchParams.has(key))) return null;
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    for (const key of ['code', 'state', 'error', 'error_description', 'error_uri'])
        searchParams.delete(key);
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);

    let attempt: unknown;
    try {
        const saved = window.sessionStorage.getItem(pendingKey);
        window.sessionStorage.removeItem(pendingKey);
        attempt = saved ? JSON.parse(saved) : null;
    } catch {
        throw new OAuthError('The GitHub sign-in attempt could not be read. Start again.');
    }
    if (
        !state ||
        !isRecord(attempt) ||
        state !== attempt.state ||
        url.pathname !== '/editor/' ||
        typeof attempt.verifier !== 'string' ||
        typeof attempt.remember !== 'boolean'
    )
        throw new OAuthError('The GitHub sign-in attempt could not be verified. Start again.');
    if (error === 'access_denied') throw new OAuthError('GitHub sign-in was cancelled.');
    if (error || !code) throw new OAuthError('GitHub could not authorize sign-in. Start again.');
    return {
        code,
        state,
        code_verifier: attempt.verifier,
        remember: attempt.remember,
    };
}

// GitHub refresh tokens are single-use. The browser lock also protects the shared cookie
// when multiple tabs on the editor origin refresh or sign out at the same time.
async function withCookieLock<T>(operation: () => Promise<T>): Promise<T> {
    const locks = window.navigator.locks;
    return locks ? await locks.request(pendingKey, operation) : operation();
}

export class OAuthSession implements TokenProvider {
    private credentials: Credentials | null = null;
    private startup: Promise<GitHubUser | null> | null = null;
    private refreshing: Promise<Credentials> | null = null;
    private closed = false;

    constructor(private readonly config = configFromEnv()) {}

    get configurationError() {
        return this.config ? '' : configurationMessage;
    }

    async signIn(remember: boolean) {
        if (!this.config) throw new OAuthError(configurationMessage);
        const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const nonce = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const challenge = base64Url(
            new Uint8Array(
                await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
            ),
        );
        const response = await this.proxyRequest('/start', { state: nonce });
        const payload: unknown = await response.json().catch(() => null);
        if (!isRecord(payload) || typeof payload.state !== 'string' || !payload.state)
            throw new OAuthError('GitHub sign-in returned an invalid response. Try again.');
        const attempt: PendingAuthorization = { state: payload.state, verifier, remember };
        try {
            window.sessionStorage.setItem(pendingKey, JSON.stringify(attempt));
        } catch {
            throw new OAuthError('Enable browser session storage to sign in with GitHub.');
        }
        const url = new URL('https://github.com/login/oauth/authorize');
        url.search = new URLSearchParams({
            client_id: this.config.clientId,
            redirect_uri: `${this.config.workerUrl}/auth/callback`,
            state: attempt.state,
            code_challenge: challenge,
            code_challenge_method: 'S256',
        }).toString();
        window.location.assign(url.href);
    }

    restore(): Promise<GitHubUser | null> {
        if (this.closed) return Promise.resolve(null);
        return (this.startup ??= this.restoreCredentials());
    }

    async signOut() {
        this.closed = true;
        this.credentials = null;
        try {
            window.sessionStorage.removeItem(pendingKey);
        } catch {
            // Still clear the Worker cookie if browser storage is disabled.
        }
        if (!this.config) return;
        try {
            await Promise.allSettled([this.startup, this.refreshing]);
            await withCookieLock(() => this.proxyRequest('/logout'));
        } catch {
            throw new OAuthError(
                'Could not clear the GitHub session. Check your connection and retry sign-out.',
            );
        }
    }

    async getToken(): Promise<string> {
        if (!this.credentials) throw new OAuthError(expiredMessage, 401);
        if (this.credentials.expiresAt > Date.now() + expiryBufferMs)
            return this.credentials.accessToken;
        return (await this.refresh()).accessToken;
    }

    async refreshToken(rejectedToken: string): Promise<string> {
        if (!this.credentials) throw new OAuthError(expiredMessage, 401);
        // Another API request may already have replaced the token that received a 401.
        if (this.credentials.accessToken !== rejectedToken) return this.getToken();
        return (await this.refresh()).accessToken;
    }

    private async restoreCredentials() {
        // Remove credentials left behind by earlier editor releases.
        for (const store of ['localStorage', 'sessionStorage'] as const) {
            try {
                window[store].removeItem(legacyLoginKey);
            } catch {
                // Browser storage may be disabled.
            }
        }
        const callback = readCallback();
        if (!this.config) {
            if (callback) throw new OAuthError(configurationMessage);
            return null;
        }
        const redirect_uri = `${this.config.workerUrl}/auth/callback`;
        try {
            const credentials = callback
                ? await withCookieLock(() =>
                      this.loadCredentials('/exchange', { ...callback, redirect_uri }),
                  )
                : await this.refresh();
            return credentials.user;
        } catch (error) {
            if (!callback && error instanceof OAuthError && error.status === 401) return null;
            throw error;
        }
    }

    private refresh() {
        return (this.refreshing ??= withCookieLock(() => this.loadCredentials('/refresh')).finally(
            () => {
                this.refreshing = null;
            },
        ));
    }

    private async loadCredentials(path: '/exchange' | '/refresh', body?: unknown) {
        if (this.closed) throw new OAuthError(expiredMessage, 401);
        try {
            const response = await this.proxyRequest(path, body);
            const payload: unknown = await response.json().catch(() => null);
            const user = isRecord(payload) ? payload.user : null;
            if (
                !isRecord(user) ||
                typeof user.id !== 'number' ||
                typeof user.login !== 'string' ||
                typeof user.avatar_url !== 'string'
            )
                throw new OAuthError('GitHub sign-in returned an invalid response. Try again.');
            if (!this.config?.allowedUserIds.includes(user.id)) {
                await this.proxyRequest('/logout').catch(() => undefined);
                throw new OAuthError(unauthorizedMessage, 403);
            }
            if (
                !isRecord(payload) ||
                typeof payload.access_token !== 'string' ||
                !payload.access_token ||
                typeof payload.expires_in !== 'number' ||
                !Number.isSafeInteger(payload.expires_in) ||
                payload.expires_in <= 0
            )
                throw new OAuthError('GitHub sign-in returned an invalid response. Try again.');
            if (this.closed) throw new OAuthError(expiredMessage, 401);
            return (this.credentials = {
                accessToken: payload.access_token,
                expiresAt: Date.now() + payload.expires_in * 1000,
                user: { id: user.id, login: user.login, avatar_url: user.avatar_url },
            });
        } catch (error) {
            if (error instanceof OAuthError && (error.status === 401 || error.status === 403))
                this.credentials = null;
            throw error;
        }
    }

    private async proxyRequest(path: string, body?: unknown) {
        if (!this.config) throw new OAuthError(configurationMessage);
        let response: Response;
        try {
            response = await fetch(`${this.config.workerUrl}/auth${path}`, {
                method: 'POST',
                credentials: 'include',
                cache: 'no-store',
                redirect: 'error',
                ...(body === undefined
                    ? {}
                    : {
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(body),
                      }),
            });
        } catch {
            throw new OAuthError(
                'Could not reach GitHub sign-in. Check your connection and try again.',
            );
        }
        if (response.status === 403) throw new OAuthError(unauthorizedMessage, 403);
        if (response.status === 401)
            throw new OAuthError(
                path === '/exchange'
                    ? 'This GitHub sign-in link has expired or was already used. Start again.'
                    : expiredMessage,
                401,
            );
        if (response.status === 503) throw new OAuthError(configurationMessage, 503);
        if (!response.ok) throw new OAuthError('GitHub sign-in could not finish. Try again.');
        return response;
    }
}
