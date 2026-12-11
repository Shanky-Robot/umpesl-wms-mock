import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { UAM_MODULE, type UAMService } from "@cortex/uam"
import { TENANCY_MODULE, type TenancyModuleService } from "@cortex/tenancy"

import {
  normalizeBetterAuthCredential,
  type AuthModuleMaybeBetterAuth,
} from "../lib/auth/normalize-credential"
import { WMS_MODULE, type WmsModuleService } from "../modules/wms"
import { validateRoleAssignment, type WmsRoleCode } from "../modules/wms/roles"

/**
 * Demo / test logins for the WMS Project model: one persona per SRS role
 * and level — Project (Super Admin, Project Admin, Design Engineer), Circle
 * (Management), ULB (ULB Admin), DMA and Sub-DMA (Control Room, Field
 * Engineer) — in the SRS staffing pattern for one ULB (D.3: 1 ULB Admin,
 * 3 Control Room, 3 Field Engineers, Viewers), people with several ULBs
 * given by the Super Admin, one person in BOTH Projects with a different
 * role in each (AC-UM-15), and one user with NO membership (who holds an
 * ordinary read-only Cortex role, to check non-WMS pages still work
 * without a Project).
 *
 * Every persona's WMS role is on a Project membership; nobody holds a WMS
 * role platform-wide. Areas name nodes of the demo set-up (seed-wms-demo)
 * by code: `circle:B`, `ulb:JHS`, `dma:JHS/DMA-01`, `sub:JHS/DMA-01-A`;
 * none = the whole Project. Each assignment is checked against the SRS
 * rules, as a Super Admin would make it. The people are placeholders.
 *
 * ⚠️ TEST DATA ONLY — never run against a real deployment. Every user gets the
 * same password (`WMS_TEST_PASSWORD`, default below). Idempotent: existing
 * users keep their id; their password, roles and memberships are reset to
 * this table. Run after seed-tenancy, seed-wms-roles and seed-wms-demo:
 *
 *   npx medusa exec ./src/scripts/seed-wms-test-users.ts
 */

const DEFAULT_PASSWORD = "WmsTest123!"

/** A read-only ordinary Cortex role, so the unassigned user has non-WMS pages. */
const STAFF_ROLE = {
  name: "Cortex Staff (test)",
  description: "TEST ONLY — read-only vendors, purchase orders and contracts",
  grants: ["vendor", "purchase_order", "contract"].map((resource) => ({
    resource,
    action: "read",
  })),
}

/** A membership: the Project's code, the SRS role and its areas. */
interface TestMembership {
  project: string
  role: WmsRoleCode
  /** Area codes; none = the whole Project. */
  areas?: string[]
}

interface TestUser {
  email: string
  first_name: string
  last_name: string
  /** Platform-wide (non-WMS) UAM roles. */
  roles?: string[]
  /** Exactly these memberships; any other demo Project's is removed. */
  memberships?: TestMembership[]
}

/** The Projects the personas work in. */
const PROJECTS = ["UMPESL", "DEMO"]

/** A single UMPESL membership. */
const umpesl = (role: WmsRoleCode, areas?: string[]): TestMembership[] => [
  { project: "UMPESL", role, areas },
]

export const WMS_TEST_USERS: TestUser[] = [
  // Project level.
  { email: "umpesl.sa@wms.test", first_name: "UMPESL", last_name: "Super Admin", memberships: umpesl("SA") },
  { email: "umpesl.pa@wms.test", first_name: "UMPESL", last_name: "Project Admin", memberships: umpesl("PA") },
  { email: "umpesl.de@wms.test", first_name: "UMPESL", last_name: "Design Engineer", memberships: umpesl("DE") },
  // Circle level: Management approves Circle set-ups (DL-27).
  { email: "circle-b.mg@wms.test", first_name: "Circle B", last_name: "Management", memberships: umpesl("MG", ["circle:B"]) },
  // One ULB Admin per ULB.
  { email: "lucknow.admin@wms.test", first_name: "Lucknow", last_name: "ULB Admin", memberships: umpesl("UA", ["ulb:LKO"]) },
  { email: "etawah.admin@wms.test", first_name: "Etawah", last_name: "ULB Admin", memberships: umpesl("UA", ["ulb:ETW"]) },
  { email: "jhansi.admin@wms.test", first_name: "Jhansi", last_name: "ULB Admin", memberships: umpesl("UA", ["ulb:JHS"]) },
  { email: "bareilly.admin@wms.test", first_name: "Bareilly", last_name: "ULB Admin", memberships: umpesl("UA", ["ulb:BRY"]) },
  // Jhansi staff in the SRS pattern (D.3), from the whole ULB down to a Sub-DMA.
  { email: "jhansi.cr1@wms.test", first_name: "Jhansi", last_name: "Control Room 1", memberships: umpesl("CR", ["ulb:JHS"]) },
  { email: "jhansi.cr2@wms.test", first_name: "Jhansi DMA-01", last_name: "Control Room 2", memberships: umpesl("CR", ["dma:JHS/DMA-01"]) },
  { email: "jhansi.cr3@wms.test", first_name: "Jhansi DMA-02", last_name: "Control Room 3", memberships: umpesl("CR", ["dma:JHS/DMA-02"]) },
  { email: "jhansi.fe1@wms.test", first_name: "Jhansi DMA-01-A", last_name: "Field Engineer 1", memberships: umpesl("FE", ["sub:JHS/DMA-01-A"]) },
  { email: "jhansi.fe2@wms.test", first_name: "Jhansi DMA-01-A+B", last_name: "Field Engineer 2", memberships: umpesl("FE", ["sub:JHS/DMA-01-A", "sub:JHS/DMA-01-B"]) },
  { email: "jhansi.fe3@wms.test", first_name: "Jhansi DMA-03", last_name: "Field Engineer 3", memberships: umpesl("FE", ["dma:JHS/DMA-03"]) },
  { email: "jhansi.viewer@wms.test", first_name: "Jhansi", last_name: "Viewer", memberships: umpesl("VW", ["ulb:JHS"]) },
  // Several ULBs, given by the Super Admin (BR-P-07). Across both Circles,
  // each Circle shows only these ULBs (DL-24).
  { email: "control.multi@wms.test", first_name: "Jhansi + Bareilly", last_name: "Control Room", memberships: umpesl("CR", ["ulb:JHS", "ulb:BRY"]) },
  { email: "viewer.multi@wms.test", first_name: "Etawah + Jhansi", last_name: "Viewer", memberships: umpesl("VW", ["ulb:ETW", "ulb:JHS"]) },
  // The Demo Project: its Super Admin sets Circle A up live, its Management
  // user approves it (AC-UM-03 / 04).
  { email: "demo.sa@wms.test", first_name: "Demo", last_name: "Super Admin", memberships: [{ project: "DEMO", role: "SA" }] },
  { email: "demo.mg@wms.test", first_name: "Demo", last_name: "Management", memberships: [{ project: "DEMO", role: "MG" }] },
  // One sign-in, two Projects, a different role in each (AC-UM-15).
  {
    email: "two.projects@wms.test",
    first_name: "Two",
    last_name: "Projects",
    memberships: [
      { project: "UMPESL", role: "VW", areas: ["ulb:BRY"] },
      { project: "DEMO", role: "PA" },
    ],
  },
  // No Project.
  { email: "unassigned@wms.test", first_name: "No", last_name: "Project", roles: [STAFF_ROLE.name] },
]

export default async function seedWmsTestUsers({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const uam = container.resolve<UAMService>(UAM_MODULE)
  const tenancy = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  const wms = container.resolve<WmsModuleService>(WMS_MODULE)
  const users = container.resolve(Modules.USER)
  const auth = container.resolve(Modules.AUTH)
  const password = process.env.WMS_TEST_PASSWORD || DEFAULT_PASSWORD

  // The read-only staff role (created once, grants reset each run).
  const [staff] = await uam.listRoles({ name: STAFF_ROLE.name })
  const staffId =
    staff?.id ??
    (await uam.createRoles({ name: STAFF_ROLE.name, description: STAFF_ROLE.description, is_active: true })).id
  await uam.setRolePermissions(staffId, STAFF_ROLE.grants)

  const projects = await tenancy.listTenants({ code: PROJECTS })
  if (projects.length < PROJECTS.length) {
    logger.error(
      `[seed-wms-test-users] Projects ${PROJECTS.join(", ")} missing — run seed-tenancy and seed-wms-demo first`
    )
    return
  }
  const projectId = new Map(projects.map((p) => [p.code, p.id]))
  const pathOf = new Map(
    await Promise.all(projects.map(async (p) => [p.code, await areaPathResolver(wms, p.id)] as const))
  )

  for (const spec of WMS_TEST_USERS) {
    // 1. User + email/password login.
    const [existing] = await users.listUsers({ email: spec.email })
    let userId = existing?.id
    if (!userId) {
      userId = (
        await users.createUsers({
          email: spec.email,
          first_name: spec.first_name,
          last_name: spec.last_name,
        })
      ).id
    }
    const identities = await auth.listAuthIdentities({ app_metadata: { user_id: userId } })
    if (identities.length === 0) {
      const { authIdentity, error } = await auth.register("emailpass", {
        body: { email: spec.email, password },
      })
      if (error || !authIdentity) {
        logger.error(`[seed-wms-test-users] ${spec.email}: login not created: ${error}`)
        continue
      }
      await auth.updateAuthIdentities({ id: authIdentity.id, app_metadata: { user_id: userId } })
    }
    await normalizeBetterAuthCredential(
      container,
      auth as AuthModuleMaybeBetterAuth,
      userId,
      spec.email,
      password
    )

    // 2. Platform-wide roles: exactly the listed ones (no WMS role here).
    const wanted: string[] = []
    for (const name of spec.roles ?? []) {
      const [role] = await uam.listRoles({ name })
      if (!role) {
        logger.error(`[seed-wms-test-users] role "${name}" missing — run seed-wms-roles first`)
        continue
      }
      wanted.push(role.id)
    }
    const current = await uam.listUserRoles({ user_id: userId })
    const stale = current.filter((r) => !wanted.includes(r.role_id)).map((r) => r.id)
    if (stale.length) await uam.deleteUserRoles(stale)
    for (const roleId of wanted) {
      if (!current.some((r) => r.role_id === roleId)) {
        await uam.createUserRoles({ user_id: userId, role_id: roleId, assigned_by: "wms-test-seed" })
      }
    }

    // 3. The Project memberships: exactly the listed ones.
    for (const code of PROJECTS) {
      const tenantId = projectId.get(code)!
      const membership = spec.memberships?.find((m) => m.project === code)
      if (!membership) {
        await tenancy.unassignUserTenant(userId, tenantId)
        continue
      }
      const paths = (membership.areas ?? []).map(pathOf.get(code)!)
      validateRoleAssignment({ role: membership.role, paths }, { role: "SA", paths: [] })
      await tenancy.assignUserTenant(userId, tenantId, {
        role: membership.role,
        scopePaths: paths,
        assignedBy: "wms-test-seed",
      })
    }

    const described = (spec.memberships ?? []).map(
      (m) => `${m.project} ${m.role}${m.areas?.length ? ` › ${m.areas.join(", ")}` : ""}`
    )
    logger.info(
      `[seed-wms-test-users] ${spec.email} — ${described.join("; ") || "no Project"}` +
        (spec.roles?.length ? ` (+ ${spec.roles.join(", ")})` : "")
    )
  }
}

/**
 * A lookup from area codes (`circle:B`, `ulb:JHS`, `dma:JHS/DMA-01`,
 * `sub:JHS/DMA-01-A`) to scope paths in the Project (platform-level reads).
 */
async function areaPathResolver(
  wms: WmsModuleService,
  tenantId: string
): Promise<(area: string) => string> {
  const [circles, ulbs, dmas, subs] = await Promise.all([
    wms.listCircles({ tenant_id: tenantId }, { take: null }),
    wms.listUlbs({ tenant_id: tenantId }, { take: null }),
    wms.listDmas({ tenant_id: tenantId }, { take: null }),
    wms.listSubDmas({ tenant_id: tenantId }, { take: null }),
  ])
  const ulbCode = new Map(ulbs.map((u) => [u.id, u.code]))
  const paths = new Map<string, string>([
    ...circles.map((c) => [`circle:${c.code}`, c.scope_path] as const),
    ...ulbs.map((u) => [`ulb:${u.code}`, u.scope_path] as const),
    ...dmas.map((d) => [`dma:${ulbCode.get(d.ulb_id)}/${d.code}`, d.scope_path] as const),
    ...subs.map((s) => [`sub:${ulbCode.get(s.ulb_id)}/${s.code}`, s.scope_path] as const),
  ])
  return (area) => {
    const path = paths.get(area)
    if (!path) {
      throw new Error(`[seed-wms-test-users] no area "${area}" — run seed-wms-demo first`)
    }
    return path
  }
}
