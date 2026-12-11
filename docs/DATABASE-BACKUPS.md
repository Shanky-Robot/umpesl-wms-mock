# Database Backup & Restore Guide

> Automated PostgreSQL backups for Cortex

> ### ⚠️ Read before running any command here
>
> **The examples below say `medusa-poc`. That is a stale compose fallback, not
> this project's database** — which is `medusa-v2`. Substitute your real
> `DB_NAME` in every command, or they will fail (or worse, on a restore, target
> the wrong database).
>
> Two things to confirm first, especially against a deployed host:
>
> ```bash
> # bash / Git Bash / WSL
> docker compose config | grep POSTGRES_DB     # the database name in play
> docker volume ls | grep postgres             # the volume backing it
> ```
>
> ```powershell
> # PowerShell
> docker compose config | Select-String POSTGRES_DB
> docker volume ls | Select-String postgres
> ```
>
> ```bat
> :: Command Prompt
> docker compose config | findstr POSTGRES_DB
> docker volume ls | findstr postgres
> ```
>
> **The production volume is `cortex_postgres16_data`, not `postgres_data`.** A
> deploy script that assumed the local name once removed the live volume and
> took the production database with it. Restores are destructive — verify the
> target before, not after.

---

## Overview

The `db-backup` service runs inside Docker Compose and automatically creates compressed PostgreSQL dumps on a schedule. Backups include both the `public` schema (Medusa data) and the `cerbos` schema (authorization policies).

**Defaults:**
- Schedule: every 6 hours (00:00, 06:00, 12:00, 18:00 IST)
- Retention: 7 daily, 4 weekly, 6 monthly
- Format: gzipped SQL (`.sql.gz`)
- Location: `./backups/` on the host

---

## How It Works

The `db-backup` service uses [`prodrigestivill/postgres-backup-local`](https://github.com/prodrigestivill/docker-postgres-backup-local), which:

1. Connects to the `postgres` container using internal Docker networking
2. Runs `pg_dump` on the configured schedule (cron syntax)
3. Compresses the output with gzip
4. Writes to `/backups` inside the container, which is bind-mounted to `./backups/` on the host
5. Rotates old backups based on retention settings

### Backup Directory Structure

```
backups/
├── daily/
│   ├── medusa-poc-20260313-000000.sql.gz
│   ├── medusa-poc-20260313-060000.sql.gz
│   ├── medusa-poc-20260313-120000.sql.gz
│   └── medusa-poc-20260313-180000.sql.gz
├── weekly/
│   └── medusa-poc-20260310-000000.sql.gz
├── monthly/
│   └── medusa-poc-20260301-000000.sql.gz
└── last/
    └── medusa-poc-latest.sql.gz
```

- **daily/** — kept for 7 days
- **weekly/** — kept for 4 weeks (oldest daily backup of each week)
- **monthly/** — kept for 6 months (oldest weekly backup of each month)
- **last/** — always contains the most recent backup

---

## Configuration

All settings are configurable via environment variables in `.env` or directly in `docker-compose.yml`.

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_NAME` | `medusa-poc` (fallback only) | Database name to back up. **Set this** — the compose fallbacks are stale and inconsistent (`medusa-poc` in some services, `prism` in others); the database this project actually uses is `medusa-v2`. |
| `DB_USER` | `postgres` | PostgreSQL user |
| `DB_PASSWORD` | `postgres` | PostgreSQL password |
| `BACKUP_SCHEDULE` | `0 */6 * * *` | Cron schedule (set via `SCHEDULE` in compose) |
| `BACKUP_KEEP_DAYS` | `7` | Days to retain daily backups |
| `BACKUP_KEEP_WEEKS` | `4` | Weeks to retain weekly backups |
| `BACKUP_KEEP_MONTHS` | `6` | Months to retain monthly backups |
| `TZ` | `Asia/Kolkata` | Timezone for the backup schedule |

### Common Schedule Examples

| Schedule | Cron Expression |
|----------|----------------|
| Every 6 hours (default) | `0 */6 * * *` |
| Every hour | `0 * * * *` |
| Once daily at midnight | `0 0 * * *` |
| Twice daily (6 AM, 6 PM) | `0 6,18 * * *` |
| Every 15 minutes (testing) | `*/15 * * * *` |

To change the schedule, update `SCHEDULE` in the `db-backup` service in `docker-compose.yml`:

```yaml
SCHEDULE: "0 0 * * *"   # once daily at midnight IST
```

---

## Manual Operations

### Trigger an Immediate Backup

```bash
docker compose exec db-backup /backup.sh
```

This creates a backup immediately without waiting for the next scheduled run.

### Check Backup Service Status

```bash
# View backup container logs
docker compose logs db-backup

# Check if the service is healthy
docker compose ps db-backup

# List existing backups
ls -lhR backups/
```

### Verify a Backup File

```bash
# Check the file is not empty and is valid gzip
gunzip -t backups/last/medusa-poc-latest.sql.gz

# Preview the SQL contents (first 50 lines)
gunzip -c backups/last/medusa-poc-latest.sql.gz | head -50
```

---

## Restore Procedures

### Restore to the Running Docker Postgres

This replaces the current database contents with the backup.

**bash / Git Bash / WSL**
```bash
DB=medusa-v2                                     # your real DB_NAME
docker compose stop medusa                       # 1. prevent writes

gunzip -c "backups/last/$DB-latest.sql.gz" \
  | docker compose exec -T postgres psql -U postgres -d "$DB"    # 2. restore

docker compose start medusa                      # 3. bring it back
```

**PowerShell** — there is no `gunzip`, so decompress via .NET and pipe plain SQL:
```powershell
$db = "medusa-v2"
docker compose stop medusa

$in  = [IO.File]::OpenRead("backups/last/$db-latest.sql.gz")
$gz  = New-Object IO.Compression.GzipStream($in, [IO.Compression.CompressionMode]::Decompress)
$rdr = New-Object IO.StreamReader($gz)
$rdr.ReadToEnd() | docker compose exec -T postgres psql -U postgres -d $db
$rdr.Close(); $in.Close()

docker compose start medusa
```

**Command Prompt** — no gzip either, so decompress inside the container. `./backups`
is bind-mounted to `/backups`, so the archive is already visible there:
```bat
set DB=medusa-v2
docker compose stop medusa
docker compose exec -T postgres sh -c "gunzip -c /backups/last/%DB%-latest.sql.gz | psql -U postgres -d %DB%"
docker compose start medusa
```

### Restore a Specific Backup

```bash
# Pick a specific backup file
gunzip -c backups/daily/medusa-poc-20260313-060000.sql.gz | \
  docker compose exec -T postgres psql -U postgres -d medusa-poc
```

### Restore to a Fresh Database

If you need to restore into a clean database (e.g., after `docker compose down -v`):

```bash
# 1. Start only postgres
docker compose up -d postgres

# 2. Wait for it to be ready
docker compose exec postgres pg_isready -U postgres

# 3. Create the cerbos schema (normally done by init script on first run,
#    but the backup's --clean flag may have dropped it)
docker compose exec -T postgres psql -U postgres -d medusa-poc \
  -c "CREATE SCHEMA IF NOT EXISTS cerbos;"

# 4. Restore the backup
gunzip -c backups/daily/medusa-poc-20260313-060000.sql.gz | \
  docker compose exec -T postgres psql -U postgres -d medusa-poc

# 5. Start all services
docker compose up -d
```

### Restore to a Local (Non-Docker) PostgreSQL

```bash
# Restore to a local postgres instance
gunzip -c backups/daily/medusa-poc-20260313-060000.sql.gz | \
  psql -U postgres -h localhost -d medusa-poc
```

### Restore Only the Cerbos Schema

If you only need to restore authorization policies:

```bash
# Extract only cerbos schema statements and restore
gunzip -c backups/last/medusa-poc-latest.sql.gz | \
  grep -A 99999 'SET search_path = cerbos' | \
  docker compose exec -T postgres psql -U postgres -d medusa-poc
```

> **Note:** For a clean Cerbos restore, it's often easier to just re-run `npm run cerbos:seed` since policies are defined in TypeScript.

---

## Manual Backup (Without the Backup Service)

If the `db-backup` service is not running, you can create backups manually:

### From Docker

```bash
# Full database dump (both schemas)
docker compose exec postgres pg_dump -U postgres \
  --schema=public --schema=cerbos \
  --no-owner --clean --if-exists \
  medusa-poc | gzip > backup_$(date +%Y%m%d_%H%M%S).sql.gz
```

### From Host (Local PostgreSQL)

```bash
# Full database dump
pg_dump -U postgres -h localhost -d medusa-poc \
  --schema=public --schema=cerbos \
  --no-owner --clean --if-exists | gzip > backup_$(date +%Y%m%d_%H%M%S).sql.gz
```

### Windows PowerShell

```powershell
# Full database dump (adjust credentials as needed)
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
docker compose exec postgres pg_dump -U postgres `
  --schema=public --schema=cerbos `
  --no-owner --clean --if-exists `
  medusa-poc | Set-Content -Path "backup_$timestamp.sql" -Encoding UTF8
```

---

## Disaster Recovery Checklist

If something goes wrong, follow these steps in order:

1. **Don't panic** — backups run every 6 hours, so maximum data loss is 6 hours
2. **Stop Medusa** — `docker compose stop medusa` to prevent further writes
3. **Identify the right backup** — `ls -lh backups/daily/` to see available snapshots
4. **Verify the backup** — `gunzip -t backups/daily/<file>.sql.gz`
5. **Restore** — follow the restore procedure above
6. **Re-seed Cerbos** — `npm run cerbos:seed` (policies are in TypeScript, always reproducible)
7. **Re-seed super admin** — `npm run seed:super-admin` (if user records were affected)
8. **Restart all services** — `docker compose up -d`
9. **Verify** — check the admin dashboard loads and data is intact

---

## Monitoring

### Check Last Backup Time

```bash
# Show the timestamp of the most recent backup
ls -lt backups/last/
```

### Health Check

The backup service exposes an HTTP health endpoint on port 8080 (internal only). Docker uses this to report service health:

```bash
docker compose ps db-backup
# STATUS should show "healthy"
```

### Disk Usage

Monitor backup directory size to avoid filling the disk:

```bash
du -sh backups/
du -sh backups/daily/ backups/weekly/ backups/monthly/
```

With default retention (7 daily + 4 weekly + 6 monthly = ~17 files), a typical Cortex database backup set stays under 500 MB. Adjust `BACKUP_KEEP_*` values if disk space is constrained.

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| No backups appearing in `./backups/` | Check logs: `docker compose logs db-backup`. Verify postgres is healthy. |
| Backup file is 0 bytes | Check `POSTGRES_PASSWORD` matches between postgres and db-backup services. |
| Restore fails with "role does not exist" | Add `--no-owner` to the restore command (already included in automated backups). |
| Restore fails with "schema does not exist" | Run `CREATE SCHEMA IF NOT EXISTS cerbos;` before restoring. |
| Permission denied on `./backups/` | Ensure the directory exists and is writable: `mkdir -p backups && chmod 777 backups`. |
| Backups not rotating | Check `BACKUP_KEEP_DAYS`, `BACKUP_KEEP_WEEKS`, `BACKUP_KEEP_MONTHS` are set correctly. |
| Wrong timezone on backup filenames | Set `TZ=Asia/Kolkata` in the db-backup environment. |
