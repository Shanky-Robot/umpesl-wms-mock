/**
 * check-module-policies.ts — thin CLI wrapper.
 *
 * CI guard — fails (exit 1) if any registered Medusa module is missing its
 * authorization policy declaration or has an empty field definitions list.
 * Internal-only modules (no HTTP API) are exempt from the empty-fields rule —
 * see INTERNAL_ONLY_MODULES below.
 *
 * Run:
 *   npm run check:policies
 *
 * The scan logic now lives in `@cortex/authz` (checkModulePolicies). This
 * wrapper resolves the app's modules directory, runs the check, renders the
 * report, and sets the process exit code.
 */

import { resolve } from "path"
import { checkModulePolicies } from "@cortex/authz"

const MODULES_DIR = resolve(process.cwd(), "src/modules")

/**
 * Infrastructure modules with NO HTTP API routes (admin or store). With no
 * user-facing fields there is nothing to field-gate, so an empty
 * `fieldDefinitions` is acceptable for these — authorization is enforced at the
 * consuming module's API layer instead. Keep this list tight: only add a module
 * here once you've confirmed it exposes no routes, and remove it the moment it
 * gains an API. This downgrades ONLY the empty-fieldDefinitions error; a missing
 * policy file (or any other failure) for these modules still fails the check.
 */
const INTERNAL_ONLY_MODULES = new Set<string>(["event-store"])

const { ok, errors, warnings } = checkModulePolicies(MODULES_DIR)

// NOTE: these parse @cortex/authz's human-readable error strings
// (`[<module>] … fieldDefinitions: []`). They are coupled to that message
// format — if the package changes the wording, the exemption stops matching
// and the check fails closed (safe: an internal module would just need
// re-adding here). Prefer a structured-result API in the package long-term.
const moduleOf = (message: string): string =>
  message.match(/^\[([^\]]+)\]/)?.[1] ?? ""
const isEmptyFieldsError = (message: string): boolean =>
  /fieldDefinitions:\s*\[\]/.test(message)

// Errors tolerated because the module is internal-only AND the failure is
// specifically the empty-fieldDefinitions rule. Any other failure stays fatal.
const exemptedErrors = errors.filter(
  (e) => INTERNAL_ONLY_MODULES.has(moduleOf(e)) && isEmptyFieldsError(e),
)
const fatalErrors = errors.filter((e) => !exemptedErrors.includes(e))

// ── Output ────────────────────────────────────────────────────────────────────

const pad = "  "

if (ok.length === 0 && errors.length === 0) {
  console.warn("[check:policies] No module directories found — nothing to check.")
  process.exit(0)
}

if (ok.length > 0) {
  console.log("✓ Modules with valid policy declarations:")
  for (const mod of ok) console.log(`${pad}✓ ${mod}`)
}

if (warnings.length > 0) {
  console.warn("\n⚠ Warnings:")
  for (const w of warnings) console.warn(`${pad}${w}`)
}

if (exemptedErrors.length > 0) {
  console.log("\nℹ Internal-only modules (empty fieldDefinitions allowed — no HTTP API):")
  for (const e of exemptedErrors) console.log(`${pad}${moduleOf(e)}`)
}

if (fatalErrors.length > 0) {
  console.error(`\n✗ Policy check FAILED (${fatalErrors.length} error${fatalErrors.length === 1 ? "" : "s"}):\n`)
  for (const e of fatalErrors) console.error(`${pad}${e}\n`)
  console.error(
    "Run `npm run cerbos:seed` after adding the missing policy declarations.",
  )
  process.exit(1)
} else {
  console.log(
    `\n✓ All ${ok.length} module${ok.length === 1 ? "" : "s"} have valid policy declarations.`,
  )
  process.exit(0)
}
