# Running Mimir Locally

A step-by-step guide to run **Mimir** (the AI project-management feature) end to end and
see its output — FRD ingestion → AI decomposition → review → commit to ClickUp.

> **New here?** Read [`src/modules/mimir/MIMIR.md`](src/modules/mimir/MIMIR.md) for what
> Mimir does, and [`../mimir-plugin/IMPLEMENTATION.md`](../mimir-plugin/IMPLEMENTATION.md)
> for how it was split into the `@medusajs/mimir` plugin.

---

## 1. How the pieces fit together

Mimir is a **Medusa plugin** (`@medusajs/mimir`) that runs inside the cortex-base app. It
cannot do anything without **Nerve**, the AI server that indexes documents and runs the
decomposition/assignment agents.

```
Postgres ─┐
Redis    ─┤   Docker containers (the infrastructure)
Cerbos   ─┤
Nerve  ──┘   ← needs ANTHROPIC + OPENAI + SUPABASE keys to work
      │
  Medusa (the app) ── loads the Mimir plugin, serves the admin UI at :9000/app
```

**Recommended layout:** run the **infrastructure in Docker** and **Medusa on your host**
(`pnpm dev`). Host-run is the reliable way to load the plugin — see the
[Docker-only caveat](#appendix-why-not-the-full-docker-dev-container) at the end.

---

## 2. Prerequisites (one-time)

### 2a. Tools
- **Docker Desktop** installed and running.
- **Node 20**, then enable pnpm once: `corepack enable`.
- Access to the private **Verdaccio** registry (already set up if you've been developing here).

### 2b. Environment variables — `cortex-base/.env`
Copy the template if needed: `cp .env.template .env`. Then set the following. The **AI keys
are mandatory** — ingestion and decomposition both call Nerve, and Nerve needs them:

| Variable | Why |
|---|---|
| `DATABASE_URL=postgres://postgres:Prism12345@localhost:5432/prism` | Host Medusa reaches the Docker Postgres over `localhost`. Match `DB_*` in your `.env`. |
| `NERVE_URL=http://localhost:4111` | Host Medusa reaches the Docker Nerve container. |
| `ANTHROPIC_API_KEY=sk-ant-...` | Nerve summarizes the FRD; Mimir's decomposer/assigner agents run on it. **Required.** |
| `OPENAI_API_KEY=sk-...` | Nerve builds vector embeddings during ingestion. **Required.** |
| `SUPABASE_URL=` / `SUPABASE_ANON_KEY=` | Nerve's vector/RAG store. **Required for ingestion.** |
| `SEED_SUPER_ADMIN=true` | Creates your admin login (default `mark@cidroy.com` / `ChangeMe123!`). |
| `CLICKUP_API_TOKEN=` / `CLICKUP_TARGET_LIST_ID=` | **Only** for the final "Commit to ClickUp" step — skip for a first run. |

> A **paste** FRD needs no Google/Confluence/ClickUp credentials — it's the easiest first
> test. The three Nerve AI keys are still required regardless of source.

### 2c. Build & link the packages (Nerve + the Mimir plugin)
The Mimir plugin isn't published to Verdaccio — it's linked locally with
[yalc](https://github.com/wclr/yalc). And the plugin now depends on two new helpers in the
Nerve client (`ingestNerveBase64` / `deleteNerveDocument`), so Nerve must be rebuilt and
linked **first**. Run these in order — each feeds the next:

```bash
# 1. Build & publish the updated Nerve client to your local yalc store
cd cortex-core/packages/modules/nerve
yarn build
npx yalc publish

# 2. Build the Mimir plugin AGAINST that Nerve, then publish it to yalc
cd ../../../../mimir-plugin
npx yalc add @medusajs/nerve      # so the plugin compiles with the new helpers
npm install
npm run build                     # medusa plugin:build → .medusa/server
npx medusa plugin:publish

# 3. Link BOTH into cortex-base
cd ../cortex-base
npx yalc add @medusajs/nerve      # runtime app gets the new helpers
npx medusa plugin:add @medusajs/mimir
pnpm install
```

**Why all three:** the plugin *calls* the new Nerve helpers, so it must be **built** with the
new Nerve (step 2) and the **running app** must also have it (step 3), or the import is
undefined and ingestion throws.

> **Alternative for the Docker dev container:** `nerve` is now in the
> `scripts/yalc-push-all.sh` package map, so `./scripts/yalc-push-all.sh nerve` rebuilds it
> and copies it into `.yalc/` for the container's startup overlay. That path refreshes the
> **module** (Nerve) but not the **plugin** (Mimir) — see the appendix.

---

## 3. Start the stack

### 3a. Start the infrastructure in Docker
From `cortex-base`:
```bash
docker compose --profile dev up -d postgres redis cerbos mailhog nerve
```
This starts only the supporting services (not the Docker Medusa). Confirm they're healthy —
**Nerve is the most common failure point:**
```bash
docker compose ps                 # everything should read "healthy"
curl http://localhost:4111/       # Nerve should reply (any response = up)
docker compose logs -f nerve      # watch for missing-key / model errors
```

### 3b. Run Medusa on your host
```bash
pnpm exec medusa db:migrate       # apply migrations (Mimir tables already exist → no-op expected)
pnpm cerbos:seed                  # push authorization policies into Cerbos
pnpm dev                          # start Medusa + admin dashboard (hot reload)
```
When the server is listening, open the admin dashboard at **http://localhost:9000/app**.

---

## 4. See Mimir work (admin UI)

1. **Log in** at `http://localhost:9000/app` (`mark@cidroy.com` / `ChangeMe123!` by default).
2. In the sidebar, open the **Mimir** group. First add a person:
   **Mimir → Developers → Add Developer** (name, email, a ClickUp user id, bands) → **Create**.
3. **Mimir → FRDs → Ingest FRD.** Choose source **Paste** and paste something like:
   ```
   # Payment Gateway
   Users must be able to add a card, view saved cards, and check out.
   Admins need a refunds dashboard.
   ```
   Select the PM you created, put any value in **Target Folder ID**, then **Ingest FRD**.
4. You land on the **FRD detail page**. Nerve indexes + summarizes the document, then Mimir
   **auto-decomposes** it. Wait a few seconds and hit the refresh icon — the
   **decomposition tree** (Module → Feature → Subtask, with story points, priorities, and AI
   assignee suggestions) appears. **That's the core output.**
5. **Re-decompose** (optionally toggle "High complexity") to generate a new version.
   **Commit to ClickUp** only works if you set the ClickUp keys in step 2b.

### Command-line alternative
```bash
curl -X POST http://localhost:9000/admin/mimir/frd \
  -H "Content-Type: application/json" \
  -d '{"source_type":"paste","content":"# Payment Gateway\nUsers add cards and check out.","pm_developer_id":"<dev id>","target_folder_id":"test-folder"}'
```

---

## 5. Troubleshooting

| Symptom | Cause & fix |
|---|---|
| Ingest **502** / "did not return valid JSON" | Nerve can't reach its AI provider. Check `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `SUPABASE_*`; read `docker compose logs nerve`. |
| Ingest **422** "empty content" | The source produced no text — paste a longer document. |
| **No "Mimir" group in the sidebar** | Plugin not linked (step 2c) or you lack the Cerbos permission — log in as the super admin. |
| **Decomposition never appears** | Auto-decompose failed. Check the `pnpm dev` terminal for `[mimir-frd-decompose-trigger]`, fix Nerve, then click **Decompose** on the detail page to retry. |
| Boot error **cannot find `@medusajs/mimir`** | Step 2c wasn't completed (`plugin:add` + `pnpm install`). |
| Boot error **`ingestNerveBase64 is not a function`** | The running app has an old Nerve. Re-run step 2c#1 and #3, then `pnpm install`. |
| Cerbos **403 / access denied** | Run `pnpm cerbos:seed`; confirm you're the super admin. |

---

## 6. Reset (start clean)

```bash
docker compose down            # stop services (keeps data)
docker compose down -v         # stop AND wipe all data volumes (full reset)
```
After a full reset, the next `pnpm dev` re-runs migrations and re-seeds Cerbos + the super admin.

---

## Appendix — why not the full Docker dev container?

`docker compose --profile dev up` also starts a `medusa-dev` container. Today it **cannot
load the Mimir plugin**:

- Its `node_modules` is built from the Docker image, which installs from Verdaccio — and
  Mimir isn't published there (it's yalc-only).
- Its startup **yalc overlay only applies packages that build to `dist/`** (modules like
  Nerve). Plugins build to `.medusa/server`, which the overlay skips.

So Nerve *can* be refreshed in the container (`./scripts/yalc-push-all.sh nerve` →
`docker compose --profile dev restart medusa-dev`), but Mimir cannot — run Medusa on the
**host** for Mimir. To close this gap later, either publish `@medusajs/mimir` to Verdaccio,
or extend the dev container's overlay (in `docker-compose.yml`, the `medusa-dev` `command`)
to also copy `.medusa/server` plugin packages.
