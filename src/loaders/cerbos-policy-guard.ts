/**
 * Cerbos Policy Guard — intended as a Medusa v2 startup loader.
 *
 * ⚠️ NEVER RUNS. Medusa v2 does not execute `src/loaders/*`, and nothing
 * imports this file. Its two jobs are covered elsewhere:
 *   1. the missing-policy check → `pnpm check:policies`, run in CI by
 *      `.github/workflows/release.yml`;
 *   2. seeding → `docker/entrypoint.sh` seeds Cerbos on every container start
 *      (toggle: `SEED_CERBOS`, default true). The `CERBOS_AUTO_SEED` switch it
 *      reads was removed from env.ts and .env.template because it never did
 *      anything.
 * Kept for reference; if it is ever wired up, call it explicitly.
 *
 * Original intent — at server startup:
 *
 *   1. Scans src/modules/ and warns about any module that is missing its
 *      policy/index.ts declaration (silent security bypass risk).
 *
 *   2. [opt-in] If CERBOS_AUTO_SEED=true, automatically runs the full Cerbos
 *      policy seeder so policies are always in sync with code on every start.
 *      Useful in development; in production, prefer running `npm run cerbos:seed`
 *      as a deployment step.
 *
 * Environment variables:
 *   CERBOS_AUTO_SEED=true          — enable automatic seeding on startup
 *   CERBOS_ENDPOINT                — default: http://localhost:3592
 *   CERBOS_ADMIN_USER              — required for auto-seed
 *   CERBOS_ADMIN_PASSWORD          — required for auto-seed
 */

import { existsSync, readdirSync } from "fs"
import { join, resolve } from "path"
import { MedusaContainer } from "@medusajs/framework/types"

import seedCerbosPolicies from "../scripts/seed-cerbos-policies"

export default async function cerbosPolicyGuardLoader(
  container: MedusaContainer,
): Promise<void> {
  // ── 1. Scan for modules missing policy declarations ─────────────────────

  const modulesDir = resolve(process.cwd(), "src/modules")
  const missing: string[] = []

  if (existsSync(modulesDir)) {
    const entries = readdirSync(modulesDir, { withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const hasService = existsSync(join(modulesDir, entry.name, "service.ts"))
      if (!hasService) continue

      const hasPolicyFile = existsSync(
        join(modulesDir, entry.name, "policy", "index.ts"),
      )
      if (!hasPolicyFile) {
        missing.push(entry.name)
      }
    }
  }

  if (missing.length > 0) {
    for (const mod of missing) {
      console.error(
        `[CerbosPolicyGuard] ⚠ Module "${mod}" has no policy/index.ts — ` +
          `field permissions will be bypassed for this module.`,
      )
    }
    console.error(
      `[CerbosPolicyGuard] Run \`npm run check:policies\` for details.`,
    )
  }

  // ── 2. Optional auto-seed ─────────────────────────────────────────────────

  if (process.env.CERBOS_AUTO_SEED !== "true") {
    if (missing.length === 0) {
      console.log("[CerbosPolicyGuard] All modules have policy declarations. ✓")
    }
    return
  }

  console.log(
    "[CerbosPolicyGuard] CERBOS_AUTO_SEED=true — running policy seeder...",
  )

  try {
    await seedCerbosPolicies(container)
    console.log("[CerbosPolicyGuard] Auto-seed complete. ✓")
  } catch (err) {
    // Never crash the server on seed failure — log and continue.
    console.error(
      "[CerbosPolicyGuard] Auto-seed failed (server will still start):",
      err,
    )
  }
}
