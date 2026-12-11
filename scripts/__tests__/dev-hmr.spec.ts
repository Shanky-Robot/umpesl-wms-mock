import { describe, expect, it } from "vitest"
import { execa } from "execa"
import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parse as parseYaml } from "yaml"

/**
 * Gating spec for the `pnpm dev` fast-path wiring. Five asserts (per the plan):
 *
 *   a. `docker compose -f docker-compose.yml -f compose.dev.override.yml config --quiet`
 *      exits 0 — proves the merged compose is structurally valid.
 *   b. The override file declares the dashboard dist bind-mount, the Vite HMR
 *      port (24678), and `CHOKIDAR_USEPOLLING=true`.
 *   c. `medusa-config.ts`'s `admin.vite` function carries `usePolling: true` +
 *      `hmr.port: 24678` behind both `MEDUSA_DEV_HMR === '1'` AND
 *      `NODE_ENV !== 'production'` gates. Verified via a regex content-check
 *      against the source file (less brittle than booting Medusa to evaluate it).
 *   d. `bash scripts/dev-hmr.sh --dry-run` exits 0 and stdout contains both
 *      "dashboard watch" and "docker compose" tokens.
 *   e. `package.json` has a `scripts.dev` entry.
 *   f. `medusa-config.ts` contains a `function viteHmrBumpPlugin` declaration
 *      AND wires it via `viteHmrBumpPlugin()` AND references the `.hmr-bump`
 *      sentinel AND calls `server.restart(true)` AND broadcasts the
 *      `full-reload` HMR signal AND watches the sentinel via `fs.watchFile`
 *      (the only watcher path that survives Vite's chokidar node_modules
 *      exclude per vitejs/vite #8619) AND uses `server.ws.clients` +
 *      `server.ws.on("connection", …)` to wait for browser reconnect
 *      before broadcasting (otherwise the post-restart message goes to
 *      zero clients and the page stays on the previous version).
 *      Source-grep based for the same reason as (c) — Vite-config
 *      invocation is too heavy to evaluate under a unit-test harness.
 *   g. `medusa-config.ts` contains a `function externalVirtualMedusa`
 *      declaration that registers an esbuild plugin marking
 *      `virtual:medusa/*` imports as external during Vite's dep
 *      pre-bundling. Required because cortex-base's pnpm-resolved
 *      `@medusajs/admin-shared` lacks `AUTH_PROVIDER_VIRTUAL_MODULE` in
 *      its `VIRTUAL_MODULES` exclude list, so esbuild crashes the
 *      dashboard pre-bundle without externalization.
 */

const PROJECT_ROOT = resolve(__dirname, "..", "..")
const COMPOSE_FILE = "docker-compose.yml"
const OVERRIDE_FILE = "compose.dev.override.yml"

describe("pnpm dev fast path — compose + medusa-config + dev-hmr.sh", () => {
  it("(a) docker compose config --quiet succeeds for the merged stack", async () => {
    const { exitCode } = await execa(
      "docker",
      [
        "compose",
        "-f",
        COMPOSE_FILE,
        "-f",
        OVERRIDE_FILE,
        "config",
        "--quiet",
      ],
      { cwd: PROJECT_ROOT, reject: false }
    )
    expect(exitCode).toBe(0)
  })

  it("(b) override declares dashboard bind-mount, HMR port, and polling env", () => {
    const raw = readFileSync(join(PROJECT_ROOT, OVERRIDE_FILE), "utf8")
    const doc = parseYaml(raw) as {
      services: {
        "medusa-dev": {
          volumes: string[]
          ports: string[]
          environment: Record<string, string>
        }
      }
    }
    const svc = doc.services["medusa-dev"]

    const bindMountMatch = svc.volumes.some((v) =>
      /packages\/admin\/dashboard\/dist:\/app\/node_modules\/@medusajs\/dashboard\/dist/.test(
        v
      )
    )
    expect(bindMountMatch).toBe(true)

    const hmrPortMatch = svc.ports.some((p) => /:24678(\b|"$)/.test(p))
    expect(hmrPortMatch).toBe(true)

    expect(String(svc.environment.CHOKIDAR_USEPOLLING)).toBe("true")
  })

  it("(c) medusa-config.ts admin.vite override sets polling + HMR port pin behind MEDUSA_DEV_HMR gate", () => {
    const cfg = readFileSync(join(PROJECT_ROOT, "medusa-config.ts"), "utf8")
    expect(cfg).toMatch(/usePolling:\s*true/)
    expect(cfg).toMatch(/port:\s*24678/)
    expect(cfg).toMatch(/clientPort:\s*24678/)
    expect(cfg).toMatch(/process\.env\.MEDUSA_DEV_HMR\s*===\s*['"]1['"]/)
    expect(cfg).toMatch(/process\.env\.NODE_ENV\s*!==\s*['"]production['"]/)
  })

  it("(d) bash scripts/dev-hmr.sh --dry-run prints the plan and exits 0", async () => {
    const { exitCode, stdout } = await execa(
      "bash",
      ["scripts/dev-hmr.sh", "--dry-run"],
      { cwd: PROJECT_ROOT, reject: false }
    )
    expect(exitCode).toBe(0)
    expect(stdout).toMatch(/dashboard watch/i)
    expect(stdout).toMatch(/docker compose/i)
  })

  it("(e) package.json has a scripts.dev entry", () => {
    const pkg = JSON.parse(
      readFileSync(join(PROJECT_ROOT, "package.json"), "utf8")
    ) as { scripts: Record<string, string> }
    expect(pkg.scripts.dev).toBeTruthy()
  })

  it("(f) medusa-config.ts admin.vite registers viteHmrBumpPlugin under the MEDUSA_DEV_HMR gate", () => {
    const cfg = readFileSync(join(PROJECT_ROOT, "medusa-config.ts"), "utf8")
    expect(cfg).toMatch(/function\s+viteHmrBumpPlugin\s*\(/)
    expect(cfg).toMatch(/viteHmrBumpPlugin\s*\(\s*\)/)
    expect(cfg).toMatch(/\.hmr-bump/)
    expect(cfg).toMatch(/\.restart\s*\(\s*true\s*\)/)
    expect(cfg).toMatch(/\.ws\.send\s*\(\s*\{\s*type:\s*['"]full-reload['"]/)
    expect(cfg).toMatch(/watchFile\s*\(/)
    // Reconnect-aware full-reload: the plugin MUST wait for at least one
    // client to reconnect after `server.restart(true)` before broadcasting,
    // otherwise the message goes to zero clients and is silently dropped.
    expect(cfg).toMatch(/\.ws\.clients/)
    expect(cfg).toMatch(/\.ws\.on\s*\(\s*['"]connection['"]/)
    // Module-scope listener dedup: configureServer is called per Vite
    // restart, so without a guard the plugin would stack up parallel
    // `fs.watchFile` listeners that each call `restart` on every bump.
    expect(cfg).toMatch(/VITE_HMR_BUMP_WATCHED/)
    expect(cfg).toMatch(/VITE_HMR_BUMP_RESTARTING/)
    expect(cfg).toMatch(/VITE_HMR_BUMP_CURRENT_SERVER/)
    // Pre-restart deps cache wipe: Vite computes `browserHash` from dep
    // identity + lockfile, not content. Without wiping `.vite/deps/`
    // before restart, the chunk URLs keep the same `?v=<hash>` and the
    // browser uses cached chunks — even though the new pre-bundle has
    // landed under new chunk file names.
    expect(cfg).toMatch(/rmSync/)
    expect(cfg).toMatch(/\.vite\/deps/)
  })

  it("(g) medusa-config.ts admin.vite registers externalVirtualMedusa esbuild plugin under the MEDUSA_DEV_HMR gate", () => {
    const cfg = readFileSync(join(PROJECT_ROOT, "medusa-config.ts"), "utf8")
    expect(cfg).toMatch(/function\s+externalVirtualMedusa\s*\(/)
    expect(cfg).toMatch(/externalVirtualMedusa\s*\(\s*\)/)
    expect(cfg).toMatch(/optimizeDeps\s*=\s*\{/)
    expect(cfg).toMatch(/esbuildOptions\s*:\s*\{/)
    expect(cfg).toMatch(/filter:\s*\/\^virtual:medusa/)
  })
})
