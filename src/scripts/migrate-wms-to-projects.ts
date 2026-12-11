import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  TENANCY_MODULE,
  type TenancyModuleService,
  TenantStatus,
} from "@cortex/tenancy"
import { UAM_MODULE, type UAMService } from "@cortex/uam"

import { PLATFORM_ADMIN_ROLE } from "../lib/tenancy/tenant-context"
import { WMS_MODULE, type UlbRecord, type WmsModuleService } from "../modules/wms"
import { validateRoleAssignment, type WmsRoleCode } from "../modules/wms/roles"
import { applyApprovedCircles } from "../tenancy/apply-circles"
import { LEGACY_CIRCLES, UMPESL_PLATFORM } from "../tenancy/umpesl-hierarchy"

/**
 * One-time move of the PoC data, where each ULB was a tenant, into the SRS
 * model, where the PROJECT is the tenant and ULBs live inside it:
 *
 * 1. The UMPESL Project and its Circles / ULBs (approved) are set up.
 * 2. Every WMS row of a ULB tenant moves into the Project: its `tenant_id`
 *    becomes the Project, it records its `ulb_id`, and its scope path gains
 *    the `circle/ulb` prefix. Unplaced consumers and meters sit at ULB level.
 * 3. Every membership of a ULB tenant becomes a membership of the Project
 *    with an SRS role (ULB Admin → UA, Operator → CR, Field Engineer → FE,
 *    Viewer → VW) and the same area under that ULB; a role whose level rules
 *    the old area breaks falls back to Viewer.
 * 4. Platform administrators get a Super Admin membership of the Project
 *    (DEP-04: the first UMPESL Super Admin is set up at deployment), since
 *    they no longer see Project data without one (DL-19).
 * 5. The old ULB tenants are suspended, and `ulb_id` becomes NOT NULL.
 *
 * Idempotent: rows and memberships already moved are left alone. Run after
 * `npx medusa db:migrate` and seed-wms-roles:
 *
 *   npx medusa exec ./src/scripts/migrate-wms-to-projects.ts
 */

const ACTOR = "system:migration"

/** PoC role name → SRS role code. */
const ROLE_BY_LEGACY_NAME: Record<string, WmsRoleCode> = {
  "ULB Admin": "UA",
  Operator: "CR",
  "Field Engineer": "FE",
  Viewer: "VW",
}

const NETWORK_TABLES = ["wms_dma", "wms_sub_dma", "wms_consumer", "wms_smart_meter"]

/** The knex connection Medusa registers (only `raw` is used). */
interface Knex {
  raw: (sql: string, bindings?: unknown[]) => Promise<{ rowCount?: number; rows?: unknown[] }>
}

export default async function migrateWmsToProjects({ container }: ExecArgs) {
  const tenancy = container.resolve<TenancyModuleService>(TENANCY_MODULE)
  const wms = container.resolve<WmsModuleService>(WMS_MODULE)
  const uam = container.resolve<UAMService>(UAM_MODULE)
  const db = container.resolve<Knex>(ContainerRegistrationKeys.PG_CONNECTION)

  await tenancy.applySeed(UMPESL_PLATFORM)
  const [project] = await tenancy.listTenants({ code: "UMPESL" })
  const { ulbs } = await applyApprovedCircles(wms, project.id, LEGACY_CIRCLES)
  const legacy = LEGACY_CIRCLES.flatMap((c) => c.ulbs)
  const legacyRoleOf = await legacyRoleLookup(uam)

  for (const spec of legacy) {
    const [old] = await tenancy.listTenants({ code: spec.legacyTenantCode })
    const ulb = ulbs.get(spec.code)
    if (!old || !ulb) continue
    const moved = await moveRows(db, old.id, project.id, ulb)
    const people = await moveMemberships(tenancy, legacyRoleOf, old.id, project.id, ulb)
    if (old.status !== TenantStatus.SUSPENDED) {
      await tenancy.updateTenants({ id: old.id, status: TenantStatus.SUSPENDED })
    }
    console.log(
      `[migrate-wms] ${spec.legacyTenantCode} → UMPESL / ${ulb.code}: ${moved} rows, ${people} memberships`
    )
  }

  const admins = await givePlatformAdminsMembership(tenancy, uam, project.id)
  console.log(`[migrate-wms] ${admins} platform administrator(s) given a Super Admin membership`)

  for (const table of NETWORK_TABLES) {
    await db.raw(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM "${table}" WHERE "ulb_id" IS NULL) THEN ALTER TABLE "${table}" ALTER COLUMN "ulb_id" SET NOT NULL; END IF; END $$;`
    )
  }
  console.log("[migrate-wms] done")
}

/** Move one old ULB tenant's WMS rows into the Project, under `ulb`. */
async function moveRows(db: Knex, oldTenantId: string, projectId: string, ulb: UlbRecord) {
  let total = 0
  for (const table of NETWORK_TABLES) {
    const result = await db.raw(
      `UPDATE "${table}" SET "tenant_id" = ?, "ulb_id" = ?,
         "scope_path" = CASE WHEN "scope_path" IS NULL OR "scope_path" = '' THEN ? ELSE ? || '/' || "scope_path" END
       WHERE "tenant_id" = ?`,
      [projectId, ulb.id, ulb.scope_path, ulb.scope_path, oldTenantId]
    )
    total += result.rowCount ?? 0
  }
  return total
}

/**
 * Each person's PoC role as an SRS code, read from the role ASSIGNMENTS —
 * seed-wms-roles switches the PoC roles off, and UAM's role lookups skip
 * inactive roles.
 */
async function legacyRoleLookup(uam: UAMService): Promise<(userId: string) => WmsRoleCode> {
  const byUser = new Map<string, WmsRoleCode>()
  for (const [name, code] of Object.entries(ROLE_BY_LEGACY_NAME)) {
    const roles = await uam.listRoles({ name }, { select: ["id"] })
    if (roles.length === 0) continue
    const holders = await uam.listUserRoles(
      { role_id: roles.map((r) => r.id) },
      { select: ["user_id"], take: null }
    )
    for (const h of holders) {
      if (!byUser.has(h.user_id)) byUser.set(h.user_id, code)
    }
  }
  return (userId) => byUser.get(userId) ?? "VW"
}

/** Turn the old tenant's memberships into Project memberships with SRS roles. */
async function moveMemberships(
  tenancy: TenancyModuleService,
  legacyRoleOf: (userId: string) => WmsRoleCode,
  oldTenantId: string,
  projectId: string,
  ulb: UlbRecord
) {
  const memberships = await tenancy.listTenantMemberships({ tenant_id: oldTenantId }, { take: null })
  for (const m of memberships) {
    const old = [...(m.scope_paths ?? [])]
    const paths = old.length === 0 ? [ulb.scope_path] : old.map((p) => `${ulb.scope_path}/${p}`)
    const mapped = legacyRoleOf(m.user_id)
    const role = fitsLevels(mapped, paths) ? mapped : "VW"
    await tenancy.assignUserTenant(m.user_id, projectId, { role, scopePaths: paths, assignedBy: ACTOR })
    await tenancy.unassignUserTenant(m.user_id, oldTenantId)
  }
  return memberships.length
}

/** Whether a role's level rules accept the paths (as a Super Admin would assign). */
function fitsLevels(role: WmsRoleCode, paths: string[]): boolean {
  try {
    validateRoleAssignment({ role, paths }, { role: "SA", paths: [] })
    return true
  } catch {
    return false
  }
}

/** Platform administrators without a Project membership get Super Admin in it. */
async function givePlatformAdminsMembership(
  tenancy: TenancyModuleService,
  uam: UAMService,
  projectId: string
) {
  const [role] = await uam.listRoles({ name: PLATFORM_ADMIN_ROLE }, { select: ["id"] })
  if (!role) return 0
  const holders = await uam.listUserRoles({ role_id: role.id }, { select: ["user_id"], take: null })
  const userIds = [...new Set(holders.map((h) => h.user_id))]
  const members = await tenancy.getMembershipsForUsers(userIds, projectId)
  let given = 0
  for (const userId of userIds) {
    if (members.has(userId)) continue
    await tenancy.assignUserTenant(userId, projectId, { role: "SA", scopePaths: [], assignedBy: ACTOR })
    given++
  }
  return given
}
