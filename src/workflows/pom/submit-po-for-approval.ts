import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { POM_MODULE } from "../../modules/pom"
import { POM_EVENTS } from "../../modules/pom/types"
import { withDomainTransaction } from "../../lib/with-domain-transaction"
import type { EventMetadata } from "../../modules/event-store/types"

interface SubmitPOForApprovalInput {
  purchase_order_id: string
  submitter_id: string
  metadata: EventMetadata
}

const validatePOForSubmissionStep = createStep(
  "validate-po-for-submission",
  async (input: SubmitPOForApprovalInput, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    const po = await pomService.retrievePurchaseOrder(input.purchase_order_id)

    if (!po) {
      throw new Error(`Purchase order ${input.purchase_order_id} not found`)
    }

    if (po.status !== "draft") {
      throw new Error(
        `Cannot submit PO with status ${po.status}. Only draft POs can be submitted.`
      )
    }

    if (po.created_by !== input.submitter_id) {
      throw new Error("Only the PO creator can submit it for approval.")
    }

    // Check if PO has line items
    const lineItems = await pomService.listPurchaseOrderLineItems({
      purchase_order_id: input.purchase_order_id,
    })

    if (lineItems.length === 0) {
      throw new Error("Cannot submit PO without line items.")
    }

    // Check if total amount is calculated
    if (Number(po.total_amount) <= 0) {
      throw new Error("Cannot submit PO with zero or negative total amount.")
    }

    return new StepResponse({ po, lineItems })
  }
)

const createApprovalRequestStep = createStep(
  "create-approval-request",
  async (
    input: { purchase_order_id: string },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    // Create approval request - approver_id will be assigned by approval workflow
    const approval = await pomService.createPurchaseOrderApprovals({
      purchase_order_id: input.purchase_order_id,
      approver_id: "", // To be assigned
      approval_level: 1,
      status: "pending",
    })

    return new StepResponse(approval, approval.id)
  },
  async (approvalId, { container }) => {
    // Compensation: Delete approval request
    if (approvalId) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.deletePurchaseOrderApprovals([approvalId])
    }
  }
)

const updatePOStatusStep = createStep(
  "update-po-status-to-submitted",
  async (
    input: { purchase_order_id: string },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const updated = await pomService.updatePurchaseOrders({
      selector: { id: input.purchase_order_id },
      data: { status: "submitted" },
    })

    return new StepResponse(updated[0], {
      id: input.purchase_order_id,
      previousStatus: "draft" as const,
    })
  },
  async (compensationData, { container }) => {
    // Compensation: Revert status to draft
    if (compensationData) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.updatePurchaseOrders({
        selector: { id: compensationData.id },
        data: { status: compensationData.previousStatus },
      })
    }
  }
)

const emitSubmittedEventStep = createStep(
  "emit-po-submitted-event",
  async (
    input: { purchase_order: Record<string, unknown>; metadata: EventMetadata },
    { container }
  ) => {
    await withDomainTransaction(container, input.metadata, async (ctx) => {
      ctx.addEvent({
        aggregateId: input.purchase_order.id as string,
        aggregateType: "purchase_order",
        eventType: POM_EVENTS.PO_SUBMITTED,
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

export const submitPOForApprovalWorkflow = createWorkflow(
  "submit-po-for-approval",
  (input: SubmitPOForApprovalInput) => {
    // Step 1: Validate PO can be submitted
    validatePOForSubmissionStep(input)

    // Step 2: Create approval request
    createApprovalRequestStep({
      purchase_order_id: input.purchase_order_id,
    })

    // Step 3: Update PO status
    const updatedPO = updatePOStatusStep({
      purchase_order_id: input.purchase_order_id,
    })

    // Step 4: Emit event
    emitSubmittedEventStep({ purchase_order: updatedPO, metadata: input.metadata })

    return new WorkflowResponse({ purchase_order: updatedPO })
  }
)

export default submitPOForApprovalWorkflow
