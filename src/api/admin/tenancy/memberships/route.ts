import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

/** At most this many users per lookup — a page of the users list. */
const MAX_USERS = 200

/**
 * GET /admin/tenancy/memberships?user_id=a,b,c — each listed user's
 * Projects and role in each, in one call, for the Projects column on the
 * users list. Users without a membership are absent from the result.
 *
 * Super-admin only (see `/admin/tenancy*` in api/middlewares.ts).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const raw = req.query.user_id
  const userIds = (Array.isArray(raw) ? raw : [raw])
    .filter((v): v is string => typeof v === "string")
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, MAX_USERS)

  const tenancy = req.scope.resolve<TenancyModuleService>(TENANCY_MODULE)
  const memberships = userIds.length
    ? await tenancy.listTenantMemberships({ user_id: userIds }, { take: null })
    : []
  const tenants = new Map(
    (memberships.length
      ? await tenancy.listTenants({ id: [...new Set(memberships.map((m) => m.tenant_id))] })
      : []
    ).map((t) => [t.id, t])
  )
  const byUser: Record<string, Array<{ tenant_id: string; code: string; role: string | null }>> = {}
  for (const m of memberships) {
    const tenant = tenants.get(m.tenant_id)
    if (!tenant) continue
    ;(byUser[m.user_id] ??= []).push({ tenant_id: tenant.id, code: tenant.code, role: m.role ?? null })
  }
  res.json({ memberships: byUser })
}
