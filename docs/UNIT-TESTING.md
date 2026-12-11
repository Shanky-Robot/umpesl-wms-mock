# Unit Testing Guide

> How to run, write, and add unit tests to Cortex.

**Last Updated**: 2026-03-16

---

## Running Tests

### Via Docker Compose (primary method)

The `test-runner` service runs unit tests in an isolated container. No database, Redis, or Cerbos required.

```bash
# Run ALL unit tests
docker compose run --rm test-runner

# Run tests matching a file name or pattern
docker compose run --rm test-runner rbac
docker compose run --rm test-runner audit-middleware
docker compose run --rm test-runner logger

# Verbose output (shows individual test names)
docker compose run --rm test-runner rbac --verbose
```

The pattern argument is passed as `--testPathPattern` to Jest, so any substring of a test file path works.

**First time only** — build the test image:

```bash
docker compose build test-runner
```

You only need to rebuild if you add new npm dependencies. Source files are volume-mounted, so new/edited test files are picked up immediately.

### Via pnpm (local, no Docker)

```bash
# Run all unit tests
pnpm test:unit

# Run with a pattern (append -- --testPathPattern <pattern>)
pnpm test:unit -- --testPathPattern rbac
```

Requires Node.js 20+ and `pnpm install` to have been run.

---

## Test File Conventions

### Naming

All unit test files must match the pattern:

```
**/src/**/__tests__/**/*.unit.spec.ts
```

This is configured in [jest.config.js](../jest.config.js) under the `TEST_TYPE=unit` branch.

### Where to place test files

| What you're testing | Place the file in |
|---|---|
| Top-level / cross-cutting (e.g., RBAC acceptance) | `src/__tests__/` |
| A specific library utility | `src/lib/__tests__/` |
| A specific module's logic | `src/modules/<name>/__tests__/` |

### Existing tests

| File | Tests | Description |
|---|---|---|
| `src/__tests__/rbac-acceptance.unit.spec.ts` | 159 | RBAC acceptance criteria from spec doc |
| `src/lib/__tests__/audit-middleware.unit.spec.ts` | — | Audit middleware logic |
| `src/lib/__tests__/audit-sanitizer.unit.spec.ts` | — | Sensitive field sanitization |
| `src/lib/__tests__/logger.unit.spec.ts` | — | Logger configuration |
| `src/lib/__tests__/request-id-middleware.unit.spec.ts` | — | Request ID generation |
| `src/lib/__tests__/request-logging-middleware.unit.spec.ts` | — | Request logging |

---

## Adding a New Unit Test

### Step 1: Create the file

Create a `.unit.spec.ts` file in the appropriate `__tests__/` directory:

**bash / Git Bash / WSL**
```bash
touch src/modules/ir/__tests__/ir-validation.unit.spec.ts
touch src/lib/__tests__/my-utility.unit.spec.ts
```

**PowerShell**
```powershell
New-Item -ItemType File src/modules/ir/__tests__/ir-validation.unit.spec.ts
New-Item -ItemType File src/lib/__tests__/my-utility.unit.spec.ts
```

**Command Prompt**
```bat
type nul > src\modules\ir\__tests__\ir-validation.unit.spec.ts
type nul > src\lib\__tests__\my-utility.unit.spec.ts
```

> `ir` and `my-utility` are placeholders — substitute your own module. Create the
> `__tests__` directory first if it does not exist (`mkdir -p` / `New-Item -ItemType Directory -Force`).

### Step 2: Write the test

```typescript
// src/modules/ir/__tests__/ir-validation.unit.spec.ts

describe("Invoice Reconciliation — Validation", () => {
  it("rejects invoices with amount exceeding PO value", () => {
    const poValue = 100_000
    const invoiceAmount = 150_000
    expect(invoiceAmount > poValue).toBe(true)
  })

  it("accepts invoices within tolerance", () => {
    const poValue = 100_000
    const invoiceAmount = 100_000
    expect(invoiceAmount <= poValue).toBe(true)
  })
})
```

### Step 3: Run it

```bash
# Docker — run only your new test
docker compose run --rm test-runner ir-validation

# Local
pnpm test:unit -- --testPathPattern ir-validation
```

No configuration changes needed. Jest auto-discovers any file matching `*.unit.spec.ts`.

---

## Test Design Guidelines

### Unit tests should NOT require external services

Unit tests run without database, Redis, or Cerbos. If your test needs to verify authorization logic, simulate it locally (see `rbac-acceptance.unit.spec.ts` for an example of how role/permission evaluation is simulated without a live Cerbos instance).

### Use integration tests for external dependencies

If you need to test against real services (database queries, Cerbos policy evaluation, API endpoints), use integration tests instead:

```bash
# Integration tests (require running services)
pnpm test:integration:http
pnpm test:integration:modules
```

Integration test files go in `integration-tests/` (HTTP) or `src/modules/<name>/__tests__/` (module, without the `.unit.` suffix).

### What to test at the unit level

- Permission/role logic and expected access matrices
- Field visibility rules per role
- Middleware route-to-resource mapping
- Validation logic (Zod schemas, business rules)
- Utility functions (sanitizers, formatters, parsers)
- Workflow step logic (isolated from Medusa runtime)

---

## Infrastructure Details

### jest.config.js

The Jest config uses `@swc/jest` for fast TypeScript transpilation. The test type is selected via the `TEST_TYPE` environment variable:

| `TEST_TYPE` | Pattern | Use |
|---|---|---|
| `unit` | `**/src/**/__tests__/**/*.unit.spec.[jt]s` | Unit tests (no external services) |
| `integration:http` | `**/integration-tests/http/*.spec.[jt]s` | HTTP API integration tests |
| `integration:modules` | `**/src/modules/*/__tests__/**/*.[jt]s` | Module integration tests |

### Dockerfile.test

A lightweight Node-only image that installs dependencies and runs Jest. Source code is volume-mounted at runtime so you don't need to rebuild after editing tests.

### docker-compose.yml — test-runner service

- Uses the `test` profile (won't start with `docker compose up`)
- Source, jest config, and tsconfig are mounted read-only
- Container is removed after each run (`--rm`)
- Accepts a test pattern as a positional argument

---

## Troubleshooting

### "Cannot find module" errors

Make sure your import paths are correct. Unit tests use the same `tsconfig.json` as the main project. Relative imports from `src/__tests__/` to `src/modules/` use `../modules/...`.

### Tests pass locally but fail in Docker

Check if you added a new dependency. If so, rebuild the test image:

```bash
docker compose build test-runner
```

### Docker test runner shows stale results

Source files are volume-mounted, so changes should be immediate. If you see stale behaviour, try:

```bash
docker compose down --volumes --remove-orphans
docker compose build test-runner
```
