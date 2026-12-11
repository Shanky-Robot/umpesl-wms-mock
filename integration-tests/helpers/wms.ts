import type { MedusaContainer } from "@medusajs/framework/types"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

import seedWmsRoles from "../../src/scripts/seed-wms-roles"
import { createPrincipal, type Principal } from "./fixtures"

/**
 * Fixtures for the WMS Project tests: the SRS preset roles, Projects, and
 * people whose rights come ONLY from the role on a Project membership.
 */

/** The part of the runner's client the helpers use. */
interface ApiClient {
  post: (url: string, body: unknown, config?: unknown) => Promise<{ data: unknown }>
}

/** A created Circle or ULB, as the API answers. */
type Created = { id: string; scope_path: string }

/** An axios failure, as the tests read it. */
export type Failure = {
  response: { status: number; data: { message?: string; error?: { message?: string } } }
}

/** The status and message of a refused call. */
export const failed = (e: Failure) => e.response
export const message = (r: Failure["response"]) => r.data.error?.message ?? r.data.message ?? ""

/** Seed the preset roles (UAM roles carrying the WMS grants). */
export async function seedPresetRoles(container: MedusaContainer): Promise<void> {
  await seedWmsRoles({ container, args: [] } as unknown as Parameters<typeof seedWmsRoles>[0])
}

/** Create Projects (tenants) by code; returns their ids by code. */
export async function createProjects(
  container: MedusaContainer,
  codes: string[]
): Promise<Record<string, string>> {
  const tenancy = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  await tenancy.applySeed({
    groups: [{ code: "TEST-PLATFORM", name: "Test platform", kind: "platform" }],
    tenants: codes.map((code) => ({ code, name: `Project ${code}`, group: "TEST-PLATFORM" })),
  })
  return Object.fromEntries(
    (await tenancy.listTenants({ code: codes })).map((t) => [t.code, t.id])
  )
}

/**
 * A person with NO platform-wide WMS role and a membership of `tenantId`
 * with `role` at `paths` (empty = the whole Project).
 */
export async function member(
  container: MedusaContainer,
  tenantId: string,
  role: string,
  paths: string[] = []
): Promise<Principal> {
  const person = await createPrincipal(container, `member-${role}`, [])
  await container
    .resolve<TenancyModuleService>(TENANCY_MODULE)
    .assignUserTenant(person.userId, tenantId, { role, scopePaths: paths, assignedBy: "test" })
  return person
}

/** Ids of a Circle with one ULB, set up and approved through the API. */
export interface ApprovedUlb {
  circle: { id: string; scope_path: string }
  ulb: { id: string; scope_path: string }
}

/**
 * Set up a Circle with one ULB through the API — the maker drafts and
 * submits, the checker approves — so the ULB is active.
 */
export async function approvedUlb(
  api: ApiClient,
  maker: Principal,
  checker: Principal,
  code: string
): Promise<ApprovedUlb> {
  const circle = (
    (await api.post("/admin/wms/circles", { code: `C-${code}`, name: `Circle ${code}` }, maker.headers))
      .data as { circle: Created }
  ).circle
  const ulb = (
    (await api.post("/admin/wms/ulbs", { circle_id: circle.id, code: `U-${code}`, name: `ULB ${code}` }, maker.headers))
      .data as { ulb: Created }
  ).ulb
  await api.post(`/admin/wms/circles/${circle.id}/submit`, {}, maker.headers)
  await api.post(`/admin/wms/circles/${circle.id}/approve`, {}, checker.headers)
  return {
    circle: { id: circle.id, scope_path: circle.scope_path },
    ulb: { id: ulb.id, scope_path: ulb.scope_path },
  }
}
