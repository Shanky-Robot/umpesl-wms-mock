import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { z } from "zod"

import { getActorId } from "../../../lib/actor"
import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { DemandService } from "../../../modules/pom/demand-service"
import { executeReplenishmentRun } from "../../../modules/pom/replenishment-run-service"
import type POMService from "../../../modules/pom/service"
import type { IInventoryService } from "@medusajs/framework/types"

/**
 * Run the replenishment engine, and read past runs (F5.1 §6.2).
 *
 * **`dry_run` is the default.** A run that can create purchase orders is not
 * something to trigger by accident from a URL, and the difference between
 * seeing what the engine would do and having it act must be a deliberate word
 * in the request body.
 */

const TriggerSchema = z.object({
  location_id: z.string().min(1, "A warehouse is required"),
  mode: z.enum(["live", "dry_run"]).optional().default("dry_run"),
  /** Total spend this run may commit; omitted means unbounded. */
  budget_value: z.number().nonnegative().optional(),
})

const ListQuerySchema = z.object({
  location_id: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(20),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route POST /admin/replenishment-runs
 * @description Evaluate every active rule at a warehouse and persist the result.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = TriggerSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const pom = req.scope.resolve<POMService>(POM_MODULE)
  const inventory = req.scope.resolve<IInventoryService>(Modules.INVENTORY)

  const result = await executeReplenishmentRun(
    {
      pom: pom,
      inventory: inventory,
      demand: new DemandService({ pom }),
    },
    {
      location_id: parsed.data.location_id,
      mode: parsed.data.mode,
      budget_value: parsed.data.budget_value ?? null,
      triggered_by: getActorId(req),
    }
  )

  // 200 rather than 201 even though a run row was created: the interesting
  // outcome is the evaluation, and a failed run is still a completed request.
  res.json(result)
}

/**
 * @route GET /admin/replenishment-runs
 * @description Past runs, newest first.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { location_id, limit, offset } = parsed.data

  const pom = req.scope.resolve<POMService>(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (location_id) {
    filters.location_id = location_id
  }

  const [runs, count] = await pom.listAndCountReplenishmentRuns(filters, {
    take: limit,
    skip: offset,
    order: { started_at: "DESC" },
  })

  res.json({ replenishment_runs: runs, count, limit, offset })
}
