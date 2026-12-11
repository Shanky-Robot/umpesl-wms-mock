import { getTenantContext } from "@cortex/tenancy"
import type { UAMService } from "@cortex/uam"

import { rolePreset } from "../../modules/wms/roles"

/** The permission map Cerbos reads as `P.attr.custom_permissions`. */
type PermissionMap = Record<string, Record<string, boolean>>

/** Resources whose rights come from the Project role, never a global role. */
const isWmsResource = (resource: string) => resource.startsWith("wms_")

/**
 * The person's permission map with the WMS part taken from the role on the
 * membership of the Project they are working in (SRS BR-R-01: one role per
 * Project; BR-T-07: switching Project switches role).
 *
 * WMS grants from platform-wide UAM roles are dropped, so a role given in
 * one Project can never apply in another. With no Project (or an unknown
 * role) there are no WMS rights at all.
 *
 * @param uam - UAM, which stores each preset role's grants.
 * @param global - The person's permissions from their platform-wide roles.
 */
export async function withProjectRolePermissions(
  uam: UAMService,
  global: PermissionMap
): Promise<PermissionMap> {
  const permissions: PermissionMap = Object.fromEntries(
    Object.entries(global).filter(([resource]) => !isWmsResource(resource))
  )
  const context = getTenantContext()
  const preset = rolePreset(context?.kind === "tenant" ? context.role : null)
  if (!preset) return permissions

  const [role] = await uam.listRoles({ name: preset.name, is_active: true }, { select: ["id"] })
  if (!role) return permissions
  for (const grant of await uam.listRolePermissions({ role_id: role.id })) {
    if (!isWmsResource(grant.resource)) continue
    permissions[grant.resource] = { ...permissions[grant.resource], [grant.action]: true }
  }
  return permissions
}

/** The role code on the current Project membership, or null. */
export function projectRole(): string | null {
  const context = getTenantContext()
  return context?.kind === "tenant" ? context.role : null
}
