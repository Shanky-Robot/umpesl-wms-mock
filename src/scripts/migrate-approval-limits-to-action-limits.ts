/**
 * Preserve today's approval caps when the role-level approval limit is
 * disabled.
 *
 * The POM policy used to fall back to `role.approval_limit` when an approve
 * permission had no per-action "Max Amount". That fallback is removed (the
 * role-level limit is being replaced by Approval Workflows), so a role that
 * relied on it — e.g. a Procurement Head capped at 50 lakh — would become
 * uncapped. This copies each role's limit into the explicit per-action
 * `max_amount` on its PO and contract `approve` permissions, wherever none is
 * set, so behaviour is unchanged and the cap is visible in the permission
 * matrix.
 *
 * Idempotent; skips rows that already have a max_amount, super_admin, and roles whose
 * limit is 0 (0 meant "unlimited" in the old fallback, so there is nothing to
 * preserve). Dry run by default:
 *
 *   pnpm medusa exec ./src/scripts/migrate-approval-limits-to-action-limits.ts
 *   APPLY=1 pnpm medusa exec ./src/scripts/migrate-approval-limits-to-action-limits.ts
 */
import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

/** Resources whose approve rule used the role-level fallback. */
const CAPPED_RESOURCES = ["purchase_order", "contract"]

interface RoleRow {
  id: string
  name: string
  approval_limit: number | string | null
}

interface RolePermissionRow {
  id: string
  role_id: string
  resource: string
  action: string
  conditions: Record<string, unknown> | null
}

interface UamMigrationService {
  listRoles: (filters: Record<string, unknown>) => Promise<RoleRow[]>
  listRolePermissions: (
    filters: Record<string, unknown>
  ) => Promise<RolePermissionRow[]>
  updateRolePermissions: (
    data: { id: string; conditions: Record<string, unknown> }
  ) => Promise<unknown>
}

export default async function migrateApprovalLimits({
  container,
}: ExecArgs): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const uam = container.resolve<UamMigrationService>(UAM_MODULE)
  const apply = process.env.APPLY === "1"

  // super_admin is allowed everything by its own policy rule, so a cap there
  // would only be noise in the permission matrix.
  const roles = (await uam.listRoles({})).filter(
    (r) => Number(r.approval_limit) > 0 && r.name !== "super_admin"
  )
  const rows = await uam.listRolePermissions({
    action: "approve",
    resource: CAPPED_RESOURCES,
  })

  let changed = 0
  for (const role of roles) {
    const limit = Number(role.approval_limit)
    for (const row of rows.filter((r) => r.role_id === role.id)) {
      const conditions = row.conditions ?? {}
      if (conditions.max_amount !== undefined && conditions.max_amount !== null) {
        continue
      }
      logger.info(
        `${apply ? "SET" : "WOULD SET"} ${role.name} · ${row.resource}.approve max_amount = ${limit}`
      )
      if (apply) {
        await uam.updateRolePermissions({
          id: row.id,
          conditions: { ...conditions, max_amount: limit },
        })
      }
      changed += 1
    }
  }

  logger.info(
    `${apply ? "Updated" : "Dry run — would update"} ${changed} approve permission(s). ${
      apply ? "" : "Re-run with APPLY=1 to write."
    }`
  )
}
