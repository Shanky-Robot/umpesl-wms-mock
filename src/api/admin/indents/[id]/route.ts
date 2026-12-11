import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { POM_MODULE } from "../../../../modules/pom"

/**
 * @route GET /admin/indents/:id
 * @description One indent with its lines.
 *
 * Lines carry `quantity_requested` and `quantity_approved` side by side, so the
 * store can see what the warehouse actually granted rather than a single number
 * that quietly replaced its request (FR-13).
 *
 * A missing indent surfaces as a 404 through the global error handler, which
 * already maps `MedusaError` types — including ones thrown deep in a service.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pom = req.scope.resolve(POM_MODULE)

  const indent = await pom.retrieveIndent(id)
  const lines = await pom.listIndentLines({ indent_id: id })

  res.json({ indent: { ...indent, lines } })
}
