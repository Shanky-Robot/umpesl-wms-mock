import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"

/**
 * GET /admin/users/:id/permissions - Get effective permissions for a user
 * Returns aggregated permissions from all assigned roles
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  try {
    const [permissions, attributes, roles] = await Promise.all([
      uamService.getUserPermissions(id),
      uamService.getUserAttributes(id),
      uamService.getUserRoles(id),
    ])

    res.json({
      user_id: id,
      roles: roles.map((r) => ({ id: r.id, name: r.name })),
      permissions,
      attributes,
    })
  } catch (error) {
    throw error
  }
}
