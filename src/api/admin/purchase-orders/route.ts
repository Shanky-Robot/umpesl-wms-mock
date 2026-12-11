import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { z } from "zod"
import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"
import { createPurchaseOrderWorkflow } from "../../../workflows/pom"
import { authContextOf } from "../../../lib/request-context"

// Validation schemas
const CreateLineItemSchema = z.object({
  part_id: z.string().optional(),
  /*
   * Which stock item this line is for.
   *
   * The column has always existed and the seed populates it, but there was no
   * field here — so Zod stripped it from every request and orders raised
   * through the UI arrived with it null. Receiving then had nothing to move
   * stock OF, and the receipt screen could only report that stock would not
   * move. Optional because a line may legitimately be for something not
   * stocked (a service, a one-off charge).
   */
  inventory_item_id: z.string().optional(),
  description: z.string().min(1, "Description is required"),
  quantity_ordered: z.number().positive("Quantity must be positive"),
  unit_of_measure: z.string().optional().default("EA"),
  unit_price: z.number().nonnegative("Price must be non-negative"),
  expected_delivery_date: z.string().datetime().optional(),
  notes: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
})

const CreatePurchaseOrderSchema = z.object({
  vendor_id: z.string().min(1, "Vendor ID is required"),
  /*
   * Where the goods are being delivered.
   *
   * Same omission as `inventory_item_id` above: the column exists, the seed
   * fills it, and the schema did not accept it. Receiving reads this to know
   * which warehouse to book stock into, so without it a receipt records a
   * document and moves nothing — which is what "no destination" on the Vendor
   * Receipts screen was reporting.
   */
  location_id: z.string().optional(),
  order_date: z.string().datetime().optional(),
  expected_delivery_date: z.string().datetime(),
  currency: z.string().optional().default("INR"),
  payment_terms: z.string().optional(),
  shipping_address: z.record(z.unknown()).optional(),
  billing_address: z.record(z.unknown()).optional(),
  notes: z.string().optional(),
  contract_id: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
  line_items: z.array(CreateLineItemSchema).min(1, "At least one line item is required"),
})

const ListQuerySchema = z.object({
  status: z.string().optional(),
  vendor_id: z.string().optional(),
  from_date: z.string().datetime().optional(),
  to_date: z.string().datetime().optional(),
  limit: z.coerce.number().positive().optional().default(20),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/purchase-orders
 * @description List all purchase orders with filters
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:read
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pomService = req.scope.resolve(POM_MODULE)
    const query = ListQuerySchema.parse(req.query)

    const filters: Record<string, unknown> = {}

    if (query.status) {
      filters.status = query.status
    }

    if (query.vendor_id) {
      filters.vendor_id = query.vendor_id
    }

    if (query.from_date || query.to_date) {
      filters.order_date = {}
      if (query.from_date) {
        (filters.order_date as Record<string, unknown>).$gte = new Date(query.from_date)
      }
      if (query.to_date) {
        (filters.order_date as Record<string, unknown>).$lte = new Date(query.to_date)
      }
    }

    const [purchaseOrders, count] = await Promise.all([
      pomService.listPurchaseOrders(
        filters,
        {
          skip: query.offset,
          take: query.limit,
          order: { created_at: "DESC" },
        }
      ),
      pomService.listAndCountPurchaseOrders(filters).then(([, total]) => total),
    ])

    res.json({
      purchase_orders: purchaseOrders,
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
 * @route POST /admin/purchase-orders
 * @description Create a new purchase order with line items
 *
 * TODO: Integrate Cerbos authorization when UAM module is ready
 * Required permission: pom:purchase_order:create
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = CreatePurchaseOrderSchema.parse(req.body)

    const createdBy = authContextOf(req)?.actor_id || "system"

    const { result } = await createPurchaseOrderWorkflow(req.scope).run({
      input: {
        purchase_order: {
          vendor_id: body.vendor_id,
          order_date: body.order_date ? new Date(body.order_date) : undefined,
          expected_delivery_date: new Date(body.expected_delivery_date),
          currency: body.currency,
          payment_terms: body.payment_terms,
          shipping_address: body.shipping_address,
          billing_address: body.billing_address,
          notes: body.notes,
          created_by: createdBy,
          contract_id: body.contract_id,
          location_id: body.location_id,
          metadata: body.metadata,
        },
        line_items: body.line_items.map((item) => ({
          ...item,
          expected_delivery_date: item.expected_delivery_date
            ? new Date(item.expected_delivery_date)
            : undefined,
        })),
        metadata: {
          user_id: authContextOf(req)?.actor_id ?? "unknown",
          ip: req.ip ?? "unknown",
          user_agent: req.headers["user-agent"] ?? "unknown",
          correlation_id: req.requestId ?? "unknown",
        },
      },
    })

    res.status(201).json({
      purchase_order: result.purchase_order,
      line_items: result.line_items,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    throw error
  }
}
