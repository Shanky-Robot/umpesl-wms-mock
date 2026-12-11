# Cortex Documentation

> Cortex System built on MedusaJS

**Last Updated**: 2026-08-27

---

## Shell conventions

The team develops on Windows and Linux, so commands in these docs are labelled
by the shell they run in:

| Label | Shell |
|---|---|
| `bash` | bash, Git Bash, WSL, macOS/Linux terminals |
| `powershell` | Windows PowerShell / PowerShell 7 |
| `bat` | Windows Command Prompt (`cmd.exe`) |

An unlabelled `bash` block that only invokes a cross-platform binary (`docker`,
`pnpm`, `node`, `git`) runs unchanged in all three — the labels matter where the
command uses shell features that differ. The usual culprits:

- **Pipes to text tools.** `grep` → `Select-String` (PowerShell) → `findstr` (cmd).
- **Variables.** `$VAR` / `${VAR:-default}` → `$env:VAR` or `$var` → `%VAR%`.
- **Quoting.** PowerShell expands `$` inside double quotes — single-quote any
  string containing `$2b$`, `$2y$` or similar, or it silently becomes empty.
- **Missing binaries.** `gunzip`, `base64` and `htpasswd` do not exist on
  Windows; run those inside a container instead (`docker run --rm …`), which
  works identically from every shell.

When adding a command that uses any of the above, give all three variants.

---

## Quick Navigation

| I need to... | Go to |
|---|---|
| **Set up the system from scratch** | [Complete Setup Guide](./SETUP.md) |
| Run in dev mode (Docker, hot reload) | [Docker Guide](./DOCKER.md) |
| Run in production (Docker) | [Docker Guide](./DOCKER.md#production-mode) |
| Run or add unit tests | [Unit Testing Guide](./UNIT-TESTING.md) |
| Back up or restore the database | [Database Backups](./DATABASE-BACKUPS.md) |
| **Create a new module (full workflow)** | [Module Creation Guide](./modules/MODULE-CREATION-GUIDE.md) |
| **Plan and build models, services, workflows, and APIs** | [Backend Development Guide](./API-DEVELOPMENT-GUIDE.md) |
| Understand system modification patterns | [Modification Guide](./MODIFICATION-GUIDE.md) |
| Understand the POM module | [POM Module](./POM-MODULE.md) |
| Set up Cerbos authorization | [Cerbos Guide](./CERBOS.md) |
| Create roles and permissions | [Roles](./permissions/ROLES.md) |
| Set per-module approval limits | [Action Limits](./permissions/ACTION_LIMITS.md) |
| Add a new module to permissions | [Adding Modules](./permissions/ADDING_MODULES.md) |
| Invite users and pre-assign roles | [Invitations](./INVITATIONS.md) |
| View audit logs | [Audit Trail](./permissions/AUDIT_TRAIL.md) |
| Configure the admin sidebar | [Sidebar Config](./SIDEBAR-CONFIG.md) |
| **Add a notification for a new module action** | [Notifications](./NOTIFICATIONS.md) |
| **Create a data table / grid page** | [DataGrid Component](./components/DATA-GRID.md) |
| Configure DMS storage (Local / Azure / S3) | [DMS Storage Configuration](./modules/dms/storage-configuration.md) |
| Review the implementation plan | [Implementation Plan](./PLAN.md) |

---

## Table of Contents

### 1. Overview
- [1.1 Main README](./README.md)
- [1.2 Modification Guide](./MODIFICATION-GUIDE.md)
- [1.3 Implementation Plan](./PLAN.md)

### 2. Modules
- [2.0 **Module Creation Guide**](./modules/MODULE-CREATION-GUIDE.md) ← start here for new modules
- [2.1 POM Module Overview](./POM-MODULE.md)
- [2.10 DMS — Storage Configuration](./modules/dms/storage-configuration.md) ← Local / Azure / S3
- [2.2 POM README](./modules/pom/README.md)
- [2.3 Data Models](./modules/pom/data-models.md)
- [2.4 API Reference](./modules/pom/api-reference.md)
- [2.5 Workflows](./modules/pom/workflows.md)
- [2.6 Events](./modules/pom/events.md)
- [2.7 Authorization](./modules/pom/authorization.md)
- [2.8 Integration](./modules/pom/integration.md)
- [2.9 Examples](./modules/pom/examples.md)

### 3. Permissions & Access Control
- [3.0 Permissions Overview](./permissions/INDEX.md)
- [3.1 Roles](./permissions/ROLES.md)
- [3.2 Per-Module Action Limits](./permissions/ACTION_LIMITS.md)
- [3.3 Audit Trail](./permissions/AUDIT_TRAIL.md)
- [3.4 Adding New Modules](./permissions/ADDING_MODULES.md)

### 4. Authorization Engine
- [4.1 Cerbos Setup & Guide](./CERBOS.md)
- [4.2 Field-Level Authorization](./permissions/FIELD-LEVEL-AUTH.md)

### 5. User Management
- [5.1 Invitation System](./INVITATIONS.md)

### 6. Admin UI
- [6.1 Sidebar Configuration](./SIDEBAR-CONFIG.md)
- [6.2 DataGrid Component](./components/DATA-GRID.md) — reusable data table for all listing pages

### 7. Testing
- [7.1 Unit Testing Guide](./UNIT-TESTING.md)
- [7.2 Backend Development Guide](./API-DEVELOPMENT-GUIDE.md) — models, services, workflows, routes, and testing

### 8. Operations
- [8.1 Docker (Dev & Prod)](./DOCKER.md)
- [8.2 Database Backup & Restore](./DATABASE-BACKUPS.md)

---

## Architecture Overview

```
+--------------------------------------------------+
|                  CORTEX                        |
+--------------------------------------------------+
|                                                    |
|  +-------------+  +----------+  +-----------+     |
|  | Purchase    |  | Vendors  |  | Contracts |     |
|  | Orders      |  |          |  |           |     |
|  +------+------+  +----+-----+  +-----+-----+    |
|         |              |              |            |
|         +--------------+--------------+            |
|                        |                           |
|                        v                           |
|              +-----------------+                   |
|              | Authorization   |                   |
|              | (Cerbos DB)     |  ← policies stored|
|              +--------+--------+    in PostgreSQL, |
|                       |             not YAML files |
|            +----------+----------+                 |
|            v                     v                 |
|   +----------------+    +----------------+         |
|   | Roles &        |    | Audit Trail    |         |
|   | Action Limits  |    | (DB + Cerbos)  |         |
|   +----------------+    +----------------+         |
|                                                    |
+--------------------------------------------------+
```

---

## Key Concepts

| Concept | Description | Docs |
|---|---|---|
| **Module Policy** | TypeScript declaration owning all authorization for a module | [Module Creation Guide](./modules/MODULE-CREATION-GUIDE.md) |
| **Roles** | Collections of permissions assigned to users | [Roles](./permissions/ROLES.md) |
| **Per-Module Action Limits** | Different limits for each action on each module | [Action Limits](./permissions/ACTION_LIMITS.md) |
| **Conditions** | Rules like "same department only" or "not own items" | [Action Limits](./permissions/ACTION_LIMITS.md#conditions) |
| **Delegation** | Temporary authority transfer during absence | [Roles](./permissions/ROLES.md#delegation) |
| **Field Permissions** | Per-field view/edit/mask based on sensitivity | [Field-Level Auth](./permissions/FIELD-LEVEL-AUTH.md) |
| **Audit Trail** | Complete log of all permission checks | [Audit Trail](./permissions/AUDIT_TRAIL.md) |
| **Cerbos** | Policy engine — policies stored in PostgreSQL, not YAML | [Cerbos Guide](./CERBOS.md) |
| **Sidebar Config** | Show/hide/reorder admin sidebar modules | [Sidebar Config](./SIDEBAR-CONFIG.md) |

---

## Related Documentation

- [CLAUDE.md](../CLAUDE.md) — Project-specific development instructions
