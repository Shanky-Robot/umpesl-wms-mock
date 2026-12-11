import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendError, sendZodError, ApiErrorCode } from "../../../../../lib/api-errors"
import { POM_MODULE } from "../../../../../modules/pom"
import { recordDeliveryWorkflow } from "../../../../../workflows/pom"
import { authContextOf } from "../../../../../lib/request-context"

const CreateDeliverySchema = z.object({
  line_item_id: z.string().min(1, "Line item ID is required"),
  delivery_date: z.string().datetime(),
  quantity_delivered: z.number().positive("Quantity must be positive"),

  // F5.1 §3.1. Without these the workflow receives undefined and the ledger
  // posts the full delivered quantity — including goods the clerk rejected.
  quantity_rejected: z.number().nonnegative().optional().default(0),
  rejection_reason: z.string().optional(),
  batch_no: z.string().optional(),
  expiry_date: z.string().datetime().optional(),
  unit_cost: z.number().nonnegative().optional(),

  delivery_note_number: z.string().optional(),
  quality_check_status: z.enum(["pending", "passed", "failed", "waived"]).optional(),
  quality_check_notes: z.string().optional(),
  notes: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
}).refine(
  (data) => data.quantity_rejected === 0 || Boolean(data.rejection_reason?.trim()),
  {
    message: "A reason is required when any quantity is rejected",
    path: ["rejection_reason"],
  }
)

/**
 * @route GET /admin/purchase-orders/:id/deliveries
 * @description Get all deliveries for a purchase order
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params
  const pomService = req.scope.resolve(POM_MODULE)

  try {
    // Verify PO exists
    await pomService.retrievePurchaseOrder(id)

    const deliveries = await pomService.listPurchaseOrderDeliveries(
      { purchase_order_id: id },
      { order: { delivery_date: "DESC" } }
    )

    res.json({ deliveries })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, `Purchase order ${id} not found`, 404)
  }
}

/**
 * @route POST /admin/purchase-orders/:id/deliveries
 * @description Record a delivery for a purchase order line item
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:receive_delivery
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { id } = req.params

  try {
    const body = CreateDeliverySchema.parse(req.body)

    const receivedBy = authContextOf(req)?.actor_id || "system"

    const { result } = await recordDeliveryWorkflow(req.scope).run({
      input: {
        purchase_order_id: id,
        line_item_id: body.line_item_id,
        delivery_date: new Date(body.delivery_date),
        quantity_delivered: body.quantity_delivered,
        quantity_rejected: body.quantity_rejected,
        rejection_reason: body.rejection_reason,
        batch_no: body.batch_no,
        expiry_date: body.expiry_date ? new Date(body.expiry_date) : undefined,
        unit_cost: body.unit_cost,
        received_by: receivedBy,
        delivery_note_number: body.delivery_note_number,
        quality_check_status: body.quality_check_status,
        quality_check_notes: body.quality_check_notes,
        notes: body.notes,
        metadata: body.metadata,
      },
    })

    res.status(201).json({
      delivery: result.delivery,
      purchase_order: result.purchase_order,
      message: "Delivery recorded successfully",
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    const errorMessage = error instanceof Error ? error.message : "Failed to record delivery"
    sendError(res, ApiErrorCode.INVALID_STATE, errorMessage, 400)
  }
}
