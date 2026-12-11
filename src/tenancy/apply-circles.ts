import { generateEntityId } from "@medusajs/framework/utils"
import { joinScopePath } from "@cortex/tenancy"

import {
  CircleStatus,
  type UlbRecord,
  UlbStatus,
  type WmsModuleService,
} from "../modules/wms"
import type { DemoCircle } from "./umpesl-hierarchy"

/** Who the scripts record as maker and checker of seeded set-up. */
export const SEED_ACTOR = "system:seed"

/**
 * Make sure a Project has the given Circles and ULBs, APPROVED — as base
 * data set up at deployment, the way UMPESL signs off its Circle list
 * (DEP-03). Platform-level (unscoped CRUD, no tenant context).
 *
 * Idempotent: Circles and ULBs are matched by code; missing ones are
 * created approved, existing ones renamed to the configured names. An
 * existing ULB is never moved to another Circle (BR-H-08).
 *
 * @param wms - The WMS service.
 * @param tenantId - The Project.
 * @param circles - The set-up to apply.
 * @returns The Project's ULBs by code, and what was created.
 */
export async function applyApprovedCircles(
  wms: WmsModuleService,
  tenantId: string,
  circles: DemoCircle[]
): Promise<{ ulbs: Map<string, UlbRecord>; created: { circles: number; ulbs: number } }> {
  const created = { circles: 0, ulbs: 0 }
  const now = new Date()
  const approved = { approved_by: SEED_ACTOR, approved_at: now }

  const existingCircles = new Map(
    (await wms.listCircles({ tenant_id: tenantId }, { take: null })).map((c) => [c.code, c])
  )
  const existingUlbs = new Map(
    (await wms.listUlbs({ tenant_id: tenantId }, { take: null })).map((u) => [u.code, u])
  )

  for (const spec of circles) {
    let circle = existingCircles.get(spec.code)
    if (!circle) {
      const id = generateEntityId(undefined, "circ")
      circle = await wms.createCircles({
        id,
        scope_path: joinScopePath(null, id),
        tenant_id: tenantId,
        code: spec.code,
        name: spec.name,
        name_hi: spec.name_hi,
        status: CircleStatus.APPROVED,
        submitted_by: SEED_ACTOR,
        submitted_at: now,
        ...approved,
      })
      created.circles++
    } else if (circle.name !== spec.name || circle.name_hi !== spec.name_hi) {
      circle = await wms.updateCircles({ id: circle.id, name: spec.name, name_hi: spec.name_hi })
    }

    for (const u of spec.ulbs) {
      const current = existingUlbs.get(u.code)
      if (current) {
        if (current.name !== u.name || current.name_hi !== u.name_hi) {
          existingUlbs.set(u.code, await wms.updateUlbs({ id: current.id, name: u.name, name_hi: u.name_hi }))
        }
        continue
      }
      const id = generateEntityId(undefined, "ulb")
      const ulb = await wms.createUlbs({
        id,
        tenant_id: tenantId,
        circle_id: circle.id,
        code: u.code,
        name: u.name,
        name_hi: u.name_hi,
        status: UlbStatus.ACTIVE,
        scope_path: joinScopePath(circle.scope_path, id),
        ...approved,
      })
      existingUlbs.set(u.code, ulb)
      created.ulbs++
    }
  }
  return { ulbs: existingUlbs, created }
}
