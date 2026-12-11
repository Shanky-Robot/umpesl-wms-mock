import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendError, ApiErrorCode, sendZodError } from "../../../../lib/api-errors"
import purgeDistributionDemo from "../../../../scripts/purge-distribution-demo"
import rebuildDemandProjection from "../../../../scripts/rebuild-demand-projection"
import seedDistributionDemo from "../../../../scripts/seed-distribution-demo"

/**
 * Put the demo back to a known state (FR-31, FR-32).
 *
 * **Only ever touches marked data.** Seeded movements carry `reason = 'SEED'`
 * and seeded masters carry `metadata.seeded = true`, so the purge is a
 * deterministic delete rather than a judgement call about what looked like test
 * data. Anything a person entered by hand during the demo survives — which is
 * the behaviour you want when someone has just spent ten minutes creating a
 * real order to show off.
 *
 * **Refused outright in production.** A reset endpoint reachable on a live
 * system is a data-loss incident waiting for a mis-click, and no confirmation
 * dialog is worth relying on for that. The environment check is the control;
 * the dialog is only a courtesy.
 */

const ResetSchema = z.object({
  /** Must be the literal word, typed by a human. */
  confirm: z.literal("reset"),
})

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (process.env.NODE_ENV === "production") {
    return sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "Demo data cannot be reset on a production system",
      403
    )
  }

  const parsed = ResetSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  try {
    // Purge first, then seed. The other order would leave two overlapping
    // histories briefly, and a failure between them would leave the demo with
    // double the demand and no sign of why.
    await purgeDistributionDemo(req.scope)
    await seedDistributionDemo(req.scope)

    // Third step, and not optional. `item_daily_demand` is a PROJECTION of the
    // ledger, not a second source — the seed writes movements and nothing else,
    // so without this the projection still describes the history that was just
    // deleted. The engine reads the projection, so it would report `no_demand`
    // for every item while the ledger sat full of sales.
    await rebuildDemandProjection(req.scope)

    res.json({
      status: "reset",
      message:
        "Demo data reset: one warehouse, three stores, three months of history, and the demand projection rebuilt.",
    })
  } catch (caught) {
    const message =
      caught instanceof MedusaError || caught instanceof Error
        ? caught.message
        : "Could not reset the demo data"

    return sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
