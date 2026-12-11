/**
 * Preserve today's field visibility when field-level authorization moves to
 * Cerbos with database grants.
 *
 * Until now no field was actually hidden: UAM's registry defaulted every
 * editable field to `edit`, and the Cerbos field policies named roles no user
 * carries. Under the DB-driven policies (`dbDrivenFieldPolicy`) a confidential
 * financial field is hidden unless the role holds `<module>.view_financials`.
 * This grants that, for the modules below, to every role that can already read
 * the module — so purchase-order totals, contract values and vendor bank/credit
 * details stay visible to the people who see them today.
 *
 * Deliberately NOT granted (the specs restrict these, F4.1/F6.1 SC-2):
 * `vendor_item.unit_price`, `stock_movement.unit_cost` and the packaging price
 * fields — those stay with the roles explicitly granted them (and super_admin,
 * who can grant them to others in Roles → Permissions). Documents are out of
 * scope pending their own access plan.
 *
 * Idempotent; super_admin is skipped (it sees everything by policy). Dry run by
 * default:
 *
 *   pnpm medusa exec ./src/scripts/grant-field-visibility.ts
 *   APPLY=1 pnpm medusa exec ./src/scripts/grant-field-visibility.ts
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

/** Modules whose current readers keep seeing their financial fields. */
const PRESERVE_FOR_READERS = ["purchase_order", "contract", "vendor"]

const GRANT = "view_financials"

interface RoleRow {
  id: string
  name: string
}

interface RolePermissionRow {
  role_id: string
  resource: string
  action: string
}

interface UamGrantService {
  listRoles: (filters: Record<string, unknown>) => Promise<RoleRow[]>
  listRolePermissions: (
    filters: Record<string, unknown>
  ) => Promise<RolePermissionRow[]>
  createRolePermissions: (
    data: Array<{
      role_id: string
      resource: string
      action: string
      conditions: Record<string, unknown>
    }>
  ) => Promise<unknown>
}

export default async function grantFieldVisibility({
  container,
}: ExecArgs): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const uam = container.resolve<UamGrantService>(UAM_MODULE)
  const apply = process.env.APPLY === "1"

  const roles = new Map(
    (await uam.listRoles({}))
      .filter((r) => r.name !== "super_admin")
      .map((r) => [r.id, r.name])
  )
  const rows = await uam.listRolePermissions({
    resource: PRESERVE_FOR_READERS,
    action: ["read", GRANT],
  })

  const has = (roleId: string, resource: string, action: string) =>
    rows.some(
      (r) => r.role_id === roleId && r.resource === resource && r.action === action
    )

  const toCreate: Array<{
    role_id: string
    resource: string
    action: string
    conditions: Record<string, unknown>
  }> = []
  for (const row of rows) {
    if (row.action !== "read" || !roles.has(row.role_id)) continue
    if (has(row.role_id, row.resource, GRANT)) continue
    if (toCreate.some((c) => c.role_id === row.role_id && c.resource === row.resource)) {
      continue
    }
    toCreate.push({ role_id: row.role_id, resource: row.resource, action: GRANT, conditions: {} })
    logger.info(
      `${apply ? "GRANT" : "WOULD GRANT"} ${roles.get(row.role_id)} · ${row.resource}.${GRANT}`
    )
  }

  if (apply && toCreate.length > 0) {
    await uam.createRolePermissions(toCreate)
  }
  logger.info(
    `${apply ? "Granted" : "Dry run — would grant"} ${toCreate.length} permission(s). ${
      apply ? "" : "Re-run with APPLY=1 to write."
    }`
  )
}
