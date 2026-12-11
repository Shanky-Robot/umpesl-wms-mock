# Cortex Base — Setup Guide

> From zero to a fully running system.

---

## Prerequisites


| Tool               | Minimum Version | Verify             |
| ------------------ | --------------- | ------------------ |
| **Node.js**        | 20+             | `node --version`   |
| **pnpm**           | 9+              | `pnpm --version`   |
| **Docker Desktop** | 4+              | `docker --version` |
| **Git**            | 2+              | `git --version`    |


> **pnpm:** Run `corepack enable` once to activate the built-in pnpm shim (requires Node 20+). This avoids installing pnpm globally.

> **Docker Desktop** must be open and showing a green "running" status before any Docker commands will work.

---

## Step 1: Clone the Repositories

The project consists of two repositories:

```bash
# Create project directory
mkdir cidtek-medusa && cd cidtek-medusa

# Clone the MedusaJS fork (custom dashboard with sidebar features)
git clone <cortex-core-url> cortex-core

# Clone the Cortex Base application
git clone <cortex-base-url> cortex-base
```

Your directory should look like:

```
cidtek-medusa/
  cortex-core/     # Forked MedusaJS framework
  cortex-base/          # Cortex Base application
```

---

## Step 2: Build & Publish cortex-core

The Cortex Base admin dashboard depends on a **forked MedusaJS dashboard** package, published to a private Verdaccio registry.

### 2.1 Install dependencies

```bash
cd cortex-core
yarn install
```

> The Medusa monorepo uses **Yarn workspaces** — always use `yarn`, not `npm`.

### 2.2 Build and publish the packages

```bash
# Build dashboard
cd packages/admin/dashboard
yarn build                    # Compiles to dist/ (~35s)

# Build admin-shared
cd ../admin-shared
yarn build
```

Publish both packages to the private registry (see `.npmrc` for the registry URL):

```bash
# From each package directory
npm publish
```

> The private registry URL is configured in `.npmrc` as `@medusajs:registry=http://<registry-host>:4873`. Ensure the registry is running and accessible before publishing.

---

## Step 3: Set Up Cortex Base

### 3.1 Install dependencies

```bash
cd cortex-base
pnpm install
```

The `@medusajs` packages are fetched from the private registry configured in `.npmrc`.

---

## Step 4: Configure Environment Variables

### 4.1 Create `.env` from template

```bash
cp .env.template .env
```

### 4.2 Fill in the required values

Open `.env` in your editor and set:


| Variable                     | What to set                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| `DATABASE_URL`               | `postgres://postgres:YOUR_PASSWORD@localhost:5433/medusa-v2` — note **5433**, see below |
| `DB_NAME`                    | `medusa-v2` (or your preferred DB name)                                              |
| `DB_USER`                    | `postgres` — compose needs this explicitly; don't rely on its fallback               |
| `DB_PASSWORD`                | The same password you put in `DATABASE_URL`                                          |
| `DB_PORT`                    | `5433` (see the note below on why not 5432)                                          |
| `REDIS_URL`                  | `redis://localhost:6379` (default works with Docker Compose)                         |
| `JWT_SECRET`                 | Any secret string (change for production)                                            |
| `COOKIE_SECRET`              | Any secret string (change for production)                                            |
| `CERBOS_ADMIN_USER`          | `cerbos` (default)                                                                   |
| `CERBOS_ADMIN_PASSWORD`      | A plaintext password of your choice                                                  |
| `CERBOS_ADMIN_PASSWORD_HASH` | See step 5 below                                                                     |
| `SUPER_ADMIN_EMAILS`         | Comma-separated emails to assign the `super_admin` role (default: `mark@cidroy.com`) |
| `SUPER_ADMIN_PASSWORD`       | Password for auto-created super admin users (default: `ChangeMe123!`)                |
| `SEED_SUPER_ADMIN`           | Set to `false` to skip super admin seeding on startup (default: `true`)              |


Email and storage settings are optional for development — see the comments in `.env.template`.

> **The database is described twice, and they must agree.** The app reads
> `DATABASE_URL` and nothing else; `docker-compose.yml` reads only `DB_NAME` /
> `DB_USER` / `DB_PASSWORD` / `DB_PORT` and builds its own connection string
> from them. Nothing validates that the two match — if you change the password
> in one, change it in the other or the app and the container will disagree
> about which database they are talking to.
>
> **Why port 5433.** Compose publishes the container's Postgres on host port
> **5433**, because a locally-installed Postgres commonly already occupies 5432.
> Host tooling (`psql`, migrations run on the host, `DATABASE_URL`) must target
> 5433; services *inside* the compose network still reach it as `postgres:5432`.
> If you have no local Postgres and prefer 5432, set `DB_PORT=5432` and change
> `DATABASE_URL` to match — both, not one.

---

## Step 5: Generate the Cerbos Admin Password Hash

Cerbos requires a **base64-encoded bcrypt hash** (with `$2y$` prefix) for admin authentication.

Run the following command, replacing `yourPassword` with your chosen `CERBOS_ADMIN_PASSWORD`:

**bash / Git Bash / WSL**
```bash
node -e "const b=require('bcryptjs');const h=b.hashSync('yourPassword',10).replace('\$2b\$','\$2y\$');console.log(Buffer.from(h).toString('base64'))"
```

**PowerShell** — single-quote the script so PowerShell does not expand `$2b`:
```powershell
node -e 'const b=require("bcryptjs");const h=b.hashSync("yourPassword",10).replace("$2b$","$2y$");console.log(Buffer.from(h).toString("base64"))'
```

**Command Prompt**
```bat
node -e "const b=require('bcryptjs');const h=b.hashSync('yourPassword',10).replace('$2b$','$2y$');console.log(Buffer.from(h).toString('base64'))"
```

Note: If bcryptjs is not installed, you must install it with `pnpm add -D bcryptjs`.

> Prefer the Docker `htpasswd` route in [CERBOS.md](./CERBOS.md#manual-setup-alternative)
> if you would rather not add a dev dependency — it produces the `$2y$` prefix
> natively instead of rewriting a `$2b$` hash.

Copy the output and paste it as the value of `CERBOS_ADMIN_PASSWORD_HASH` in `.env`.

> **Important:** The `CERBOS_ADMIN_PASSWORD` (plaintext) and `CERBOS_ADMIN_PASSWORD_HASH` (hash) must correspond to the same password.

---

## Step 6: Start Everything with Docker Compose

```bash
# Production mode (pre-built server + static admin dashboard)
docker compose --profile prod up --build

# Development mode (hot reload on source changes)
docker compose --profile prod build medusa         # build prod image first (needed once)
docker compose --profile dev build medusa-dev      # build dev image
docker compose --profile dev up                    # start with hot reload
```

> See [DOCKER.md](./DOCKER.md) for detailed dev vs production usage, rebuilding, and troubleshooting.

This starts the following services:


| Service      | Port | Purpose                                      |
| ------------ | ---- | -------------------------------------------- |
| **postgres** | 5432 | PostgreSQL 16 — database for Medusa + Cerbos |
| **redis**    | 6379 | Cache, sessions, field permission cache      |
| **cerbos**   | 3592 | Authorization policy decision point          |
| **medusa**   | 9000 | Cortex Base API server + admin dashboard       |


On first run, the entrypoint (`docker/entrypoint.sh`) automatically:

1. Waits for PostgreSQL to be ready
2. Runs Medusa database migrations
3. Seeds Cerbos policies from TypeScript into the Cerbos database
4. Creates the `super_admin` role with all permissions and assigns it to the emails in `SUPER_ADMIN_EMAILS` (creates the Medusa user if it doesn't exist)

The admin dashboard is available at: **[http://localhost:9000/app](http://localhost:9000/app)**

---

## Verification


| Check           | Command                                      | Expected               |
| --------------- | -------------------------------------------- | ---------------------- |
| Cerbos health   | `curl http://localhost:3592/_cerbos/health`  | `{"status":"SERVING"}` |
| Medusa health   | `curl http://localhost:9000/health`          | `{"status":"ok"}`      |
| Admin dashboard | Open `http://localhost:9000/app`             | Login page             |
| Redis           | `docker exec cortex-base-redis redis-cli ping` | `PONG`                 |


---

## Stopping & Restarting

```bash
# Stop all services
docker compose down

# Stop and delete all data (full reset)
docker compose down -v

# Restart production (no rebuild)
docker compose --profile prod up

# Restart production with rebuild (after code changes)
docker compose --profile prod up --build

# Restart dev mode
docker compose --profile dev up
```

> **Important:** Dev (`--profile dev`) and production (`--profile prod`) share port 9000. Only run one at a time. See [DOCKER.md](./DOCKER.md) for details.

---

## Updating the Dashboard Package

When changes are made to `cortex-core`, rebuild and publish:

```bash
# Build and publish dashboard
cd cortex-core/packages/admin/dashboard
yarn build && npm publish

# Build and publish admin-shared (if changed)
cd ../admin-shared
yarn build && npm publish

# Back in cortex-base — reinstall and clear Vite cache
cd ../../../../cortex-base
pnpm install
rm -rf node_modules/.vite

# Rebuild the Docker image
docker compose --profile prod up --build
```

> **Why clear the Vite cache?** Vite pre-bundles dependencies in `node_modules/.vite/deps/`. This cache persists across builds — stale cached files will be served until the directory is deleted.

---

## Troubleshooting

### `pnpm install` fails with registry errors

The `@medusajs` packages are hosted on a private Verdaccio registry. If `pnpm install` fails with 404 or ECONNREFUSED:

1. Check that the registry is running at the URL in `.npmrc`
2. Ensure the packages have been published (see Step 2)
3. Verify network access to the registry host

### `docker compose up` fails with port conflicts

```bash
# Check what's using the port (Windows)
netstat -ano | findstr :5432
netstat -ano | findstr :6379
netstat -ano | findstr :3592
netstat -ano | findstr :9000
```

Stop any conflicting services before running `docker compose up`.

### Cerbos authentication errors

The password hash doesn't match the plaintext password. Regenerate:

```bash
pnpm exec bcryptjs-cli hash yourPassword 10 | node -e "process.stdin.on('data',d=>{const h=d.toString().trim().replace('\$2b\$','\$2y\$');console.log(Buffer.from(h).toString('base64'))})"
```

Update both `CERBOS_ADMIN_PASSWORD` and `CERBOS_ADMIN_PASSWORD_HASH` in `.env`, then restart:

```bash
docker compose down
docker compose up --build
```

### Medusa migrations fail

Almost always a mismatch between the two halves of the database config. `DATABASE_URL` (what the app uses) must describe the same database as `DB_NAME` / `DB_USER` / `DB_PASSWORD` / `DB_PORT` (what compose uses to create it).

Check what compose actually resolved, rather than reading `.env` and assuming:

**bash / Git Bash / WSL**
```bash
docker compose config | grep -E "POSTGRES_(DB|USER|PASSWORD)|DATABASE_URL"
```

**PowerShell**
```powershell
docker compose config | Select-String -Pattern "POSTGRES_(DB|USER|PASSWORD)|DATABASE_URL"
```

**Command Prompt**
```bat
docker compose config | findstr /R "POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD DATABASE_URL"
```

The credentials there must match your `DATABASE_URL`, differing only in host and port — `postgres:5432` inside the compose network vs `localhost:5433` from the host. A common cause is setting `DB_PASSWORD` but leaving `DATABASE_URL` on an older password, or targeting 5432 from the host when compose published 5433.

---

## Further Reading


| Topic                           | Document                                                               |
| ------------------------------- | ---------------------------------------------------------------------- |
| Cerbos authorization (detailed) | [CERBOS.md](./CERBOS.md)                                               |
| Creating new modules            | [modules/MODULE-CREATION-GUIDE.md](./modules/MODULE-CREATION-GUIDE.md) |
| Roles and permissions           | [permissions/ROLES.md](./permissions/ROLES.md)                         |
| Sidebar configuration           | [SIDEBAR-CONFIG.md](./SIDEBAR-CONFIG.md)                               |
| Docker (dev & prod)             | [DOCKER.md](./DOCKER.md)                                               |
| All documentation               | [INDEX.md](./INDEX.md)                                                 |


