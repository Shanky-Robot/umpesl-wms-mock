import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import { POM_MODULE } from "../../modules/pom"
import { MovementType } from "../../modules/pom/models/stock-movement"
import { resolveStockLedger } from "../../modules/pom/stock-ledger-factory"
import { CreateDeliveryInput, POM_EVENTS } from "../../modules/pom/types"

type RecordDeliveryInput = CreateDeliveryInput

const validateDeliveryStep = createStep(
  "validate-delivery",
  async (input: RecordDeliveryInput, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    // Validate PO exists and is in correct status
    const po = await pomService.retrievePurchaseOrder(input.purchase_order_id)

    if (!po) {
      throw new Error(`Purchase order ${input.purchase_order_id} not found`)
    }

    const validStatuses = ["approved", "in_progress", "partially_delivered"]
    if (!validStatuses.includes(po.status as string)) {
      throw new Error(
        `Cannot record delivery for PO with status ${po.status}. PO must be approved or in progress.`
      )
    }

    // Validate line item exists
    const lineItem = await pomService.retrievePurchaseOrderLineItem(
      input.line_item_id
    )

    if (!lineItem) {
      throw new Error(`Line item ${input.line_item_id} not found`)
    }

    if (lineItem.purchase_order_id !== input.purchase_order_id) {
      throw new Error("Line item does not belong to the specified PO")
    }

    if (lineItem.status === "cancelled") {
      throw new Error("Cannot record delivery for a cancelled line item")
    }

    // Validate delivery quantity
    const remainingQuantity =
      Number(lineItem.quantity_ordered) - Number(lineItem.quantity_received)

    if (input.quantity_delivered <= 0) {
      throw new Error("Delivery quantity must be greater than 0")
    }

    if (input.quantity_delivered > remainingQuantity) {
      throw new Error(
        `Delivery quantity (${input.quantity_delivered}) exceeds remaining quantity (${remainingQuantity})`
      )
    }

    return new StepResponse({ po, lineItem, remainingQuantity })
  }
)

const createDeliveryRecordStep = createStep(
  "create-delivery-record",
  async (input: RecordDeliveryInput, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    const delivery = await pomService.createPurchaseOrderDeliveries({
      purchase_order_id: input.purchase_order_id,
      line_item_id: input.line_item_id,
      delivery_date: input.delivery_date,
      quantity_delivered: input.quantity_delivered,
      received_by: input.received_by,
      delivery_note_number: input.delivery_note_number,
      quality_check_status: input.quality_check_status || "pending",
      quality_check_notes: input.quality_check_notes,
      notes: input.notes,
      metadata: input.metadata,
    })

    return new StepResponse(delivery, delivery.id)
  },
  async (deliveryId, { container }) => {
    // Compensation: Delete delivery record
    if (deliveryId) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.deletePurchaseOrderDeliveries([deliveryId])
    }
  }
)

/**
 * Post the receipt to the stock ledger (F5.1 §0.1).
 *
 * **This step did not exist and should have.** F4.1's spec planned it; without
 * it a vendor delivery updated the PO and never touched warehouse stock, so
 * on-hand did not reflect anything the warehouse bought. The replenishment
 * engine reads that position, which is why this is fixed before any engine work.
 *
 * Posts `quantity_delivered − quantity_rejected`: rejected goods are physically
 * present and not sellable, and counting them is how an engine concludes it has
 * cover it does not have.
 *
 * Skipped, not failed, where the PO predates F5.1 and carries no destination or
 * inventory item — the goods did arrive, and refusing to record that would be
 * worse than recording it as unposted. `ledger_posted` on the delivery makes the
 * gap queryable rather than invisible.
 */
const postReceiptToLedgerStep = createStep(
  "post-receipt-to-ledger",
  async (
    input: {
      delivery_id: string
      purchase_order_id: string
      line_item_id: string
      quantity_delivered: number
      quantity_rejected?: number
      received_by: string
      delivery_date: Date
      unit_cost?: number
    },
    { container }
  ) => {
    const pom = container.resolve(POM_MODULE)

    const po = await pom.retrievePurchaseOrder(input.purchase_order_id)
    const line = await pom.retrievePurchaseOrderLineItem(input.line_item_id)

    const locationId = po?.location_id as string | null
    const inventoryItemId = (line?.inventory_item_id ??
      line?.part_id) as string | null

    if (!locationId || !inventoryItemId) {
      await pom.updatePurchaseOrderDeliveries({
        id: input.delivery_id,
        ledger_posted: false,
      })
      return new StepResponse(
        { posted: false, movement_id: null as string | null },
        null as { movement_id: string; delivery_id: string } | null
      )
    }

    const sellable =
      input.quantity_delivered - (input.quantity_rejected ?? 0)

    if (sellable <= 0) {
      await pom.updatePurchaseOrderDeliveries({
        id: input.delivery_id,
        ledger_posted: false,
      })
      return new StepResponse(
        { posted: false, movement_id: null as string | null },
        null as { movement_id: string; delivery_id: string } | null
      )
    }

    const ledger = resolveStockLedger(container)
    const movement = await ledger.record({
      inventory_item_id: inventoryItemId,
      location_id: locationId,
      quantity: sellable,
      movement_type: MovementType.PO_RECEIPT,
      occurred_at: input.delivery_date,
      created_by: input.received_by,
      reference_type: "purchase_order",
      reference_id: input.purchase_order_id,
      unit_cost: input.unit_cost,
    })

    await pom.updatePurchaseOrderDeliveries({
      id: input.delivery_id,
      ledger_posted: true,
    })

    return new StepResponse(
      { posted: true, movement_id: movement.id as string | null },
      {
        movement_id: movement.id as string,
        delivery_id: input.delivery_id,
      } as { movement_id: string; delivery_id: string } | null
    )
  },
  async (
    undo: { movement_id: string; delivery_id: string } | null | undefined,
    { container }
  ) => {
    if (!undo?.movement_id) {
      return
    }
    // Reversed, never deleted: the ledger records what was attempted (§6.4).
    const ledger = resolveStockLedger(container)
    await ledger.reverse(undo.movement_id, "vendor receipt rolled back")

    const pom = container.resolve(POM_MODULE)
    await pom.updatePurchaseOrderDeliveries({
      id: undo.delivery_id,
      ledger_posted: false,
    })
  }
)

/**
 * Capture the measured lead time for this vendor-item (F5.1 §3.8).
 *
 * The observation is the whole basis of the safety-stock calculation, and it is
 * only knowable by watching an order arrive. An order received without one is a
 * data point gone permanently, which is why capture ships before anything
 * consumes it.
 *
 * Recorded for manual orders too (FR-45) — a manually bought item still teaches
 * the engine, and excluding them would bias the measured spread toward whatever
 * the engine happened to order.
 */
const captureLeadTimeObservationStep = createStep(
  "capture-lead-time-observation",
  async (
    input: {
      purchase_order_id: string
      line_item_id: string
      delivery_date: Date
      remaining_after: number
    },
    { container }
  ) => {
    const pom = container.resolve(POM_MODULE)

    const po = await pom.retrievePurchaseOrder(input.purchase_order_id)
    const line = await pom.retrievePurchaseOrderLineItem(input.line_item_id)

    // `order_date` rather than a submit timestamp: the PO model has none, and
    // the order date is the only point that reliably precedes delivery. Noted in
    // the spec — a true submit timestamp would measure the vendor's wait more
    // precisely and is worth adding when the PO gains an `origin`-aware flow.
    const submittedAt = po?.order_date as Date | null
    const inventoryItemId = (line?.inventory_item_id ??
      line?.part_id) as string | null

    // No submit date means no measurable wait. Recording a zero would be worse
    // than recording nothing: it would drag the vendor's mean down silently.
    if (!submittedAt || !inventoryItemId) {
      return new StepResponse({ captured: false }, null as string | null)
    }

    const existing = await pom.listVendorLeadTimeObservations({
      purchase_order_id: input.purchase_order_id,
      inventory_item_id: inventoryItemId,
    })

    // First receipt is what the buyer actually waited for; later instalments
    // update completion rather than adding a second observation.
    if (existing.length > 0) {
      if (input.remaining_after <= 0) {
        await pom.updateVendorLeadTimeObservations({
          id: existing[0].id,
          full_receipt_at: input.delivery_date,
          was_complete: true,
        })
      }
      return new StepResponse({ captured: false }, null as string | null)
    }

    const days = Math.max(
      0,
      Math.round(
        (new Date(input.delivery_date).getTime() -
          new Date(submittedAt).getTime()) /
          86_400_000
      )
    )

    const observation = await pom.createVendorLeadTimeObservations({
      vendor_id: po.vendor_id,
      inventory_item_id: inventoryItemId,
      purchase_order_id: input.purchase_order_id,
      submitted_at: submittedAt,
      first_receipt_at: input.delivery_date,
      full_receipt_at: input.remaining_after <= 0 ? input.delivery_date : null,
      lead_time_days: days,
      was_complete: input.remaining_after <= 0,
      po_origin: (po.origin as string) ?? "manual",
    })

    const created = Array.isArray(observation) ? observation[0] : observation
    return new StepResponse(
      { captured: true },
      created.id as string | null
    )
  },
  async (observationId: string | null | undefined, { container }) => {
    if (!observationId) {
      return
    }
    const pom = container.resolve(POM_MODULE)
    await pom.deleteVendorLeadTimeObservations([observationId])
  }
)

const updateLineItemStep = createStep(
  "update-line-item-quantity",
  async (
    input: {
      line_item_id: string
      quantity_delivered: number
      delivery_date: Date
    },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const lineItem = await pomService.retrievePurchaseOrderLineItem(
      input.line_item_id
    )

    const previousData = {
      quantity_received: lineItem.quantity_received,
      status: lineItem.status,
      actual_delivery_date: lineItem.actual_delivery_date,
    }

    const newQuantityReceived =
      Number(lineItem.quantity_received) + input.quantity_delivered
    const isFullyReceived =
      newQuantityReceived >= Number(lineItem.quantity_ordered)

    const updated = await pomService.updatePurchaseOrderLineItems({
      selector: { id: input.line_item_id },
      data: {
        quantity_received: newQuantityReceived,
        status: isFullyReceived ? "received" : "partially_received",
        actual_delivery_date: isFullyReceived ? input.delivery_date : null,
      },
    })

    return new StepResponse(updated[0], {
      id: input.line_item_id,
      previousData,
    })
  },
  async (compensationData, { container }) => {
    // Compensation: Revert line item
    if (compensationData) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.updatePurchaseOrderLineItems({
        selector: { id: compensationData.id },
        data: compensationData.previousData,
      })
    }
  }
)

const updatePODeliveryStatusStep = createStep(
  "update-po-delivery-status",
  async (input: { purchase_order_id: string }, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    const previousPO = await pomService.retrievePurchaseOrder(
      input.purchase_order_id
    )
    const previousStatus = previousPO.status

    // Get all non-cancelled line items
    const lineItems = await pomService.listPurchaseOrderLineItems({
      purchase_order_id: input.purchase_order_id,
      status: { $ne: "cancelled" },
    })

    const allReceived = lineItems.every((item) => item.status === "received")
    const someReceived = lineItems.some(
      (item) =>
        item.status === "received" || item.status === "partially_received"
    )

    let newStatus: "delivered" | "partially_delivered" | "in_progress"
    if (allReceived) {
      newStatus = "delivered"
    } else if (someReceived) {
      newStatus = "partially_delivered"
    } else {
      newStatus = "in_progress"
    }

    const updated = await pomService.updatePurchaseOrders({
      selector: { id: input.purchase_order_id },
      data: {
        status: newStatus,
        actual_delivery_date: allReceived ? new Date() : null,
      },
    })

    return new StepResponse(updated[0], {
      id: input.purchase_order_id,
      previousStatus,
      previousActualDeliveryDate: previousPO.actual_delivery_date,
    })
  },
  async (compensationData, { container }) => {
    // Compensation: Revert PO status
    if (compensationData) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.updatePurchaseOrders({
        selector: { id: compensationData.id },
        data: {
          status: compensationData.previousStatus,
          actual_delivery_date: compensationData.previousActualDeliveryDate,
        },
      })
    }
  }
)

const emitDeliveryEventStep = createStep(
  "emit-delivery-event",
  async (
    input: {
      delivery: Record<string, unknown>
      purchase_order: Record<string, unknown>
    },
    { container }
  ) => {
    const eventBus = container.resolve(Modules.EVENT_BUS)

    // Emit delivery recorded event
    await eventBus.emit({
      name: POM_EVENTS.DELIVERY_RECORDED,
      data: {
        delivery_id: input.delivery.id,
        purchase_order_id: input.purchase_order.id,
        po_number: input.purchase_order.po_number,
        quantity_delivered: input.delivery.quantity_delivered,
        received_by: input.delivery.received_by,
      },
    })

    // Emit PO status event if applicable
    if (input.purchase_order.status === "delivered") {
      await eventBus.emit({
        name: POM_EVENTS.PO_DELIVERED,
        data: {
          id: input.purchase_order.id,
          po_number: input.purchase_order.po_number,
          vendor_id: input.purchase_order.vendor_id,
        },
      })
    } else if (input.purchase_order.status === "partially_delivered") {
      await eventBus.emit({
        name: POM_EVENTS.PO_PARTIALLY_DELIVERED,
        data: {
          id: input.purchase_order.id,
          po_number: input.purchase_order.po_number,
          vendor_id: input.purchase_order.vendor_id,
        },
      })
    }

    return new StepResponse(null)
  }
)

export const recordDeliveryWorkflow = createWorkflow(
  "record-delivery",
  (input: RecordDeliveryInput) => {
    // Step 1: Validate delivery
    validateDeliveryStep(input)

    // Step 2: Create delivery record
    const delivery = createDeliveryRecordStep(input)

    // Step 3: Post to the stock ledger. Before the document is advanced, so a
    // ledger failure unwinds the delivery rather than leaving a PO that claims
    // stock arrived which never reached the warehouse position.
    const ledgerInput = transform({ input, delivery }, (data) => ({
      delivery_id: data.delivery.id as string,
      purchase_order_id: data.input.purchase_order_id,
      line_item_id: data.input.line_item_id,
      quantity_delivered: data.input.quantity_delivered,
      quantity_rejected: data.input.quantity_rejected ?? 0,
      received_by: data.input.received_by,
      delivery_date: data.input.delivery_date,
      unit_cost: data.input.unit_cost,
    }))
    postReceiptToLedgerStep(ledgerInput)

    // Step 4: Update line item quantities
    const lineResult = updateLineItemStep({
      line_item_id: input.line_item_id,
      quantity_delivered: input.quantity_delivered,
      delivery_date: input.delivery_date,
    })

    // Step 5: Measure the vendor's lead time. After the line update so the
    // remaining quantity says whether this receipt completed the order.
    const observationInput = transform(
      { input, lineResult },
      (data) => ({
        purchase_order_id: data.input.purchase_order_id,
        line_item_id: data.input.line_item_id,
        delivery_date: data.input.delivery_date,
        // `updateLineItemStep` returns the updated LINE ITEM, not a summary —
        // reading a `remaining_quantity` that never existed silently defaulted
        // to 0 and marked every first receipt complete.
        remaining_after: Math.max(
          0,
          Number(
            (data.lineResult as { quantity_ordered?: number })
              ?.quantity_ordered ?? 0
          ) -
            Number(
              (data.lineResult as { quantity_received?: number })
                ?.quantity_received ?? 0
            )
        ),
      })
    )
    captureLeadTimeObservationStep(observationInput)

    // Step 6: Update PO delivery status
    const updatedPO = updatePODeliveryStatusStep({
      purchase_order_id: input.purchase_order_id,
    })

    // Step 7: Emit events
    emitDeliveryEventStep({
      delivery,
      purchase_order: updatedPO,
    })

    return new WorkflowResponse({
      delivery,
      purchase_order: updatedPO,
    })
  }
)

export default recordDeliveryWorkflow
