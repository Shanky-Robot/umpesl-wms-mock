import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/users/:id/roles - Get all roles assigned to a user
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const roles = await uamService.getUserRoles(id)
    res.json({ roles })
  } catch (error) {
    throw error
  }
}
