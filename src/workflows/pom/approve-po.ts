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

interface ApprovePOInput {
  purchase_order_id: string
  approver_id: string
  decision: "approved" | "rejected"
  comments?: string
  metadata: EventMetadata
}

const validateApprovalStep = createStep(
  "validate-approval",
  async (input: ApprovePOInput, { container }) => {
    const pomService = container.resolve(POM_MODULE)

    const po = await pomService.retrievePurchaseOrder(input.purchase_order_id)

    if (!po) {
      throw new Error(`Purchase order ${input.purchase_order_id} not found`)
    }

    if (po.status !== "submitted") {
      throw new Error(
        `Cannot approve/reject PO with status ${po.status}. PO must be in submitted status.`
      )
    }

    // Check for pending approval
    const approvals = await pomService.listPurchaseOrderApprovals({
      purchase_order_id: input.purchase_order_id,
      status: "pending",
    })

    if (approvals.length === 0) {
      throw new Error("No pending approval found for this PO.")
    }

    return new StepResponse({ po, approval: approvals[0] })
  }
)

const updateApprovalRecordStep = createStep(
  "update-approval-record",
  async (
    input: {
      approval_id: string
      approver_id: string
      decision: "approved" | "rejected"
      comments?: string
    },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const previousApproval = await pomService.retrievePurchaseOrderApproval(
      input.approval_id
    )

    const updated = await pomService.updatePurchaseOrderApprovals({
      selector: { id: input.approval_id },
      data: {
        approver_id: input.approver_id,
        status: input.decision,
        comments: input.comments,
        approved_at: new Date(),
      },
    })

    return new StepResponse(updated[0], {
      id: input.approval_id,
      previousData: {
        status: previousApproval.status,
        approver_id: previousApproval.approver_id,
        comments: previousApproval.comments,
        approved_at: previousApproval.approved_at,
      },
    })
  },
  async (compensationData, { container }) => {
    // Compensation: Revert approval record
    if (compensationData) {
      const pomService = container.resolve(POM_MODULE)
      await pomService.updatePurchaseOrderApprovals({
        selector: { id: compensationData.id },
        data: compensationData.previousData,
      })
    }
  }
)

const updatePOStatusStep = createStep(
  "update-po-approval-status",
  async (
    input: {
      purchase_order_id: string
      approver_id: string
      decision: "approved" | "rejected"
    },
    { container }
  ) => {
    const pomService = container.resolve(POM_MODULE)

    const previousPO = await pomService.retrievePurchaseOrder(
      input.purchase_order_id
    )

    const newStatus = input.decision === "approved" ? "approved" : "draft"
    const updateData: Record<string, unknown> = {
      status: newStatus,
    }

    if (input.decision === "approved") {
      updateData.approved_by = input.approver_id
      updateData.approved_at = new Date()
    }

    const updated = await pomService.updatePurchaseOrders({
      selector: { id: input.purchase_order_id },
      data: updateData,
    })

    return new StepResponse(updated[0], {
      id: input.purchase_order_id,
      previousData: {
        status: previousPO.status,
        approved_by: previousPO.approved_by,
        approved_at: previousPO.approved_at,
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

const emitApprovalEventStep = createStep(
  "emit-approval-event",
  async (
    input: {
      purchase_order: Record<string, unknown>
      decision: "approved" | "rejected"
      approver_id: string
      metadata: EventMetadata
    },
    { container }
  ) => {
    const eventType =
      input.decision === "approved"
        ? POM_EVENTS.PO_APPROVED
        : POM_EVENTS.PO_REJECTED

    await withDomainTransaction(container, input.metadata, async (ctx) => {
      ctx.addEvent({
        aggregateId: input.purchase_order.id as string,
        aggregateType: "purchase_order",
        eventType,
        payload: {
          id: input.purchase_order.id,
          po_number: input.purchase_order.po_number,
          vendor_id: input.purchase_order.vendor_id,
          approver_id: input.approver_id,
          decision: input.decision,
          total_amount: input.purchase_order.total_amount,
        },
      })
    })

    return new StepResponse(null)
  }
)

export const approvePOWorkflow = createWorkflow(
  "approve-po",
  (input: ApprovePOInput) => {
    // Step 1: Validate approval request
    const validation = validateApprovalStep(input)

    // Step 2: Update approval record
    updateApprovalRecordStep({
      approval_id: validation.approval.id,
      approver_id: input.approver_id,
      decision: input.decision,
      comments: input.comments,
    })

    // Step 3: Update PO status
    const updatedPO = updatePOStatusStep({
      purchase_order_id: input.purchase_order_id,
      approver_id: input.approver_id,
      decision: input.decision,
    })

    // Step 4: Emit event
    emitApprovalEventStep({
      purchase_order: updatedPO,
      decision: input.decision,
      approver_id: input.approver_id,
      metadata: input.metadata,
    })

    return new WorkflowResponse({
      purchase_order: updatedPO,
      decision: input.decision,
    })
  }
)

export default approvePOWorkflow
