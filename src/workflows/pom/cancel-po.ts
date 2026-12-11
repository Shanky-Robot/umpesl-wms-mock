import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import { POM_MODULE } from "../../modules/pom"
import { POM_EVENTS } from "../../modules/pom/types"

interface CancelPOInput {
  purchase_order_id: string
  reason: string
  cancelled_by: string
}

const validateCancellationStep = createStep(
  "validate-cancellation",
  async (input: CancelPOInput, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    const po = await pomService.retrievePurchaseOrder(input.purchase_order_id)

    if (!po) {
      throw new Error(`Purchase order ${input.purchase_order_id} not found`)
    }

    const nonCancellableStatuses = ["delivered", "closed", "cancelled"]
    if (nonCancellableStatuses.includes(po.status as string)) {
      throw new Error(
        `Cannot cancel PO with status ${po.status}. PO is already ${po.status}.`
      )
    }

    if (!input.reason || input.reason.trim() === "") {
      throw new Error("Cancellation reason is required")
    }

    return new StepResponse({ po })
  }
)

const cancelLineItemsStep = createStep(
  "cancel-line-items",
  async (input: { purchase_order_id: string }, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    // Get pending or partially received line items
    const lineItems = await pomService.listPurchaseOrderLineItems({
      purchase_order_id: input.purchase_order_id,
      status: { $in: ["pending", "partially_received"] },
    })

    const previousStatuses = lineItems.map((item) => ({
      id: item.id,
      status: item.status,
    }))

    // Cancel pending line items
    if (lineItems.length > 0) {
      await pomService.updatePurchaseOrderLineItems({
        selector: {
          purchase_order_id: input.purchase_order_id,
          status: { $in: ["pending", "partially_received"] },
        },
        data: { status: "cancelled" },
      })
    }

    return new StepResponse(
      { cancelledCount: lineItems.length },
      previousStatuses
    )
  },
  async (previousStatuses, { container }) => {
    // Compensation: Restore line item statuses
    if (previousStatuses && previousStatuses.length > 0) {
      const pomService = container.resolve(POM_MODULE)

      for (const item of previousStatuses) {
        await pomService.updatePurchaseOrderLineItems({
          selector: { id: item.id },
          data: { status: item.status },
        })
      }
    }
  }
)

const updatePOStatusStep = createStep(
  "update-po-to-cancelled",
  async (
    input: {
      purchase_order_id: string
      reason: string
      cancelled_by: string
    },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const previousPO = await pomService.retrievePurchaseOrder(
      input.purchase_order_id
    )

    const updated = await pomService.updatePurchaseOrders({
      selector: { id: input.purchase_order_id },
      data: {
        status: "cancelled",
        cancelled_at: new Date(),
        cancellation_reason: input.reason,
        metadata: {
          ...((previousPO.metadata as Record<string, unknown>) || {}),
          cancelled_by: input.cancelled_by,
        },
      },
    })

    return new StepResponse(updated[0], {
      id: input.purchase_order_id,
      previousData: {
        status: previousPO.status,
        cancelled_at: previousPO.cancelled_at,
        cancellation_reason: previousPO.cancellation_reason,
        metadata: previousPO.metadata,
      },
    })
  },
  async (compensationData, { container }) => {
    // Compensation: Revert PO status
    if (compensationData) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.updatePurchaseOrders({
        selector: { id: compensationData.id },
        data: compensationData.previousData,
      })
    }
  }
)

const emitCancelledEventStep = createStep(
  "emit-po-cancelled-event",
  async (
    input: {
      purchase_order: Record<string, unknown>
      reason: string
      cancelled_by: string
    },
    { container }
  ) => {
    const eventBus = container.resolve(Modules.EVENT_BUS)

    await eventBus.emit({
      name: POM_EVENTS.PO_CANCELLED,
      data: {
        id: input.purchase_order.id,
        po_number: input.purchase_order.po_number,
        vendor_id: input.purchase_order.vendor_id,
        reason: input.reason,
        cancelled_by: input.cancelled_by,
        cancelled_at: input.purchase_order.cancelled_at,
      },
    })

    return new StepResponse(null)
  }
)

export const cancelPOWorkflow = createWorkflow(
  "cancel-po",
  (input: CancelPOInput) => {
    // Step 1: Validate cancellation
    validateCancellationStep(input)

    // Step 2: Cancel pending line items
    cancelLineItemsStep({
      purchase_order_id: input.purchase_order_id,
    })

    // Step 3: Update PO status
    const cancelledPO = updatePOStatusStep({
      purchase_order_id: input.purchase_order_id,
      reason: input.reason,
      cancelled_by: input.cancelled_by,
    })

    // Step 4: Emit event
    emitCancelledEventStep({
      purchase_order: cancelledPO,
      reason: input.reason,
      cancelled_by: input.cancelled_by,
    })

    return new WorkflowResponse({
      purchase_order: cancelledPO,
    })
  }
)

export default cancelPOWorkflow
