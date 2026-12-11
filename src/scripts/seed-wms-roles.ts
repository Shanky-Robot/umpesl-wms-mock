import type { ExecArgs } from "@medusajs/framework/types"
import { UAM_MODULE } from "@cortex/uam"

import { WMS_ROLE_PRESETS } from "../modules/wms/roles"

/**
 * The SRS Module 1 preset roles (§4) as UAM roles carrying their
 * permission-matrix grants on the WMS resources (src/modules/wms/roles.ts).
 *
 * These roles are NOT given to people platform-wide: a person's role is
 * the code on their Project membership, and the authorization layer reads
 * the matching role's grants for the Project they are working in
 * (lib/tenancy/project-role.ts). WMS grants on any other UAM role are
 * ignored.
 *
 * The four PoC roles (ULB Admin, Operator, Field Engineer, Viewer) are
 * switched off and emptied; the data migration maps people's memberships to
 * the presets (UA, CR, FE, VW).
 *
 * ⚠️ PROPOSED grants — adjust to UMPESL's Feature Access matrix when agreed.
 * Idempotent: re-running resets each role's grants to the presets.
 *
 *   npx medusa exec ./src/scripts/seed-wms-roles.ts
 */

/** The PoC roles the presets replace. */
export const LEGACY_WMS_ROLES = ["ULB Admin", "Operator", "Field Engineer", "Viewer"]

/** Narrow UAM surface the seed uses. */
interface UamRoles {
  listRoles: (filters: { name: string }) => Promise<Array<{ id: string; is_active?: boolean }>>
  createRoles: (data: Record<string, unknown>) => Promise<{ id: string }>
  updateRoles: (data: Record<string, unknown>) => Promise<unknown>
  setRolePermissions: (
    roleId: string,
    grants: Array<{ resource: string; action: string }>
  ) => Promise<unknown>
}

export default async function seedWmsRoles({ container }: ExecArgs) {
  const uam = container.resolve<UamRoles>(UAM_MODULE)

  for (const preset of WMS_ROLE_PRESETS) {
    const [existing] = await uam.listRoles({ name: preset.name })
    const roleId =
      existing?.id ??
      (
        await uam.createRoles({
          name: preset.name,
          description: preset.description,
          is_active: true,
        })
      ).id
    if (existing && existing.is_active === false) {
      await uam.updateRoles({ id: roleId, is_active: true })
    }
    const grants = Object.entries(preset.grants).flatMap(([resource, actions]) =>
      (actions ?? []).map((action) => ({ resource, action }))
    )
    await uam.setRolePermissions(roleId, grants)
    console.log(
      `[seed-wms-roles] ${existing ? "updated" : "created"} "${preset.name}" (${grants.length} grants)`
    )
  }

  for (const name of LEGACY_WMS_ROLES) {
    const [legacy] = await uam.listRoles({ name })
    if (!legacy) continue
    await uam.setRolePermissions(legacy.id, [])
    await uam.updateRoles({ id: legacy.id, is_active: false })
    console.log(`[seed-wms-roles] switched off the PoC role "${name}"`)
  }
}
