/**
 * Cerbos Policy Seeder
 *
 * Seeds all module policies to the Cerbos DB (via Admin API) and field
 * definitions to the UAM DB (via UAMService.seedFieldDefinitions).
 *
 * Usage:
 *   npx medusa exec src/scripts/seed-cerbos-policies.ts
 *
 * Environment variables required:
 *   CERBOS_ENDPOINT        — default: http://localhost:3592
 *   CERBOS_ADMIN_USER      — Cerbos Admin API username
 *   CERBOS_ADMIN_PASSWORD  — Cerbos Admin API password
 *
 * Run after any change to a module's policy/index.ts.
 */

import type { ExecArgs, MedusaContainer } from "@medusajs/framework/types"
import type { UAMService } from "@cortex/uam"
import {
  CerbosPolicySeeder,
  validatePolicyRegistry,
} from "@cortex/authz"
import { PLATFORM_FIELD_POLICY } from "../lib/cerbos/platform-policies"
import { cerbosFieldAuthService } from "../services/authorization/cerbos-field-auth.service"

// ── Module policy imports ──────────────────────────────────────────────────────

// Module policies come from the central registry; adding a new module
// means appending to MODULE_POLICIES in src/lib/cerbos/policy-registry.ts —
// the seeder and the /admin/cerbos-resources route both pick it up.
import { MODULE_POLICIES } from "../lib/cerbos/policy-registry"
import { toUamSeedRows } from "../lib/cerbos/field-catalogue"

// Derived roles + standalone field:user policy stay imported here because
// they're seeded outside the modules loop (different shape, different order).
import { pomDerivedRoles } from "../modules/pom/policy"
import { userFieldPolicy } from "@cortex/uam"

// ─────────────────────────────────────────────────────────────────────────────

// SeedEntry interface lives in policy-registry.ts now (single source of truth
// shared with the /admin/cerbos-resources route).

export default async function seedCerbosPolicies(
  input: MedusaContainer | ExecArgs,
): Promise<void> {
  // `medusa exec` passes `{ container, args }`; direct callers pass the
  // container itself.
  const container: MedusaContainer = "resolve" in input ? input : input.container

  // ── 1. Initialise seeder ───────────────────────────────────────────────────

  const endpoint = process.env.CERBOS_ENDPOINT ?? "http://localhost:3592"
  const adminUser = process.env.CERBOS_ADMIN_USER
  const adminPassword = process.env.CERBOS_ADMIN_PASSWORD

  if (!adminUser || !adminPassword) {
    throw new Error(
      "CERBOS_ADMIN_USER and CERBOS_ADMIN_PASSWORD must be set in the environment.",
    )
  }

  const seeder = new CerbosPolicySeeder({ endpoint, adminUser, adminPassword })
  await seeder.healthCheck()
  console.log("[Seeder] Cerbos is healthy — starting policy seed...\n")

  // ── 2. Resolve UAM service ─────────────────────────────────────────────────
  //
  let uamService: UAMService
  try {
    uamService = container.resolve<UAMService>("uam")
  } catch {
    throw new Error("[Seeder] Could not resolve UAM service from container.")
  }

  // ── 3. Derived roles (must be seeded before policies that import them) ──────

  console.log("[Seeder] Seeding derived roles...")
  await seeder.upsertDerivedRoles(pomDerivedRoles)
  console.log(`  ✓ ${pomDerivedRoles.name}`)

  // ── 4. Platform-level field policy ────────────────────────────────────────

  console.log("\n[Seeder] Seeding platform field policy...")
  await seeder.upsertFieldPolicy(PLATFORM_FIELD_POLICY)
  console.log(`  ✓ ${PLATFORM_FIELD_POLICY.resourceKind}`)

  // ── 5. Module policies ────────────────────────────────────────────────────

  // Validate the registry BEFORE seeding. A malformed policy (mismatched
  // field-policy kind, empty fieldDefinitions, duplicate resourceKind) would
  // otherwise seed cleanly and silently bypass authorization. Fail fast.
  const registryErrors = validatePolicyRegistry(
    MODULE_POLICIES.map((entry) => entry.policy),
  )
  if (registryErrors.length > 0) {
    console.error("\n[Seeder] Policy registry validation FAILED:")
    for (const error of registryErrors) console.error(`  ✗ ${error}`)
    throw new Error(
      `[Seeder] ${registryErrors.length} policy registry error(s) — aborting ` +
        `seed to avoid a silent authorization bypass.`,
    )
  }
  console.log(
    `[Seeder] Registry validation OK (${MODULE_POLICIES.length} module policies).`,
  )

  for (const { policy, fieldDefModule } of MODULE_POLICIES) {
    const module = fieldDefModule ?? policy.resourceKind
    console.log(`\n[Seeder] Module: ${module}`)

    // ── Resource policy ──────────────────────────────────────────────────────
    await seeder.upsertResourcePolicy(policy)
    console.log(`  ✓ Resource policy:  ${policy.resourceKind}`)

    // ── Field policy ─────────────────────────────────────────────────────────
    await seeder.upsertFieldPolicy(policy.fieldPolicy)
    console.log(`  ✓ Field policy:     ${policy.fieldPolicy.resourceKind}`)

    // ── Field definitions → UAM DB ────────────────────────────────────────────
    if (policy.fieldDefinitions.length > 0) {
      const defs = toUamSeedRows(policy.fieldDefinitions, module)
      // `mask_config` also carries `editable` (read back by the field-auth
      // provider), which @cortex/uam's MaskConfig type omits — a package typing
      // gap fixed in the cortex-core `any` pass.
      await uamService.seedFieldDefinitions(
        defs as Parameters<UAMService["seedFieldDefinitions"]>[0],
      )
      console.log(
        `  ✓ Field definitions: ${defs.length} fields → module "${module}"`,
      )
    }

    // ── Invalidate Redis cache ────────────────────────────────────────────────
    await cerbosFieldAuthService.invalidateModuleCache(module)
    console.log(`  ✓ Cache invalidated: ${module}`)
  }

  // ── 6. Standalone field:user policy (not embedded in rolePolicy) ───────────

  console.log("\n[Seeder] Seeding standalone field:user policy...")
  await seeder.upsertFieldPolicy(userFieldPolicy)
  console.log(`  ✓ Field policy: ${userFieldPolicy.resourceKind}`)

  // ── 7. Summary ────────────────────────────────────────────────────────────

  const allPolicies = await seeder.listPolicies()
  console.log(
    `\n[Seeder] Done. ${allPolicies.length} policies now in Cerbos DB.`,
  )
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
