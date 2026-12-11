import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { SAVED_VIEWS_MODULE } from "../../../../../modules/saved-views"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { authContextOf } from "../../../../../lib/request-context"
import type SavedViewsService from "../../../../../modules/saved-views/service"

const PermissionSchema = z.object({
  target_type: z.enum(["user", "role"]),
  target_id: z.string().min(1),
  target_name: z.string().nullable().optional(),
  level: z.enum(["view", "edit"]).optional().default("view"),
})

const ReplacePermissionsSchema = z.object({
  permissions: z.array(PermissionSchema),
})

/**
 * PUT /admin/saved-views/:id/permissions
 *
 * Replaces the entire permission set for a view. Only the owner may share.
 * Sets visibility to "shared" if any permissions are provided, "private"
 * otherwise.
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  const authUser = authContextOf(req)
  const userId = authUser?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const svc = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)

  const view = await svc.retrieveSavedView(id).catch(() => null)
  if (!view) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Saved view not found", 404)
    return
  }
  if (view.owner_id !== userId) {
    sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "Only the owner can share a saved view",
      403,
    )
    return
  }

  try {
    const body = ReplacePermissionsSchema.parse(req.body)
    await svc.replacePermissions(id, body.permissions)
    // Toggle visibility based on whether any sharees remain
    const visibility = body.permissions.length > 0 ? "shared" : "private"
    if (view.visibility !== visibility) {
      await svc.updateSavedView(id, { visibility })
    }
    const updated = await svc.getSavedViewWithPermissions(id)
    res.json({ saved_view: updated })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
