import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

/**
 * GET /admin/tenancy/tenants — every Project (tenant) with its place in the
 * platform hierarchy, for the platform administrator's "assign Project" picker.
 *
 * Super-admin only (see `/admin/tenancy*` in api/middlewares.ts).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)

  const [tenants, groups] = await Promise.all([
    tenancy.listTenants({}, { take: null, order: { name: "ASC" } }),
    tenancy.listTenantGroups({}, { take: null }),
  ])
  const groupById = new Map(groups.map((g) => [g.id, g]))

  /** Group names from the root down to the tenant's own group. */
  const pathOf = (groupId: string | null): string[] => {
    const names: string[] = []
    const seen = new Set<string>()
    let current = groupId ? groupById.get(groupId) : undefined
    while (current && !seen.has(current.id)) {
      seen.add(current.id)
      names.unshift(current.name)
      current = current.parent_id ? groupById.get(current.parent_id) : undefined
    }
    return names
  }

  res.json({
    tenants: tenants.map((t) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      status: t.status,
      group_path: pathOf(t.group_id),
    })),
  })
}
