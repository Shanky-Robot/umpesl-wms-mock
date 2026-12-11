import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { POM_MODULE } from "../../../../modules/pom"

/**
 * @route GET /admin/grns/:id
 * @description One dispatch note with its lines.
 *
 * Lines carry `quantity_dispatched` and `quantity_received` together, plus the
 * variance reason: the discrepancy between the two is the whole point of
 * receiving as a separate act from dispatching (FR-16, FR-17), so it has to be
 * visible on the record rather than reconstructed from the ledger.
 *
 * A missing GRN surfaces as a 404 through the global error handler.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const grn = await pom.retrieveGrn(id)
  const lines = await pom.listGrnLines({ grn_id: id })

  res.json({ grn: { ...grn, lines } })
}
