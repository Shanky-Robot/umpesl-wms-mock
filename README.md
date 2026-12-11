# Cortex Base

Material Organization System built on MedusaJS v2 with Cerbos authorization.

## Quick Start

See [docs/SETUP.md](docs/SETUP.md) for the full setup guide.

```bash
# Prerequisites: Node.js 20+, Docker Desktop, Git, corepack enabled
corepack enable

# 1. Build the forked dashboard (cortex-core) and publish to private registry
cd ../cortex-core
yarn install
cd packages/admin/dashboard && yarn build && npm publish
cd ../admin-shared && yarn build && npm publish

# 2. Set up Cortex Base
cd ../../../cortex-base
pnpm install

# 3. Configure environment
cp .env.template .env
# Edit .env — fill in DATABASE_URL, secrets, and CERBOS_ADMIN_PASSWORD_HASH

# 4. Start everything
docker compose --profile prod up --build    # production
docker compose --profile dev up             # development (hot reload)
```

Admin dashboard: **http://localhost:9000/app**

## Documentation

See [docs/INDEX.md](docs/INDEX.md) for the full documentation index.

| Topic | Link |
|-------|------|
| Setup guide | [docs/SETUP.md](docs/SETUP.md) |
| Docker (dev & prod) | [docs/DOCKER.md](docs/DOCKER.md) |
| Module creation | [docs/modules/MODULE-CREATION-GUIDE.md](docs/modules/MODULE-CREATION-GUIDE.md) |
| Cerbos authorization | [docs/CERBOS.md](docs/CERBOS.md) |
| Roles & permissions | [docs/permissions/ROLES.md](docs/permissions/ROLES.md) |
| Sidebar configuration | [docs/SIDEBAR-CONFIG.md](docs/SIDEBAR-CONFIG.md) |

## Technology Stack

- **Backend**: MedusaJS v2
- **Authorization**: Cerbos (DB-backed policies)
- **Database**: PostgreSQL 16
- **Cache**: Redis 7
- **Language**: TypeScript
- **Admin UI**: React (forked MedusaJS dashboard)
