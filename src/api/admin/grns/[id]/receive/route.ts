import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"

import { getActorId } from "../../../../../lib/actor"
import { sendZodError } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"
import { receiveGrnWorkflow } from "../../../../../workflows/pom/distribution"

/**
 * Store receipt of a dispatched GRN (F4.1 §6.2, FR-16, FR-17).
 *
 * A quantity differing from what was dispatched requires a reason — in either
 * direction. Receiving less than was sent and receiving more are both facts
 * someone will need to explain later, and the ledger is where that explanation
 * has to live.
 */
const ReceiveSchema = z.object({
  lines: z
    .array(
      z.object({
        inventory_item_id: z.string().min(1),
        quantity_received: z
          .number()
          .nonnegative("Received quantity cannot be negative"),
        variance_reason: z.string().optional(),
      })
    )
    .min(1, "Nothing to receive"),
})

/**
 * @route POST /admin/grns/:id/receive
 * @description Record what actually arrived and credit the store's balance.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ReceiveSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }

  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const existing = await pom.retrieveGrn(id)

  await receiveGrnWorkflow(req.scope).run({
    input: {
      grn_id: id,
      to_location_id: existing.to_location_id as string,
      lines: parsed.data.lines,
      received_by: getActorId(req),
    },
  })

  const grn = await pom.retrieveGrn(id)
  const lines = await pom.listGrnLines({ grn_id: id })

  res.json({ grn: { ...grn, lines } })
}
