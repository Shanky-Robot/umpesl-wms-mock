import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import type { UAMService } from "@cortex/uam"

const ListQuerySchema = z.object({
  q: z.string().optional(),
  module: z.string().optional(),
  sensitivity: z.string().optional(),
  category: z.string().optional(),
  is_active: z.coerce.boolean().optional(),
  limit: z.coerce.number().positive().optional().default(100),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

const CreateFieldDefinitionSchema = z.object({
  module: z.string().min(1, "Module is required"),
  field_name: z.string().min(1, "Field name is required"),
  display_name: z.string().min(1, "Display name is required"),
  description: z.string().optional(),
  field_type: z
    .enum([
      "string",
      "number",
      "boolean",
      "date",
      "datetime",
      "json",
      "array",
      "relation",
    ])
    .optional()
    .default("string"),
  sensitivity: z
    .enum(["public", "internal", "confidential", "restricted", "secret"])
    .optional()
    .default("internal"),
  category: z.string().optional(),
  default_permission: z
    .enum(["hidden", "masked", "view", "edit", "full"])
    .optional()
    .default("view"),
  mask_config: z
    .object({
      type: z.enum(["full", "partial", "hash", "custom"]),
      char: z.string().optional(),
      show_first: z.number().optional(),
      show_last: z.number().optional(),
      custom_mask: z.string().optional(),
    })
    .nullable()
    .optional(),
  sort_order: z.number().optional().default(0),
})

/**
 * GET /admin/field-definitions - List field definitions
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const query = ListQuerySchema.parse(req.query)

    const filters: Record<string, unknown> = {}
    if (query.q) filters.q = query.q
    if (query.module) filters.module = query.module
    if (query.sensitivity) filters.sensitivity = query.sensitivity
    if (query.category) filters.category = query.category
    if (query.is_active !== undefined) filters.is_active = query.is_active
    else filters.is_active = true

    const [definitions, count] = await uamService.listAndCountFieldDefinitions(
      filters,
      {
        skip: query.offset,
        take: query.limit,
        order: { module: "ASC", sort_order: "ASC" },
      },
    )

    res.json({
      definitions,
      count,
      limit: query.limit,
      offset: query.offset,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}

/**
 * POST /admin/field-definitions - Create a new field definition
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
    const body = CreateFieldDefinitionSchema.parse(req.body)

    // Check for duplicate
    const existing = await uamService.listFieldDefinitions({
      module: body.module,
      field_name: body.field_name,
    })

    if (existing.length > 0) {
      sendError(res, ApiErrorCode.CONFLICT, `Field definition for '${body.module}.${body.field_name}' already exists`, 409)
      return
    }

    const definition = await uamService.createFieldDefinitions({
      module: body.module,
      field_name: body.field_name,
      display_name: body.display_name,
      description: body.description || null,
      field_type: body.field_type,
      sensitivity: body.sensitivity,
      category: body.category || null,
      default_permission: body.default_permission,
      mask_config: body.mask_config || null,
      is_active: true,
      sort_order: body.sort_order,
    })

    res.status(201).json({ definition })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
