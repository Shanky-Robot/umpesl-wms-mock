import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { SAVED_VIEWS_MODULE } from "../../../../modules/saved-views"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../../lib/api-errors"
import { authContextOf } from "../../../../lib/request-context"
import type { UAMService } from "@cortex/uam"
import type SavedViewsService from "../../../../modules/saved-views/service"

const UpdateSavedViewSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  visibility: z.enum(["private", "shared"]).optional(),
  filter_model: z.record(z.unknown()).optional(),
  sort_model: z.array(z.unknown()).optional(),
  is_pinned: z.boolean().optional(),
})

 
async function getAccessContext(req: MedusaRequest): Promise<{
  userId: string
  roleIds: string[]
} | null> {
  const authUser = authContextOf(req)
  const userId = authUser?.actor_id
  if (!userId) return null
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const roles = await uamService.getUserRoles(userId)
  return { userId, roleIds: roles.map((r) => r.id) }
}

/**
 * GET /admin/saved-views/:id
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const ctx = await getAccessContext(req)
  if (!ctx) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const svc = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)

  if (!(await svc.canViewSavedView(id, ctx))) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Saved view not found", 404)
    return
  }

  const view = await svc.getSavedViewWithPermissions(id)
  res.json({ saved_view: view })
}

/**
 * PATCH /admin/saved-views/:id
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const ctx = await getAccessContext(req)
  if (!ctx) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const svc = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)

  if (!(await svc.canEditSavedView(id, ctx))) {
    sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "You do not have permission to edit this view",
      403,
    )
    return
  }

  try {
    const body = UpdateSavedViewSchema.parse(req.body)
    const view = await svc.updateSavedView(id, body)
    res.json({ saved_view: view })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

/**
 * DELETE /admin/saved-views/:id
 *
 * Only the owner may delete a view (sharees with edit cannot delete).
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const ctx = await getAccessContext(req)
  if (!ctx) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const svc = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)

  const view = await svc.retrieveSavedView(id).catch(() => null)
  if (!view) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Saved view not found", 404)
    return
  }
  if (view.owner_id !== ctx.userId) {
    sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "Only the owner can delete a saved view",
      403,
    )
    return
  }

  await svc.deleteSavedViews(id)
  res.status(204).send()
}
