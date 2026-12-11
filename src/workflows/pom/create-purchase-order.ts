import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { POM_MODULE } from "../../modules/pom"
import { CreatePurchaseOrderInput, CreateLineItemInput, POM_EVENTS } from "../../modules/pom/types"
import { withDomainTransaction } from "../../lib/with-domain-transaction"
import type { EventMetadata } from "../../modules/event-store/types"

interface CreatePurchaseOrderWorkflowInput {
  purchase_order: CreatePurchaseOrderInput
  line_items: Omit<CreateLineItemInput, "purchase_order_id">[]
  metadata: EventMetadata
}

interface CreatePurchaseOrderWorkflowOutput {
  purchase_order: Record<string, unknown>
  line_items: Record<string, unknown>[]
}

const validateInputStep = createStep(
  "validate-po-input",
  async (input: CreatePurchaseOrderWorkflowInput) => {
    // Validate required fields
    if (!input.purchase_order.vendor_id) {
      throw new Error("Vendor ID is required")
    }

    if (!input.purchase_order.expected_delivery_date) {
      throw new Error("Expected delivery date is required")
    }

    if (!input.purchase_order.created_by) {
      throw new Error("Created by user ID is required")
    }

    if (!input.line_items || input.line_items.length === 0) {
      throw new Error("At least one line item is required")
    }

    // Validate line items
    for (const item of input.line_items) {
      if (!item.description) {
        throw new Error("Line item description is required")
      }
      if (!item.quantity_ordered || item.quantity_ordered <= 0) {
        throw new Error("Line item quantity must be greater than 0")
      }
      if (item.unit_price === undefined || item.unit_price < 0) {
        throw new Error("Line item unit price must be non-negative")
      }
    }

    return new StepResponse(input)
  }
)

const createPurchaseOrderStep = createStep(
  "create-purchase-order",
  async (
    input: CreatePurchaseOrderWorkflowInput,
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    // Generate PO number
    const poNumber = await pomService.generatePONumber()

    // Create PO
    const purchaseOrder = await pomService.createPurchaseOrders({
      po_number: poNumber,
      vendor_id: input.purchase_order.vendor_id,
      order_date: input.purchase_order.order_date || new Date(),
      expected_delivery_date: input.purchase_order.expected_delivery_date,
      currency: input.purchase_order.currency || "INR",
      payment_terms: input.purchase_order.payment_terms,
      shipping_address: input.purchase_order.shipping_address,
      billing_address: input.purchase_order.billing_address,
      notes: input.purchase_order.notes,
      created_by: input.purchase_order.created_by,
      contract_id: input.purchase_order.contract_id,
      // Where receiving books the stock. Dropped here previously, so every
      // order raised through the API arrived with no destination.
      location_id: input.purchase_order.location_id,
      metadata: input.purchase_order.metadata,
      status: "draft",
      total_amount: 0,
      version: 1,
    })

    return new StepResponse(purchaseOrder, purchaseOrder.id)
  },
  async (poId, { container }) => {
    // Compensation: Delete the created PO
    if (poId) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.deletePurchaseOrders([poId])
    }
  }
)

const createLineItemsStep = createStep(
  "create-line-items",
  async (
    input: {
      purchase_order_id: string
      line_items: Omit<CreateLineItemInput, "purchase_order_id">[]
    },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const createdItems: Record<string, unknown>[] = []

    for (const item of input.line_items) {
      const totalPrice = Number(item.quantity_ordered) * Number(item.unit_price)

      const lineItem = await pomService.createPurchaseOrderLineItems({
        purchase_order_id: input.purchase_order_id,
        part_id: item.part_id,
        // What receiving moves quantities OF. Same omission as `location_id`.
        inventory_item_id: item.inventory_item_id,
        description: item.description,
        quantity_ordered: item.quantity_ordered,
        quantity_received: 0,
        unit_of_measure: item.unit_of_measure || "EA",
        unit_price: item.unit_price,
        total_price: totalPrice,
        expected_delivery_date: item.expected_delivery_date,
        notes: item.notes,
        metadata: item.metadata,
        status: "pending",
      })

      createdItems.push(lineItem)
    }

    return new StepResponse(
      createdItems,
      createdItems.map((item) => item.id as string)
    )
  },
  async (lineItemIds, { container }) => {
    // Compensation: Delete created line items
    if (lineItemIds && lineItemIds.length > 0) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.deletePurchaseOrderLineItems(lineItemIds)
    }
  }
)

const calculateTotalsStep = createStep(
  "calculate-totals",
  async (
    input: { purchase_order_id: string },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)
    const updatedPO = await pomService.recalculateTotals(input.purchase_order_id)
    return new StepResponse(updatedPO)
  }
)

const emitEventStep = createStep(
  "emit-po-created-event",
  async (
    input: { purchase_order: Record<string, unknown>; metadata: EventMetadata },
    { container }
  ) => {
    await withDomainTransaction(container, input.metadata, async (ctx) => {
      ctx.addEvent({
        aggregateId: input.purchase_order.id as string,
        aggregateType: "purchase_order",
        eventType: POM_EVENTS.PO_CREATED,
        payload: {
          id: input.purchase_order.id,
          po_number: input.purchase_order.po_number,
          vendor_id: input.purchase_order.vendor_id,
          created_by: input.purchase_order.created_by,
          total_amount: input.purchase_order.total_amount,
        },
      })
    })

    return new StepResponse(null)
  }
)

export const createPurchaseOrderWorkflow = createWorkflow(
  "create-purchase-order",
  (input: CreatePurchaseOrderWorkflowInput) => {
    // Step 1: Validate input
    validateInputStep(input)

    // Step 2: Create PO header
    const purchaseOrder = createPurchaseOrderStep(input)

    // Step 3: Create line items
    const lineItems = createLineItemsStep({
      purchase_order_id: purchaseOrder.id,
      line_items: input.line_items,
    })

    // Step 4: Calculate totals
    const updatedPO = calculateTotalsStep({
      purchase_order_id: purchaseOrder.id,
    })

    // Step 5: Emit event
    emitEventStep({ purchase_order: updatedPO, metadata: input.metadata })

    return new WorkflowResponse({
      purchase_order: updatedPO,
      line_items: lineItems,
    } as CreatePurchaseOrderWorkflowOutput)
  }
)

export default createPurchaseOrderWorkflow
