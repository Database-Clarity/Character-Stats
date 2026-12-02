# Editor OAuth Worker

The editor uses the GitHub App web flow with PKCE S256. The Worker serves
`/stats/auth/start`, `/stats/auth/callback`, `/stats/auth/exchange`,
`/stats/auth/refresh`, and `/stats/auth/logout`. Start signs a short-lived state
value that binds the attempt to the requesting editor origin. The callback
verifies that state and relays the result to that origin's exact `/editor/` path.
The Worker checks the numeric GitHub user ID on code exchange and refresh. The
editor keeps the access token in memory and sends it to the GitHub REST API.
[GitHub App web flow](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app)

## 1. Register and install the GitHub App

1. As an owner of **Database-Clarity**, open the organization's **Settings → Developer
   settings → GitHub Apps → New GitHub App**. Give the app a name. Set **Homepage
   URL** to `https://character-stats.d2clarity.com/editor/` and **Callback URL**
   to `https://oauth.d2clarity.com/stats/auth/callback`. Use the callback URL
   exactly as written and leave wildcard matching disabled.
2. Keep **Expire user authorization tokens** enabled. Leave **Request user
   authorization (OAuth) during installation** and **Enable Device Flow** unchecked.
   Under **Webhook**, clear **Active**.
3. Under **Repository permissions**, set **Contents**, **Pull requests**, and
   **Actions** to **Read and write**. GitHub grants **Metadata** read access by
   default. Leave the other permissions at their defaults.
4. Choose **Only on this account** and create the app. In the app settings, copy
   the **Client ID** and generate a **Client secret**. Use the Client ID from the
   app settings for both the Worker and Pages.
5. In **Install App**, select **Database-Clarity**, choose **Only select repositories**,
   select **Character-Stats**, and install. The signing-in GitHub user also needs
   repository access for the operations they perform.
   [GitHub App registration](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)

## 2. Deploy the Worker

1. Use the Cloudflare account with the active `d2clarity.com` zone. The deploying
   account needs permission to create the Worker and manage routes on that zone.
   In **DNS → Records**, make sure `oauth.d2clarity.com` has a **Proxied**
   record (orange cloud). Reuse the record if the hostname is already shared.
   For a new hostname used only for Worker routes, add an **A** record named
   `oauth` with address `192.0.2.1` and proxy status **Proxied**. Check that the
   hostname is covered by the zone's edge certificate. Wrangler attaches only
   the `oauth.d2clarity.com/stats/*` route to this Worker.
   [Cloudflare routes](https://developers.cloudflare.com/workers/configuration/routing/routes/)
   [Originless proxied DNS record](https://developers.cloudflare.com/fundamentals/manage-domains/redirect-domain/)
2. Use Node 24 and run these commands from the repository root.

   ```sh
   cd workers/oauth
   npx wrangler@4.170.0 login
   npx wrangler@4.170.0 whoami
   ```

3. For the first deployment, create `workers/oauth/.env.deploy.local` with these
   two entries. Replace the placeholders with the GitHub App values. The file is
   gitignored.

   ```dotenv
   GITHUB_CLIENT_ID=your-github-app-client-id
   GITHUB_CLIENT_SECRET=your-github-app-client-secret
   ```

4. From `workers/oauth/`, deploy with both secrets and remove the temporary file
   after the deployment succeeds. Cloudflare stores the credentials as encrypted
   Worker secrets. For later credential updates, use the interactive secret
   commands and paste each value at its prompt. Each `secret put` deploys a new
   version of the existing Worker.

   ```sh
   npx wrangler@4.170.0 deploy --secrets-file .env.deploy.local

   # Credential updates after first deployment
   npx wrangler@4.170.0 secret put GITHUB_CLIENT_ID
   npx wrangler@4.170.0 secret put GITHUB_CLIENT_SECRET
   ```

   [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

## 3. Configure and publish the editor

1. In **Database-Clarity/Character-Stats → Settings → Secrets and variables →
   Actions → Variables**, set the repository variable `GITHUB_OAUTH_CLIENT_ID` to
   the app's Client ID. Optionally set `OAUTH_WORKER_URL` to
   `https://oauth.d2clarity.com/stats`, the production default. These are public
   Vite build settings. Store the client secret only on the Worker.
2. Set **Settings → Pages → Source** to **GitHub Actions**. Once the OAuth change
   is on `master`, run **Deploy Pages** from the **Actions** tab to publish with
   these settings.
3. Open `https://character-stats.d2clarity.com/editor/`, sign in as
   **StardustD2**, and open a branch. Refresh the page to verify silent sign-in.
   Sign out and reload to verify the session is gone. Check **Remember on this
   device** separately to verify that the cookie has a lifetime. If another
   GitHub account can authorize the app, it should see the access denied message.

## Allowlist and session behavior

- The default allowlist is numeric GitHub user ID `117818418` (**StardustD2**).
  To add or revoke access, set the comma-separated `ALLOWED_GITHUB_USER_IDS`
  in `wrangler.toml` and deploy. Set the same GitHub Actions repository variable
  and rebuild Pages to synchronize the editor's additional check.
  Revocations apply on the next Worker exchange or refresh. GitHub access
  tokens already issued can work until they expire or are revoked on GitHub.
- `ALLOWED_ORIGINS` contains exact editor origins. The Worker relays GitHub's
  callback only to the allowlisted editor origin that started sign-in. The code
  exchange accepts only the Worker's exact callback URI.
- `BASE_PATH` defaults to `/stats`. To change it, update the Wrangler route pattern,
  the GitHub App callback and the Pages `OAUTH_WORKER_URL` together.
- The Worker sets a host-only `HttpOnly; Secure; SameSite=Lax` cookie with
  `Path=/stats`. The two production HTTPS origins are under `d2clarity.com`,
  so credentialed requests between them are same-site. The cookie name and path
  keep the editor session scoped to this Worker. With **Remember on this device**
  selected, the cookie's `Max-Age` follows GitHub's refresh token lifetime.
  Otherwise it is a browser-session cookie. Rotation retains that choice.
  [Cookie behavior](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)
- Automatic invocation logs and traces are disabled because their URL fields
  can include the callback's authorization code and state.
  [Workers invocation logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#invocation-logs)
  [Workers span attributes](https://developers.cloudflare.com/workers/observability/traces/spans-and-attributes/)

## Local development and tests

For OAuth development, add `http://localhost:8787/stats/auth/callback` as another callback
URL on the GitHub App. A separate development app installed on the same repository
can also be used. Add these values to `workers/oauth/.dev.vars`, which is gitignored.

```dotenv
GITHUB_CLIENT_ID=your-github-app-client-id
GITHUB_CLIENT_SECRET=your-github-app-client-secret
ALLOWED_ORIGINS=http://localhost:5174
```

Set `VITE_GITHUB_OAUTH_CLIENT_ID` in the root `.env.local` to the same Client ID.
The development proxy defaults to `http://localhost:8787/stats`. Run the following in
separate terminals from the repository root, and visit
`http://localhost:5174/editor/`. Use the same `localhost` hostname for both
servers so the session stays same-site. Browsers allow secure cookies on
`localhost`. Choose **Use local dev data** in Vite for edits without signing in.

```sh
npx wrangler@4.170.0 dev --config workers/oauth/wrangler.toml --port 8787 --infer-origin-from-routes false
npm run dev -- --host localhost --port 5174 --strictPort
```

Run `npm test` from the repository root to test the Worker and editor without
live credentials. After changing Worker bindings, regenerate the declarations.

```sh
npx wrangler@4.170.0 types workers/oauth/worker-configuration.d.ts --config workers/oauth/wrangler.toml --include-runtime false
```
