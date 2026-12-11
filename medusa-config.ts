import { loadEnv, defineConfig } from '@medusajs/framework/utils'
import path from 'path'
import { watchFile, rmSync } from 'fs'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

/*
  This is a test comment to create a valid commit for testing CI/CD pipeline
  This is a test comment #1 to retest CI/CD pipeline
  This is another test for CI/CD automation. 
  Testing CI/CD deploy
  Testing CI/CD deployment e2e
  CI/CD Demo
*/

// Validate all environment variables at startup — crashes with a clear error
// list if required vars are missing. Must run after loadEnv().
import { env } from './src/lib/env'
import { notificationModules } from '@cortex/notifications'

/**
 * Social sign-in providers for the better-auth module. Each provider is wired
 * only when BOTH its client id and secret are present, so an unconfigured
 * provider stays fully absent (no login button, no boot error) — matching the
 * engine's `hasSocialProviders` gating. Each enabled provider needs a matching
 * `{ id, kind: "social" }` entry in `options.providers` AND a credential block
 * in `options.social`.
 */
const betterAuthSocial: Record<string, Record<string, unknown>> = {}
const betterAuthSocialProviders: Array<{ id: string; kind: 'social' }> = []

/**
 * A credential counts as configured only when it holds a real value. Guards
 * against the common `.env` habit of leaving `KEY=...` / `KEY=changeme`
 * placeholders behind: a bare truthiness check treats those as configured and
 * wires the provider with garbage credentials, so its button appears and every
 * sign-in attempt fails.
 */
const isConfigured = (value?: string): boolean => {
  const v = value?.trim() ?? ''
  return v.length > 0 && !/^(\.{2,}|x{3,}|changeme|todo|placeholder)$/i.test(v)
}

if (isConfigured(env.GOOGLE_CLIENT_ID) && isConfigured(env.GOOGLE_CLIENT_SECRET)) {
  betterAuthSocial.google = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  }
  betterAuthSocialProviders.push({ id: 'google', kind: 'social' })
}
if (isConfigured(env.GITHUB_CLIENT_ID) && isConfigured(env.GITHUB_CLIENT_SECRET)) {
  betterAuthSocial.github = {
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
  }
  betterAuthSocialProviders.push({ id: 'github', kind: 'social' })
}
// Zoho is not a better-auth built-in — the engine wires it through the
// genericOAuth plugin and derives its endpoints from the region.
if (isConfigured(env.ZOHO_CLIENT_ID) && isConfigured(env.ZOHO_CLIENT_SECRET)) {
  betterAuthSocial.zoho = {
    clientId: env.ZOHO_CLIENT_ID,
    clientSecret: env.ZOHO_CLIENT_SECRET,
    ...(env.ZOHO_REGION ? { region: env.ZOHO_REGION } : {}),
  }
  betterAuthSocialProviders.push({ id: 'zoho', kind: 'social' })
}

/**
 * Vite plugin that watches the dashboard's tsup-emitted `.hmr-bump` sentinel
 * and forces Vite to re-prebundle on any change. The sentinel lives at
 * `node_modules/@medusajs/dashboard/dist/.hmr-bump` and is touched by
 * cortex-core's `packages/admin/dashboard/tsup.config.cjs` `onSuccess` hook
 * after every successful rebuild.
 *
 * Why this is the right mechanism (rather than deleting `.vite/deps/<pkg>/*`):
 * Vite's only supported mid-run cache-bust is `server.restart(true)` from
 * inside a plugin (vite.dev/guide/api-javascript). Deleting the cache dir
 * while Vite is running produces 504 "Outdated Optimize Dep" errors
 * (vitejs/vite #14284), and `optimizeDeps.force` is start-time only.
 *
 * Why `fs.watchFile` rather than `server.watcher.add(abs)`: Vite's internal
 * chokidar instance hard-codes `**\/node_modules\/**` in its ignored
 * pattern, and a per-path `.add()` does NOT override that exclusion for
 * paths matching it (vitejs/vite #8619). The sentinel sits under
 * `node_modules/`, so the chokidar route is silently ignored. Node's
 * built-in `fs.watchFile` polls regardless of any chokidar ignored set,
 * and works inside the container's named-volume layout where Docker
 * Desktop inotify events do not cross the WSL2 boundary anyway (Phase
 * 10.5 already pins `CHOKIDAR_USEPOLLING=true` for the same reason).
 *
 * Why we wait for client reconnect before broadcasting `full-reload`:
 * `server.restart(true)` closes the OLD WebSocket so all connected HMR
 * clients drop and start polling for the new server. If we broadcast
 * `full-reload` immediately after the restart promise resolves, the
 * payload goes to ZERO clients and is silently dropped — the browser
 * reconnects to the new WS but never sees a reload signal, so it stays
 * on the previous page. We wait for the first `connection` event on the
 * new `server.ws` (with a 5s safety timeout for closed tabs) before
 * broadcasting, closing the race.
 *
 * Why state is hoisted to module scope: every `server.restart` triggers
 * Vite to call `configureServer` again on the new server instance.
 * Without dedup, each call registers a NEW `fs.watchFile` listener for
 * the sentinel — after several restarts there are many parallel
 * listeners, each firing on the next bump and each calling
 * `server.restart` again, cascading. The module-scope `VITE_HMR_BUMP_*`
 * state ensures (a) exactly one listener per process, (b) a single
 * shared `restarting` flag across the lifetime, and (c) the listener
 * always sees the LATEST server reference (post-restart) when it
 * eventually fires.
 *
 * Activation: only invoked from `medusa-config.ts` when
 * `MEDUSA_DEV_HMR === '1' && NODE_ENV !== 'production'`. The non-dev path
 * never registers this plugin so production deployments are unaffected.
 *
 * @returns A Vite Plugin object.
 */
/**
 * Esbuild plugin that marks every `virtual:medusa/*` import as external
 * during Vite's dep pre-bundling pass. Required because
 * `@medusajs/admin-shared@cidroy.6`'s `VIRTUAL_MODULES` exclude list
 * does NOT include `virtual:medusa/auth-provider` (introduced later for
 * the auth-provider extension surface that ships with
 * `@medusajs/dashboard@cidroy.6`). When `@medusajs/dashboard` is
 * pre-bundled by esbuild via `optimizeDeps.include`, the unresolved
 * import crashes the entire dev server with:
 *   `Could not resolve "virtual:medusa/auth-provider"`
 *   `at .../@medusajs/dashboard/dist/app.mjs:64`
 *
 * Marking all `virtual:medusa/*` imports external during pre-bundle hands
 * resolution back to Vite's main module graph, where `admin-vite-plugin`'s
 * `resolveId` hook intercepts them at request time. Forward-compatible:
 * any future `virtual:medusa/*` IDs introduced upstream also work without
 * needing this list maintained.
 *
 * Activation: only invoked from `medusa-config.ts` when
 * `MEDUSA_DEV_HMR === '1' && NODE_ENV !== 'production'`, matching the
 * Phase 10.5 + Phase 14 dual-gate. The regular yalc-refresh flow does
 * not register it (its dashboard consumption path doesn't hit the same
 * esbuild pre-bundle crash); production builds use Vite's `build` mode
 * which bypasses this code path entirely.
 *
 * @returns An esbuild plugin object.
 */
function externalVirtualMedusa() {
  return {
    name: "cortex-base:external-virtual-medusa",
    setup(build: { onResolve: (opts: { filter: RegExp }, cb: (args: { path: string }) => { path: string; external: boolean }) => void }) {
      build.onResolve({ filter: /^virtual:medusa\// }, (args) => ({
        path: args.path,
        external: true,
      }))
    },
  }
}

// Module-scope state for `viteHmrBumpPlugin`. Hoisted so that successive
// Vite restarts (each one calls `configureServer` afresh) do not stack up
// new `fs.watchFile` listeners — without dedup, every restart adds another
// listener that fires on the next sentinel bump, causing parallel
// `server.restart` calls. Track the registered sentinel path in a Set and
// share the `restarting` flag across all configureServer invocations.
const VITE_HMR_BUMP_WATCHED = new Set<string>()
let VITE_HMR_BUMP_RESTARTING = false
let VITE_HMR_BUMP_CURRENT_SERVER: {
  restart: (forceOptimize?: boolean) => Promise<void>
  ws: {
    send: (payload: { type: string; path?: string }) => void
    clients: { size: number }
    on: (event: "connection", handler: () => void) => void
    off: (event: "connection", handler: () => void) => void
  }
} | null = null

function viteHmrBumpPlugin() {
  const SENTINEL = "node_modules/@medusajs/dashboard/dist/.hmr-bump"
  const RECONNECT_TIMEOUT_MS = 5000
  return {
    name: "cortex-base:hmr-bump-restart",
    apply: "serve" as const,
    configureServer(server: typeof VITE_HMR_BUMP_CURRENT_SERVER) {
      if (!server) return
      // Always update the current-server reference — successive Vite restarts
      // replace the server object, and broadcasting to the old `ws` would hit
      // a closed WebSocket.
      VITE_HMR_BUMP_CURRENT_SERVER = server
      const abs = path.resolve(process.cwd(), SENTINEL)
      // Only register the fs.watchFile listener ONCE per process. The first
      // configureServer call wires it up; later restarts only refresh the
      // server reference above.
      if (VITE_HMR_BUMP_WATCHED.has(abs)) return
      VITE_HMR_BUMP_WATCHED.add(abs)
      const listener = async (cur: { mtimeMs: number }, prev: { mtimeMs: number }) => {
        if (cur.mtimeMs === prev.mtimeMs || VITE_HMR_BUMP_RESTARTING) return
        const current = VITE_HMR_BUMP_CURRENT_SERVER
        if (!current) return
        VITE_HMR_BUMP_RESTARTING = true
        try {
          console.log("[hmr-bump] dashboard rebuild detected — restarting Vite dev server")
          // Vite's `browserHash` is derived from dep identity + lockfile +
          // config — NOT from dep content. Yalc-overlay swaps the content
          // of `@medusajs/dashboard` in place, so Vite keeps the same
          // `browserHash`, keeps the same `?v=<hash>` query on chunk URLs,
          // and the browser serves the previously-cached chunk. Even with
          // `server.restart(true)`, the new pre-bundle lands in new chunk
          // files but the browser never sees the new URLs.
          //
          // Deleting `node_modules/.vite/deps/` BEFORE the restart wipes
          // the metadata so Vite recomputes a fresh `browserHash`, which
          // changes every chunk's `?v=` and forces the browser to fetch.
          // Safe because restart re-creates the cache atomically before
          // serving the first request — different from vitejs/vite #14284
          // which warns about deleting WHILE Vite is running.
          try {
            rmSync(
              path.resolve(process.cwd(), "node_modules/.vite/deps"),
              { recursive: true, force: true }
            )
          } catch {
            // best-effort; if cache wipe fails the worst case is a stale
            // chunk in the browser until a hard refresh.
          }
          await current.restart(true)
          // `restart` mutates the server object in place AND triggers
          // configureServer to be re-called, which updates
          // `VITE_HMR_BUMP_CURRENT_SERVER` to the new server. Re-read it
          // here so we broadcast on the NEW WebSocket, not the closed one.
          const next = VITE_HMR_BUMP_CURRENT_SERVER
          if (!next) return
          // The browser's HMR client disconnected when the OLD WS closed and
          // is now polling to reconnect. Broadcasting `full-reload` before
          // the browser reconnects goes to zero clients and is silently
          // dropped — the page stays on the previous version. Wait for at
          // least one client to reconnect (5s safety timeout for closed
          // tabs).
          if (next.ws.clients.size === 0) {
            await new Promise<void>((resolve) => {
              const onConnect = () => {
                next.ws.off("connection", onConnect)
                clearTimeout(timer)
                resolve()
              }
              const timer = setTimeout(() => {
                next.ws.off("connection", onConnect)
                resolve()
              }, RECONNECT_TIMEOUT_MS)
              next.ws.on("connection", onConnect)
            })
          }
          // No `path` passed — for a full server restart, every open admin
          // page needs to reload. Vite's HMR client treats a missing path
          // the same as `*` (unconditional reload), but omitting is
          // canonical.
          next.ws.send({ type: "full-reload" })
        } finally {
          VITE_HMR_BUMP_RESTARTING = false
        }
      }
      watchFile(abs, { interval: 300 }, listener)
    },
  }
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: env.DATABASE_URL,
    databaseDriverOptions: {
      connection: {
        ssl: false,
      },
    },
    redisUrl: env.REDIS_URL,
    http: {
      storeCors: env.STORE_CORS,
      adminCors: env.ADMIN_CORS,
      authCors: env.AUTH_CORS,
      jwtSecret: env.JWT_SECRET,
      jwtExpiresIn: env.ACCESS_TOKEN_TTL,
      cookieSecret: env.COOKIE_SECRET,
    },
    cookieOptions: {
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SECURE ? "none" as const : "lax" as const,
    },
  },
  admin: {
    /**
     * Extends Medusa's embedded Vite config.
     *
     * Carries two concerns:
     *
     * 1. Linux-only `/src` alias — In Docker, Vite root is `<cwd>/.medusa/client`
     *    and base is `/app/`. The admin plugin emits absolute imports like
     *    `/app/src/admin/...`; without the alias these resolve under
     *    `.medusa/client/src/admin/...` which does not exist. Windows paths carry
     *    drive letters so the alias is unnecessary there.
     *
     * 2. Development-only HMR fast path — When `NODE_ENV !== "production"`,
     *    layers Vite settings that make the source-bind-mount workflow exposed
     *    by `pnpm dev` (see `scripts/dev-hmr.sh` + `compose.dev.override.yml`)
     *    actually reach the browser:
     *      - `server.watch.usePolling: true` — Windows + Docker bind-mounts do
     *        not deliver inotify events into the container (vitejs/vite#1153,
     *        vitejs/vite#14007); polling at 300 ms is the documented workaround.
     *      - `server.hmr.{port,clientPort}: 24678` — pins the websocket port
     *        published by `compose.dev.override.yml` so the host browser can
     *        connect.
     *      - `viteHmrBumpPlugin()` — watches the bind-mounted
     *        `node_modules/@medusajs/dashboard/dist/.hmr-bump` sentinel that
     *        cortex-core's `packages/admin/dashboard/tsup.config.cjs`
     *        `onSuccess` hook touches after every rebuild, and calls
     *        `server.restart(true)` on change. The only Vite-supported
     *        mid-run cache-bust per vite.dev/guide/api-javascript. (Deleting
     *        `.vite/deps/<pkg>/*` while Vite is running produces 504 errors
     *        per vitejs/vite #14284; `optimizeDeps.force` is start-time only.)
     *      - `optimizeDeps.esbuildOptions.plugins: [externalVirtualMedusa()]`
     *        — esbuild plugin that marks every `virtual:medusa/*` import as
     *        external during dep pre-bundling. Required because
     *        `@medusajs/admin-shared`'s `VIRTUAL_MODULES` exclude list does
     *        not include `virtual:medusa/auth-provider` (added later for
     *        the auth-provider extension surface), so esbuild crashes the
     *        dashboard pre-bundle with "Could not resolve" otherwise.
     *        Marking them external lets Vite's main module graph resolve
     *        them via admin-vite-plugin's `resolveId` hook at request time.
     *
     *    These are gated behind `NODE_ENV !== "production"` because production
     *    deployments must NOT pin HMR ports or change dep-prebundling.
     */
    vite: () => {
      // @medusajs/icons has no "exports" field — esbuild (vite:dep-pre-bundle) can't
      // resolve its entry point through pnpm's symlinks and crashes at dev startup.
      // Excluding it skips pre-bundling; Vite serves it as native ESM instead.
      const config: Record<string, unknown> = {
        optimizeDeps: {
          exclude: ['@medusajs/icons'],
        },
      }

      // In Docker (Linux), Vite root is <cwd>/.medusa/client and base is "/app/".
      // The admin plugin generates absolute imports like "/app/src/admin/...".
      // Vite strips the base prefix, leaving "/src/admin/...", then resolves it
      // relative to root → <cwd>/.medusa/client/src/admin/... which doesn't exist.
      // This alias maps "/src" back to the real source directory.
      // On Windows the paths have drive letters (C:\...) so this isn't needed.
      if (process.platform !== 'win32') {
        config.resolve = {
          alias: [
            { find: /^\/src\//, replacement: path.resolve(process.cwd(), 'src') + '/' },
          ],
        }
      }

      return config
    },
  },
  modules: [
    {
      resolve: "./src/modules/event-store",
    },
    {
      resolve: "./src/modules/pom",
    },
    {
      // WMS multi-tenancy: tenant hierarchy (Platform → Project → Circle →
      // ULB) and each user's ULB. Seed: src/scripts/seed-tenancy.ts.
      resolve: "@cortex/tenancy",
    },
    {
      // WMS water-network registry (DMA, Sub-DMA, consumer, smart meter),
      // every row owned by one ULB.
      resolve: "./src/modules/wms",
    },
    {
      resolve: "@cortex/uam",
    },
    {
      // Document Vault — relocated from local src/modules/dms to the
      // cortex-core fork. Same tables, plus the new
      // document_entity_link M2M migration. Cerbos policy stays in
      // src/modules/document-vault/policy/index.ts (cortex-base owns auth).
      resolve: "@cortex/document-vault",
    },
    {
      resolve: "./src/modules/saved-views",
    },
    // Notification stack — registry + user-state + saved-view + Medusa's core
    // notification module wired to the Novu provider. Owned by
    // @medusajs/notifications (Epic E). A Medusa plugin can't register these
    // module packages itself, so the plugin exports notificationModules() and we
    // spread it here. Still gated behind NOTIFICATIONS_ENABLED (yalc-overlay in
    // dev; env unset in the prod image → returns []).
    ...notificationModules({
      enabled: env.NOTIFICATIONS_ENABLED,
      novuApiUrl: env.NOVU_API_URL,
      novuSecretKey: env.NOVU_SECRET_KEY,
      swallowErrors: env.NODE_ENV !== "production",
    }),

    // Nerve — AI document/RAG service client (from develop). Registered as a
    // module so application services can resolve it directly.
    {
      resolve: "@cortex/nerve",
      options: {
        nerve_url: env.NERVE_URL,
        nerve_api_key: env.NERVE_API_KEY,
        // Per-request timeout for the Nerve client. The default (30s) is too
        // short for agent generations — a full FRD decomposition produces a
        // large strict-JSON task tree and routinely runs >30s, aborting with
        // "Nerve request to /api/agents/... timed out after 30000ms". Default
        // to 180s here; override via NERVE_TIMEOUT_MS. Guard the empty string:
        // Number("") === 0 would force an instant-timeout, so only forward a
        // real finite value.
        nerve_timeout_ms:
          process.env.NERVE_TIMEOUT_MS &&
          Number.isFinite(Number(process.env.NERVE_TIMEOUT_MS))
            ? Number(process.env.NERVE_TIMEOUT_MS)
            : 180_000,
      },
    },
  ],
  plugins: [
    {
      resolve: "@cortex/mimir",
      options: {
        // Source-adapter credentials (§4)
        google_service_account_json: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
        confluence_email: process.env.CONFLUENCE_EMAIL,
        confluence_api_token: process.env.CONFLUENCE_API_TOKEN,
        confluence_base_url: process.env.CONFLUENCE_BASE_URL,
        clickup_api_token: process.env.CLICKUP_API_TOKEN,
        clickup_workspace_id: process.env.CLICKUP_WORKSPACE_ID,
        // Decomposition / assignment (AI) config (§5)
        decomposition_model: process.env.MIMIR_DECOMPOSITION_MODEL,
        high_complexity_model: process.env.MIMIR_HIGH_COMPLEXITY_MODEL,
        // Guard the empty string: Number("") === 0 would pass isFinite and
        // wrongly force 0%. Only forward a real, finite value; else undefined
        // so the plugin applies its own default.
        stretch_pct:
          process.env.MIMIR_STRETCH_PCT &&
          Number.isFinite(Number(process.env.MIMIR_STRETCH_PCT))
            ? Number(process.env.MIMIR_STRETCH_PCT)
            : undefined,
        cold_start: process.env.MIMIR_COLD_START
          ? process.env.MIMIR_COLD_START !== "false"
          : undefined,
        // ClickUp commit target + custom-field ids (§8)
        clickup_target_list_id: process.env.CLICKUP_TARGET_LIST_ID,
        clickup_field_story_points: process.env.CLICKUP_FIELD_STORY_POINTS,
        clickup_field_components: process.env.CLICKUP_FIELD_COMPONENTS,
        clickup_field_client: process.env.CLICKUP_FIELD_CLIENT,
        clickup_field_project: process.env.CLICKUP_FIELD_PROJECT,
      },
    },
    {
      resolve: "@cortex/better-auth",
      options: {
        jwtSecret: env.JWT_SECRET,
        providers: [
          { id: "emailpass", kind: "credential" },
          // Social providers (google / microsoft / facebook), present only
          // when their env credentials are configured — see betterAuthSocial.
          ...betterAuthSocialProviders,
        ],
        // Built-in social-provider credentials keyed by provider id. Omitted
        // entirely when none are configured (the engine only adds
        // `socialProviders` when non-empty).
        ...(Object.keys(betterAuthSocial).length > 0
          ? { social: betterAuthSocial }
          : {}),
        // A.6: magic-link + 2FA are on by the engine default matrix; set
        // explicit config so the two deployer knobs are wired. The engine still
        // injects the notification-backed sendMagicLink/sendOTP callbacks.
        plugins: {
          // `disableSignUp: true` — magic-link is a convenience login for
          // EXISTING users only. Without it, better-auth self-provisions a new
          // auth_identity for any email that requests a link (the identity is
          // unbound to a Medusa user so it can't actually reach /admin — the
          // /auth/session/token bridge 404s — but it still spawns orphan rows,
          // i.e. account-creation-by-anyone). Turning signup off means an
          // unknown email gets no account and no session at all.
          magicLink: {
            expiresIn: env.MAGIC_LINK_TTL_SECONDS,
            disableSignUp: true,
          },
          twoFactor: { issuer: env.TWO_FACTOR_ISSUER },
        },
        // Wire SUPER_ADMIN_EMAILS into the better-auth admin-role sync so a
        // super-admin's real session gets the better-auth `admin` role stamped
        // on the /auth/session/token bridge. Without this the sync's
        // superAdminEmails default is empty, the bridge can't recognise the
        // super-admin, and better-auth admin operations (e.g. the listUsers
        // behind GET /admin/auth/users) 401 even for a valid super-admin.
        adminRoleSync: {
          superAdminEmails: (process.env.SUPER_ADMIN_EMAILS ?? "")
            .split(",")
            .map((email) => email.trim())
            .filter(Boolean),
        },
      },
    },
    {
      resolve: "@cortex/notifications",
      options: {},
    },
  ],
})
