/**
 * WMS rights come from the role on the CURRENT Project's membership — never
 * from a platform-wide role (SRS BR-R-01, BR-T-07).
 */
import { runWithTenantContext, type TenantContext } from "@cortex/tenancy"
import type { UAMService } from "@cortex/uam"

import { withProjectRolePermissions } from "../project-role"

const ROLE_IDS: Record<string, string> = { "Viewer (VW)": "role_vw", "ULB Admin (UA)": "role_ua" }
const GRANTS: Record<string, Array<{ resource: string; action: string }>> = {
  role_vw: [
    { resource: "wms_consumer", action: "read" },
    { resource: "vendor", action: "delete" },
  ],
  role_ua: [
    { resource: "wms_consumer", action: "read" },
    { resource: "wms_consumer", action: "update" },
  ],
}

const uam = {
  listRoles: async (filters: { name: string }) =>
    ROLE_IDS[filters.name] ? [{ id: ROLE_IDS[filters.name] }] : [],
  listRolePermissions: async (filters: { role_id: string }) => GRANTS[filters.role_id] ?? [],
} as unknown as UAMService

const inProject = (role: string | null): TenantContext => ({
  kind: "tenant",
  tenantId: "tnt_umpesl",
  tenantCode: "UMPESL",
  membershipId: "tmem_1",
  role,
  scopePaths: [],
})

/** Platform-wide permissions: a stray WMS grant plus a normal Cortex one. */
const GLOBAL = { wms_consumer: { delete: true }, vendor: { read: true } }

describe("withProjectRolePermissions", () => {
  it("takes the WMS rights from the Project role and keeps the rest", async () => {
    const result = await runWithTenantContext(inProject("UA"), () =>
      withProjectRolePermissions(uam, GLOBAL)
    )
    expect(result).toEqual({
      vendor: { read: true },
      wms_consumer: { read: true, update: true },
    })
  })

  it("never lets a role's non-WMS grants in through the Project role", async () => {
    const result = await runWithTenantContext(inProject("VW"), () =>
      withProjectRolePermissions(uam, GLOBAL)
    )
    expect(result).toEqual({ vendor: { read: true }, wms_consumer: { read: true } })
  })

  it("drops every WMS right without a Project, or with an unknown role", async () => {
    const none = await runWithTenantContext({ kind: "none", platformAdmin: true }, () =>
      withProjectRolePermissions(uam, GLOBAL)
    )
    expect(none).toEqual({ vendor: { read: true } })
    const unknown = await runWithTenantContext(inProject("XX"), () =>
      withProjectRolePermissions(uam, GLOBAL)
    )
    expect(unknown).toEqual({ vendor: { read: true } })
  })
})
