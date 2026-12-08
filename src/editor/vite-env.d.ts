/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_BUNGIE_API_KEY?: string;
    readonly VITE_GITHUB_OAUTH_CLIENT_ID?: string;
    readonly VITE_OAUTH_WORKER_URL?: string;
    readonly VITE_GITHUB_OAUTH_PROXY_URL?: string;
    readonly VITE_ALLOWED_GITHUB_USER_IDS?: string;
}
