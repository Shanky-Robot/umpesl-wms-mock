# Cortex Base — Docker Guide

> Running Cortex Base in Docker for development and production.

---

## Overview

The system uses **Docker Compose profiles** to separate development and production modes. Both share the same infrastructure services (PostgreSQL, Redis, Cerbos, MailHog) but run different Medusa containers.

| Profile | Medusa Mode | Admin Dashboard | Hot Reload | Use Case |
|---------|------------|-----------------|------------|----------|
| `dev` | `medusa develop` | Vite dev server | Yes | Local development |
| `prod` | `medusa start` | Pre-built static | No | Staging, production |

### Services

| Service | Port | Profile | Purpose |
|---------|------|---------|---------|
| **postgres** | 5432 | always | PostgreSQL 16 — Medusa + Cerbos schemas |
| **redis** | 6379 | always | Cache, sessions, field permission cache |
| **cerbos** | 3592 | always | Authorization PDP (policy decision point) |
| **mailhog** | 8025 | always | Local SMTP catch-all + web UI |
| **medusa** | 9000 | `prod` | Production server (built image) |
| **medusa-dev** | 9000 | `dev` | Dev server (hot reload on Linux hosts only — see below) |
| **ai-service** | 8000 | always | FastAPI email/PDF parsing (optional) |
| **db-backup** | — | always | Automated PostgreSQL backups every 6 hours |
| **test-runner** | — | `test` | On-demand Jest unit test runner |
| **novu-api** | 3000 | `novu`, `dev`, `prod` | Novu API — notification triggers |
| **novu-dashboard** | 4000 | `novu`, `dev`, `prod` | Novu admin UI (workflows, integrations) |
| **novu-ws** | 3002 | `novu`, `dev`, `prod` | Novu websocket (in-app feed) |
| **novu-worker** | — | `novu`, `dev`, `prod` | Novu job worker |
| **novu-mongodb** | internal | `novu`, `dev`, `prod` | Novu's own MongoDB (not the app DB) |
| **novu-redis** | internal | `novu`, `dev`, `prod` | Novu's own Redis (not the app cache) |

---

## Prerequisites

- **Docker Desktop** 4+ (must be running)
- **`.env` file** — copy from `.env.template` and fill in required values (see [SETUP.md](./SETUP.md#step-4-configure-environment-variables))
- **Production image built** — required for both `prod` and `dev` modes (dev reuses its `node_modules`)

---

## Development Mode

Dev mode runs `medusa develop` inside Docker with your source code bind-mounted at `.:/app`.

> ### ⚠️ Backend hot reload does not work on Windows or macOS
>
> The container watches `/app/src` with inotify, and inotify events do not cross
> the Docker Desktop filesystem boundary — so editing a file in `src/` on the
> host produces **no event inside the container** and the server never restarts.
> The compose service sets no polling fallback (`CHOKIDAR_USEPOLLING`), so this
> is the behaviour you get by default on both platforms. It works natively on
> Linux, where the bind mount is a real kernel mount.
>
> In practice this means **a `src/` edit is not picked up by `medusa-dev`**, and
> restarting the container to apply one costs several minutes. For day-to-day
> backend work run the app on the host instead — `pnpm dev` (`medusa develop`)
> against the containerised Postgres/Redis/Cerbos, which your `.env` already
> points at (`localhost:5433` / `6379` / `3592`). See
> [YALC-DEV-WORKFLOW.md](./YALC-DEV-WORKFLOW.md) for the package-overlay caveat:
> the yalc overlay is container-only, so host runs need the manual mirror.

### First-Time Setup

Build the production image first (dev mode reuses its `node_modules` for Linux-native binaries):

```bash
docker compose --profile prod build medusa
```

Then build the dev image:

```bash
docker compose --profile dev build medusa-dev
```

### Starting Dev Mode

```bash
# Start all infrastructure + dev server (foreground)
docker compose --profile dev up

# Start in background
docker compose --profile dev up -d

# View logs when running in background
docker logs -f cortex-base-medusa-dev
```

### What Happens on Startup

1. Clears stale Vite cache from the production image
2. Waits for PostgreSQL to be ready
3. Runs Medusa database migrations
4. Seeds Cerbos policies (if `SEED_CERBOS=true`)
5. Seeds Super Admin role (if `SEED_SUPER_ADMIN=true`)
6. Starts `medusa develop` with file watcher

### How Hot Reload Works

- **Backend** (`src/modules/`, `src/api/`, `src/workflows/`, etc.) — Medusa's
  file watcher restarts the server on changes. **Linux hosts only** — see the
  warning above; on Windows/macOS the watcher never sees host edits, so use
  `pnpm dev` on the host for backend work.
- **Admin UI** (`src/admin/`) — Vite HMR updates the browser without a full page
  reload. Same caveat: HMR depends on the same file events.
- **`node_modules`** — lives inside the Docker image (Linux binaries). **Not** synced from the host. Rebuild the dev image after changing dependencies:

```bash
docker compose --profile prod build medusa    # rebuild prod (installs deps)
docker compose --profile dev build medusa-dev  # rebuild dev (copies deps from prod)
docker compose --profile dev up --force-recreate medusa-dev
```

### Stopping Dev Mode

```bash
# Stop all services
docker compose --profile dev down

# Stop only the dev server (keep infrastructure running)
docker stop cortex-base-medusa-dev
```

---

## Notifications (Novu)

Novu powers **in-app notifications across the application** and is the provider
for the `email` notification channel. It is six containers under the `novu`
profile (also members of `dev`/`prod`), with its **own** MongoDB + Redis —
separate from the app's Postgres/Redis.

### Start / stop

```bash
# Start ONLY the Novu stack (leaves the running base services untouched)
docker compose --profile novu up -d --no-recreate \
  novu-mongodb novu-redis novu-api novu-worker novu-ws novu-dashboard

# Stop Novu (base services keep running)
docker compose --profile novu stop \
  novu-dashboard novu-ws novu-worker novu-api novu-redis novu-mongodb

# Status
docker ps --format "{{.Names}}\t{{.Status}}" | grep novu
```

**Dashboard:** http://localhost:4000 · **API:** http://localhost:3000 (health:
`/v1/health-check`) · **WS:** http://localhost:3002

### Gotchas

- **Always name the services + use `--no-recreate`.** A bare
  `docker compose --profile novu up -d` also tries to (re)create the
  no-profile base services (postgres/redis/cerbos/mailhog). If those are
  already running it fails with
  `Conflict. The container name "/cortex-base-mailhog" is already in use`.
- **`novu-api` is slow to pass its healthcheck on a cold start.** `novu-dashboard`
  depends on `novu-api: healthy`, so the first `up` can end with
  `dependency failed to start: container novu-api is unhealthy` even though the
  API came up fine (check `docker logs novu-api` for
  *"Nest application successfully started"*). Just re-run the same `up` command
  once the API reports healthy and the dashboard will start.
- **Memory:** the stack costs roughly **1.5–2.5 GB**. On a 16 GB machine running
  Medusa on the host plus the base services, stopping Novu when you are not
  testing notifications noticeably relieves pressure (symptoms of starvation:
  pages hang/"won't load", transient `ioredis ETIMEDOUT`).
- **Fresh volume ⇒ fresh Novu.** If `cortex-base_novu_mongodb` is recreated, the
  Novu account, **email integration, and workflows are gone** — triggers will
  report "sent" while nothing is delivered. Check with
  `docker volume inspect cortex-base_novu_mongodb --format '{{.CreatedAt}}'`.
- **Email delivery needs an integration inside Novu.** App-side `SMTP_*` env
  vars feed only the legacy `src/services/email-smtp.ts`; the notification
  module dispatches through Novu, so email is delivered by **Novu's own** email
  integration (configure it in the Novu dashboard — point it at MailHog
  `mailhog:1025` for local testing).

---

## Production Mode

Production mode runs a fully built Medusa image with pre-compiled TypeScript and a static admin dashboard.

### Required strong secrets (protected environments)

Any **protected** environment — `NODE_ENV=production` **or** `APP_ENV` in {`staging`, `production`} — **fails to boot** unless `JWT_SECRET` and `COOKIE_SECRET` are strong. Each must be:

- **not** a known-weak/default value (the built-in `supersecret`, `changeme`, `password`, …),
- **at least 32 characters**, and
- reasonably high-entropy (**≥ 8 distinct characters** — no `aaaa…` / `abab…`).

`JWT_SECRET` signs **both** the Medusa JWT and the better-auth session cookies (there is no separate `BETTER_AUTH_SECRET`), so it must be strong. Generate secrets with e.g. `openssl rand -base64 48`. Boot prints a clear `[env] Startup validation failed` message naming the offending variable. Development is unaffected. (Enforced in `src/lib/env.ts` / `src/lib/env-secret-guard.ts`.)

### Building

```bash
docker compose --profile prod build medusa
```

> **Note:** The build requires access to the private npm registry at the URL configured in `.npmrc`. If the registry is unavailable, the build will fail.

### Starting Production

```bash
# Start all services (foreground)
docker compose --profile prod up

# Start in background
docker compose --profile prod up -d

# Rebuild and start (after code changes)
docker compose --profile prod up --build
```

### What Happens on Startup

The entrypoint script (`docker/entrypoint.sh`) runs before the server starts:

1. Waits for PostgreSQL to be ready
2. Runs `medusa db:migrate` (safe to run repeatedly — skips up-to-date modules)
3. Seeds Cerbos policies from TypeScript (idempotent, controlled by `SEED_CERBOS` env var)
4. Seeds Super Admin role and user (idempotent, controlled by `SEED_SUPER_ADMIN` env var)
5. Starts `medusa start` on port 9000

### Verification

| Check | Command | Expected |
|-------|---------|----------|
| Medusa health | `curl http://localhost:9000/health` | `{"status":"ok"}` |
| Cerbos health | `curl http://localhost:3592/_cerbos/health` | `{"status":"SERVING"}` |
| Admin dashboard | Open `http://localhost:9000/app` | Login page |
| Redis | `docker exec cortex-base-redis redis-cli ping` | `PONG` |
| MailHog UI | Open `http://localhost:8025` | MailHog interface |

---

## Running Tests

Unit tests run in an isolated Docker container with no database or Cerbos dependency.

```bash
# Run all unit tests
docker compose run --rm test-runner

# Run tests matching a pattern
docker compose run --rm test-runner rbac
docker compose run --rm test-runner middleware-helpers

# Verbose output
docker compose run --rm test-runner --verbose
```

---

## Common Operations

### Switching Between Dev and Prod

Dev and production share port 9000, so only one can run at a time. Stop one before starting the other:

```bash
# Switch from prod to dev
docker compose --profile prod down
docker compose --profile dev up

# Switch from dev to prod
docker compose --profile dev down
docker compose --profile prod up
```

### Full Reset (Delete All Data)

```bash
docker compose down -v
```

This removes all named volumes (database, Redis, Cerbos audit logs, storage). The next `up` starts fresh.

### Viewing Logs

```bash
# All services
docker compose --profile dev logs -f

# Specific service
docker compose --profile dev logs -f medusa-dev

# Last 50 lines
docker logs --tail 50 cortex-base-medusa-dev
```

### Database Access

```bash
# Connect to PostgreSQL
docker exec -it cortex-base-postgres psql -U postgres -d medusa-v2

# Manual database backup
docker compose exec db-backup /backup.sh
```

See [DATABASE-BACKUPS.md](./DATABASE-BACKUPS.md) for backup/restore procedures.

### Rebuilding After Dependency Changes

When `package.json` changes (new/updated/removed packages):

```bash
# 1. Rebuild the production image (installs fresh node_modules)
docker compose --profile prod build medusa

# 2. Rebuild the dev image (copies node_modules from prod)
docker compose --profile dev build medusa-dev

# 3. Restart
docker compose --profile dev up --force-recreate medusa-dev
```

---

## Architecture

### Docker Files

| File | Purpose |
|------|---------|
| `Dockerfile` | Multi-stage production build (builder + runtime) |
| `Dockerfile.dev` | Dev image — copies `node_modules` from prod image, source mounted at runtime |
| `Dockerfile.test` | Lightweight test runner for Jest unit tests |
| `docker/entrypoint.sh` | Production startup script (migrations, seeding, server start) |
| `docker-compose.yml` | Service orchestration with `dev`, `prod`, and `test` profiles |

### Volume Strategy

| Volume | Type | Purpose |
|--------|------|---------|
| `postgres_data` | Named | PostgreSQL data persistence (**local/dev only** — see warning below) |
| `redis_data` | Named | Redis AOF persistence |
| `cerbos_audit` | Named | Cerbos audit log storage |
| `medusa_storage` | Named | File uploads and documents |
| `.:/app` | Bind mount (dev only) | Source code mount (watcher fires on Linux hosts only) |
| `/app/node_modules` | Anonymous (dev only) | Preserves Linux-native binaries from the image |

> ### ⚠️ The production database volume is NOT `postgres_data`
>
> The table above describes **this compose file**, i.e. local development. The
> live deployment's Postgres volume is **`cortex_postgres16_data`**.
>
> This has bitten us before: a deploy script that defaulted to `postgres_data`
> removed what it thought was a stale volume and took the production database
> with it. Before running anything that prunes, recreates or restores volumes on
> a deployed host, confirm the real volume name first:
>
> ```bash
> # bash / Git Bash / WSL
> docker volume ls | grep postgres
> docker inspect <postgres-container> --format '{{json .Mounts}}'
> ```
>
> ```powershell
> # PowerShell
> docker volume ls | Select-String postgres
> docker inspect <postgres-container> --format '{{json .Mounts}}'
> ```
>
> ```bat
> :: Command Prompt
> docker volume ls | findstr postgres
> docker inspect <postgres-container> --format "{{json .Mounts}}"
> ```
>
> Never assume the local name applies to a deployed environment.

### Admin Dashboard in Dev Mode

The Medusa admin Vite dev server generates virtual modules that import from `src/admin/`. In Docker (Linux), a path alias in `medusa-config.ts` ensures Vite resolves these imports correctly:

```typescript
admin: {
  vite: () => {
    // Maps Vite root-relative "/src/" imports to the actual source directory.
    // Only needed on Linux (Docker) — Windows uses drive-letter absolute paths.
    if (process.platform !== 'win32') {
      return {
        resolve: {
          alias: [
            { find: /^\/src\//, replacement: path.resolve(process.cwd(), 'src') + '/' },
          ],
        },
      }
    }
    return {}
  },
},
```

This is already configured — no manual setup needed.

---

## Troubleshooting

### Port 9000 already in use

Another container or process is using the port. Check and stop it:

```bash
# Find what's using port 9000
docker ps --format "{{.Names}} {{.Ports}}" | grep 9000
# or on Windows:
netstat -ano | findstr :9000

# Stop the conflicting container
docker stop cortex-base-medusa
docker rm cortex-base-medusa
```

### Dev mode Vite errors ("Failed to resolve import")

If the admin dashboard shows Vite resolution errors, clear caches and recreate:

```bash
docker compose --profile dev up medusa-dev --force-recreate
```

If errors persist, rebuild both images:

```bash
docker compose --profile prod build medusa
docker compose --profile dev build medusa-dev
docker compose --profile dev up --force-recreate
```

### pnpm install fails during build (registry unreachable)

The `@medusajs` packages are hosted on a private registry. If it's unreachable, the Docker build will fail. Verify the registry URL in `.npmrc` and ensure it's accessible from your network.

### Native module errors (sharp, swc)

These appear when Windows `node_modules` are used inside a Linux container. Ensure the anonymous volume `/app/node_modules` is present in the dev service — it preserves the Linux binaries from the Docker image.

```bash
# Force a fresh anonymous volume
docker compose --profile dev down
docker volume prune -f
docker compose --profile dev up
```

---

## Further Reading

| Topic | Document |
|-------|----------|
| Complete setup (from scratch) | [SETUP.md](./SETUP.md) |
| Database backups & restore | [DATABASE-BACKUPS.md](./DATABASE-BACKUPS.md) |
| Cerbos authorization | [CERBOS.md](./CERBOS.md) |
| Environment variables | `.env.template` |
| Unit testing | [UNIT-TESTING.md](./UNIT-TESTING.md) |
