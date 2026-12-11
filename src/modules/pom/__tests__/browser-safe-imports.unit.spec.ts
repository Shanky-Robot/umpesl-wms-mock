/**
 * Guard — modules the admin bundle reaches must not import server-only code.
 *
 * **This test exists because of an outage, not a hypothetical.** `money.ts`
 * imported `MathBN` from `@medusajs/framework/utils`. That package is
 * server-only: it pulls in `jsonwebtoken`, then `jws`, then Node's
 * `util.inherits`, which does not exist in a browser.
 *
 * `vendor-selection.ts` imports `money.ts`, and two admin screens import
 * `vendor-selection.ts`. So the entire server bundle — JWT signing included —
 * was pulled into the browser and threw during module evaluation. Not a broken
 * screen: the whole admin app failed to render, with a stack trace pointing at
 * `jws` and nothing pointing at the change that caused it.
 *
 * Type checking cannot catch this. The import is perfectly valid TypeScript and
 * the server build succeeds — it only fails at runtime, in a browser, which no
 * test in this suite otherwise exercises.
 */

import { readFileSync } from "fs"
import { join } from "path"

/**
 * Modules imported, directly or transitively, by something under `src/admin`.
 *
 * Add to this list when an admin screen starts importing a new module from the
 * POM package — the point of the list is that it is maintained deliberately.
 */
const BROWSER_REACHABLE = [
  "money.ts",
  "vendor-selection.ts",
  "price-tiers.ts",
  "replenishment-constraints.ts",
  "replenishment-planner.ts",
  "replenishment-calculation.ts",
  "replenishment-projection.ts",
  "replenishment-po-builder.ts",
]

/** Packages that only exist server-side. */
const SERVER_ONLY = [
  "@medusajs/framework",
  "@medusajs/utils",
  "@medusajs/modules-sdk",
]

describe("browser-reachable modules stay free of server-only imports", () => {
  it.each(BROWSER_REACHABLE)("%s imports nothing server-only", (file) => {
    const source = readFileSync(
      join(__dirname, "..", file),
      "utf8"
    )

    // Import statements only. The docblock in money.ts names the offending
    // package on purpose, and a naive substring search would flag the very
    // comment explaining why it was removed.
    const imports = [...source.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)].map(
      (match) => match[1]
    )

    for (const specifier of imports) {
      for (const banned of SERVER_ONLY) {
        expect(specifier.startsWith(banned)).toBe(false)
      }
    }
  })

  it("money.ts has no runtime imports at all", () => {
    // The strongest guarantee available for this file: anything it imports
    // reaches the admin bundle, so it imports nothing.
    const source = readFileSync(join(__dirname, "..", "money.ts"), "utf8")
    const imports = [...source.matchAll(/^\s*import\s[^;]*?from\s+["']([^"']+)["']/gm)]

    expect(imports).toHaveLength(0)
  })
})
