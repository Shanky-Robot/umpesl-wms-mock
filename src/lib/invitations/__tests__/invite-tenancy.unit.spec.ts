/**
 * Who may invite whom, where (resolveInviteTenancy): the invitee's Project,
 * role and scope are bounded by the INVITER under the SRS assignment rules —
 * a Project Admin anything in their Project, a ULB Admin Field Engineers and
 * Viewers in their own ULB's DMAs / Sub-DMAs, the platform administrator any
 * Project as its Super Admin, anyone else nothing.
 */
import type { MedusaRequest } from "@medusajs/framework/http"
import { runWithTenantContext, type TenantContext } from "@cortex/tenancy"

import { readInviteTenancy, resolveInviteTenancy } from "../invite-tenancy"

const P = "tnt_umpesl"
const NODES = [
  { id: "circ_g", tenant_id: P, scope_path: "circ_g", kind: "circle", active: true, code: "GKP", name: "Gorakhpur" },
  { id: "ulb_deo", tenant_id: P, scope_path: "circ_g/ulb_deo", kind: "ulb", active: true, code: "DEO", name: "Deoria" },
  { id: "ulb_new", tenant_id: P, scope_path: "circ_g/ulb_new", kind: "ulb", active: false, code: "NEW", name: "New" },
  { id: "dma_1", tenant_id: P, scope_path: "circ_g/ulb_deo/dma_1", kind: "dma", active: true, code: "DMA-01", name: "Civil Lines" },
  { id: "sdma_1", tenant_id: P, scope_path: "circ_g/ulb_deo/dma_1/sdma_1", kind: "sub_dma", active: true, code: "S1", name: "North" },
  { id: "circ_l", tenant_id: P, scope_path: "circ_l", kind: "circle", active: true, code: "LKO", name: "Lucknow" },
  { id: "ulb_lko", tenant_id: P, scope_path: "circ_l/ulb_lko", kind: "ulb", active: true, code: "LKO", name: "Lucknow" },
  { id: "dma_9", tenant_id: P, scope_path: "circ_l/ulb_lko/dma_9", kind: "dma", active: true, code: "DMA-09", name: "Elsewhere" },
  { id: "dma_x", tenant_id: "tnt_other", scope_path: "circ_x/ulb_x/dma_x", kind: "dma", active: true, code: "X", name: "Other" },
]

/** A request whose tenant context is `context`, with a WMS stub. */
function reqFor(context: TenantContext): MedusaRequest {
  const wms = {
    findNetworkNodes: async (ids: string[]) => NODES.filter((n) => ids.includes(n.id)),
    findNetworkNodesByPath: async (paths: string[]) => NODES.filter((n) => paths.includes(n.scope_path)),
  }
  return {
    tenantContext: context,
    scope: { resolve: () => wms },
  } as unknown as MedusaRequest
}

type Asked = { tenant_id?: string; role?: string; node_ids?: string[] }

/** Resolve inside the context, as the tenant middleware would. */
const resolve = (context: TenantContext, asked?: Asked) =>
  runWithTenantContext(context, () => resolveInviteTenancy(reqFor(context), asked))

const member = (role: string, scopePaths: string[] = []): TenantContext => ({
  kind: "tenant",
  tenantId: P,
  tenantCode: "UMPESL",
  membershipId: "tmem_inviter",
  role,
  scopePaths,
})

describe("resolveInviteTenancy", () => {
  it("lets a Project Admin give any role at its levels in their Project", async () => {
    expect(await resolve(member("PA"), { role: "UA", node_ids: ["ulb_deo"] })).toEqual({
      tenant_id: P,
      role: "UA",
      scope_paths: ["circ_g/ulb_deo"],
    })
    expect(await resolve(member("PA"), { role: "MG", node_ids: ["circ_g"] })).toMatchObject({
      scope_paths: ["circ_g"],
    })
    await expect(resolve(member("PA"), { role: "UA", node_ids: ["dma_1"] })).rejects.toThrow(
      /cannot be assigned at DMA level/
    )
    await expect(resolve(member("PA"), { role: "VW", node_ids: ["ulb_new"] })).rejects.toThrow(
      /pending approval/
    )
    await expect(resolve(member("PA"), { role: "FE", node_ids: ["dma_x"] })).rejects.toThrow(
      /own Project/
    )
    await expect(
      resolve(member("PA"), { tenant_id: "tnt_other", role: "VW", node_ids: [] })
    ).rejects.toThrow(/your own Project/)
  })

  it("keeps a ULB Admin to CR, FE and VW in their own ULB's DMAs (BR-U-01, AC-UM-18)", async () => {
    const ua = member("UA", ["circ_g/ulb_deo"])
    expect(await resolve(ua, { role: "FE", node_ids: ["sdma_1"] })).toMatchObject({
      role: "FE",
      scope_paths: ["circ_g/ulb_deo/dma_1/sdma_1"],
    })
    expect(await resolve(ua, { role: "CR", node_ids: ["dma_1"] })).toMatchObject({
      role: "CR",
      scope_paths: ["circ_g/ulb_deo/dma_1"],
    })
    await expect(resolve(ua, { role: "MG", node_ids: ["dma_1"] })).rejects.toThrow(
      /cannot give people the Management/
    )
    await expect(resolve(ua, { role: "VW", node_ids: ["ulb_deo"] })).rejects.toThrow(
      /only DMAs and Sub-DMAs inside their own ULB/
    )
    await expect(resolve(ua, { role: "FE", node_ids: ["dma_9"] })).rejects.toThrow(
      /only DMAs and Sub-DMAs inside their own ULB/
    )
  })

  it("lets only the Super Admin or Project Admin give more than one ULB", async () => {
    expect(
      await resolve(member("PA"), { role: "CR", node_ids: ["ulb_deo", "ulb_lko"] })
    ).toMatchObject({ scope_paths: ["circ_g/ulb_deo", "circ_l/ulb_lko"] })
    await expect(
      resolve(member("PA"), { role: "FE", node_ids: ["dma_1", "dma_9"] })
    ).rejects.toThrow(/covers one ULB only/)
  })

  it("refuses overlapping areas, naming the covering one", async () => {
    await expect(
      resolve(member("PA"), { role: "VW", node_ids: ["ulb_deo", "dma_1"] })
    ).rejects.toThrow(/Already covered by the assignment DEO — Deoria/)
  })

  it("lets the platform administrator without a membership invite as Super Admin", async () => {
    const platform: TenantContext = { kind: "none", platformAdmin: true }
    expect(await resolve(platform, { tenant_id: P, role: "PA", node_ids: [] })).toEqual({
      tenant_id: P,
      role: "PA",
      scope_paths: [],
    })
    await expect(resolve(platform, { role: "PA" })).rejects.toThrow(/no Project/)
  })

  it("gives no Project without a role, and refuses people with no Project", async () => {
    expect(await resolve(member("PA"))).toBeUndefined()
    await expect(resolve(member("PA"), { node_ids: ["dma_1"] })).rejects.toThrow(/Choose the invitee's role/)
    await expect(resolve({ kind: "none" }, { role: "VW", tenant_id: P })).rejects.toThrow(/no Project/)
  })
})

describe("readInviteTenancy", () => {
  it("reads a stored tenancy defensively", () => {
    expect(
      readInviteTenancy({ tenancy: { tenant_id: "t", role: "VW", scope_paths: ["a/b", "a", 7] } })
    ).toEqual({ tenant_id: "t", role: "VW", scope_paths: ["a"] })
    expect(readInviteTenancy({ tenancy: { tenant_id: "t", scope_paths: [] } })).toBeUndefined()
    expect(readInviteTenancy({ login_policy: {} })).toBeUndefined()
    expect(readInviteTenancy(null)).toBeUndefined()
    expect(readInviteTenancy({ tenancy: { tenant_id: "", role: "VW" } })).toBeUndefined()
  })
})
