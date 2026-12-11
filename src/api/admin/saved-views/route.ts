import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { SAVED_VIEWS_MODULE } from "../../../modules/saved-views"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { authContextOf } from "../../../lib/request-context"
import type { UAMService } from "@cortex/uam"
import type SavedViewsService from "../../../modules/saved-views/service"

const PermissionSchema = z.object({
  target_type: z.enum(["user", "role"]),
  target_id: z.string().min(1),
  target_name: z.string().nullable().optional(),
  level: z.enum(["view", "edit"]).optional().default("view"),
})

const CreateSavedViewSchema = z.object({
  resource_key: z.string().min(1, "resource_key is required"),
  name: z.string().min(1, "name is required").max(120),
  visibility: z.enum(["private", "shared"]).optional().default("private"),
  filter_model: z.record(z.unknown()).optional().default({}),
  sort_model: z.array(z.unknown()).optional().default([]),
  is_pinned: z.boolean().optional().default(false),
  permissions: z.array(PermissionSchema).optional().default([]),
})

/**
 * GET /admin/saved-views?resource_key=<key>
 *
 * Returns saved views the current actor can see for the given resource key.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const resourceKey = (req.query.resource_key as string)?.trim()
  if (!resourceKey) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "resource_key query param is required", 400)
    return
  }

  const authUser = authContextOf(req)
  const userId = authUser?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  const savedViewsService = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  const userRoles = await uamService.getUserRoles(userId)
  const roleIds: string[] = userRoles.map((r) => r.id)

  const views = await savedViewsService.listVisibleSavedViews(resourceKey, {
    userId,
    roleIds,
  })

  res.json({ saved_views: views })
}

/**
 * POST /admin/saved-views — create a saved view.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const authUser = authContextOf(req)
  const userId = authUser?.actor_id
  if (!userId) {
    sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
    return
  }

  try {
    const body = CreateSavedViewSchema.parse(req.body)
    const savedViewsService = req.scope.resolve<SavedViewsService>(SAVED_VIEWS_MODULE)

    const view = await savedViewsService.createSavedViewWithPermissions({
      resource_key: body.resource_key,
      name: body.name,
      owner_id: userId,
      visibility: body.visibility,
      filter_model: body.filter_model,
      sort_model: body.sort_model,
      is_pinned: body.is_pinned,
      permissions: body.permissions,
    })

    res.status(201).json({ saved_view: view })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
