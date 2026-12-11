import type { ExecArgs } from "@medusajs/framework/types"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

import { UMPESL_PLATFORM } from "../tenancy/umpesl-hierarchy"

/**
 * Apply the UMPESL platform level: the Projects (tenants) and the platform
 * group above them (src/tenancy/umpesl-hierarchy.ts). Circles and ULBs are
 * WMS records inside a Project — see seed-wms-demo.ts.
 *
 * Idempotent and additive: safe to re-run, never deletes. Run after
 * `npx medusa db:migrate`:
 *
 *   npx medusa exec ./src/scripts/seed-tenancy.ts
 */
export default async function seedTenancy({ container }: ExecArgs) {
  const tenancy = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  const result = await tenancy.applySeed(UMPESL_PLATFORM)
  console.log(
    `[seed-tenancy] groups: +${result.groups.created} created, ${result.groups.updated} updated; ` +
      `projects: +${result.tenants.created} created, ${result.tenants.updated} updated`
  )
}
