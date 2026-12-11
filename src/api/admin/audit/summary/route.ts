import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/audit/summary - Audit summary stats for dashboard cards
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const summary = await uamService.getAuditSummary()
  res.json({ summary })
}
