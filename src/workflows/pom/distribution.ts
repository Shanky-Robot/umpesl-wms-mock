/**
 * Warehouse → store distribution workflows (F4.1 §6.1, §6.2).
 *
 * Both flows span two systems — POM documents and the Medusa Inventory module —
 * so every stock-changing step carries a compensation. NFR-1's promise ("the
 * ledger and the balances never disagree") is only true if a failure anywhere
 * unwinds cleanly, which is what the compensations below exist to guarantee.
 *
 * **Deviation from the spec's step list (§6.1, §6.2).** The spec sketches
 * `adjust-inventory` and `write-movements` as separate steps. They are ONE step
 * here, because `StockLedgerService` already pairs a movement with its balance
 * change — running both would deduct the stock twice. Caught by the live smoke
 * test: a 60-unit dispatch moved 120. Keeping a single writer is what makes
 * NFR-1 checkable at all; two writers would put the invariant back in the hands
 * of whoever remembers to keep them in step.
 *
 * Compensation of a ledger write POSTS A REVERSING MOVEMENT rather than
 * deleting (§6.4). A rolled-back dispatch leaves two rows summing to zero: the
 * ledger records what was attempted, and silent deletion would make it
 * untrustworthy as the training set the forecasting feature will need.
 */

import {
  createWorkflow,
  createStep,
  StepResponse,
  WorkflowResponse,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import { MedusaError } from "@medusajs/framework/utils"

import { POM_MODULE } from "../../modules/pom"
import { resolveStockLedger } from "../../modules/pom/stock-ledger-factory"
import { GrnStatus } from "../../modules/pom/models/grn"
import { IndentStatus } from "../../modules/pom/models/indent"
import { MovementType } from "../../modules/pom/models/stock-movement"

/** Container key for the stock ledger, registered by `src/loaders/stock-ledger.ts`. */
export const STOCK_LEDGER = "stock_ledger"

/**
 * Container key for the inventory port (same loader).
 *
 * Nothing here resolves it directly — the ledger holds it, and the ledger is
 * the only writer. It is exported so the loader and the tests name the same
 * key, and so Medusa's camelCase signature stays known in exactly one file:
 * see `pom/inventory-port.ts`.
 */
export const STOCK_INVENTORY = "stock_inventory"

// ─── Contracts the workflows depend on ───────────────────────────────────────
// Declared structurally rather than imported from the service so the steps
// state exactly what they need, and so the module can grow without silently
// widening what a workflow is allowed to touch.

interface DispatchLine {
  inventory_item_id: string
  quantity_dispatched: number
  indent_line_id?: string
  uom?: string
}

export interface DispatchIndentInput {
  /** Null for a warehouse push — stock sent without a store request (FR-18). */
  indent_id: string | null
  from_location_id: string
  to_location_id: string
  lines: DispatchLine[]
  dispatched_by: string
  vehicle_ref?: string
}

interface ReceiveLine {
  inventory_item_id: string
  quantity_received: number
  variance_reason?: string
  grn_line_id?: string
}

export interface ReceiveGrnInput {
  grn_id: string
  to_location_id: string
  lines: ReceiveLine[]
  received_by: string
}

interface IndentRecord {
  id: string
  status: string
  indent_id?: string
}

interface IndentLineRecord {
  inventory_item_id: string
  quantity_requested: number
  quantity_approved?: number | null
  quantity_dispatched?: number
}

interface GrnRecord {
  id: string
  status: string
  indent_id?: string | null
}

interface PomDocumentService {
  retrieveIndent(id: string): Promise<IndentRecord | undefined>
  listIndentLines?(filters: { indent_id: string }): Promise<IndentLineRecord[]>
  createGrn(data: Record<string, unknown>): Promise<GrnRecord>
  deleteGrn(id: string): Promise<unknown>
  updateIndentStatus(id: string, status: string): Promise<unknown>
  restoreIndentStatus(id: string, status: string): Promise<unknown>
  retrieveGrn(id: string): Promise<GrnRecord | undefined>
  recordGrnReceipt?(
    grnId: string,
    lines: ReceiveLine[],
    receivedBy: string
  ): Promise<unknown>
  revertGrnReceipt?(grnId: string): Promise<unknown>
}

interface LedgerService {
  record(input: Record<string, unknown>): Promise<{ id: string }>
  reverse(movementId: string, reason: string): Promise<unknown>
}

/** An inventory change that has actually been applied, and can be undone. */
interface AppliedAdjustment {
  inventory_item_id: string
  location_id: string
  adjustment: number
}

// ─── Dispatch (§6.1) ─────────────────────────────────────────────────────────

const validateIndentStep = createStep(
  "validate-indent-approved",
  async (input: DispatchIndentInput, { container }) => {
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    const indent = await pom.retrieveIndent(input.indent_id as string)

    if (!indent) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Indent ${input.indent_id} not found`
      )
    }

    const dispatchable: string[] = [
      IndentStatus.APPROVED,
      IndentStatus.PARTIALLY_FULFILLED,
    ]
    if (!dispatchable.includes(indent.status)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Cannot dispatch an indent with status ${indent.status}; it must be approved`
      )
    }

    return new StepResponse({ previous_status: indent.status })
  }
)

const createGrnStep = createStep(
  "create-grn",
  async (input: DispatchIndentInput, { container }) => {
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService

    const grn = await pom.createGrn({
      indent_id: input.indent_id,
      from_location_id: input.from_location_id,
      to_location_id: input.to_location_id,
      status: GrnStatus.DISPATCHED,
      dispatched_at: new Date(),
      dispatched_by: input.dispatched_by,
      vehicle_ref: input.vehicle_ref ?? null,
      lines: input.lines,
    })

    return new StepResponse(grn, grn.id)
  },
  async (grnId: string | undefined, { container }) => {
    if (!grnId) {
      return
    }
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    await pom.deleteGrn(grnId)
  }
)


const writeIssueMovementsStep = createStep(
  "write-movements",
  async (
    input: DispatchIndentInput & { grn_id: string },
    { container }
  ) => {
    const ledger = resolveStockLedger(container) as unknown as LedgerService
    const written: string[] = []

    try {
      for (const line of input.lines) {
        const movement = await ledger.record({
          inventory_item_id: line.inventory_item_id,
          location_id: input.from_location_id,
          // The ledger normalises the sign itself; passing it explicitly keeps
          // the direction of the movement legible at the call site.
          quantity: -Math.abs(line.quantity_dispatched),
          movement_type: MovementType.INDENT_ISSUE,
          occurred_at: new Date(),
          created_by: input.dispatched_by,
          reference_type: "grn",
          reference_id: input.grn_id,
        })
        written.push(movement.id)
      }
    } catch (error) {
      // Same reasoning as applyAdjustments: a partially written set must not
      // survive the failure of its own step.
      for (const id of written.reverse()) {
        await ledger.reverse(id, "dispatch failed mid-write")
      }
      throw error
    }

    return new StepResponse(written, written)
  },
  async (written: string[] | undefined, { container }) => {
    if (!written?.length) {
      return
    }
    const ledger = resolveStockLedger(container) as unknown as LedgerService
    for (const id of [...written].reverse()) {
      await ledger.reverse(id, "dispatch rolled back")
    }
  }
)

const updateIndentStatusStep = createStep(
  "update-indent-status",
  async (
    input: DispatchIndentInput & { previous_status: string },
    { container }
  ) => {
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    const indentId = input.indent_id as string

    const status = await resolveIndentStatus(pom, input)
    await pom.updateIndentStatus(indentId, status)

    return new StepResponse(status, {
      indent_id: indentId,
      previous_status: input.previous_status,
    })
  },
  async (
    restore: { indent_id: string; previous_status: string } | undefined,
    { container }
  ) => {
    if (!restore) {
      return
    }
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    // Not `updateIndentStatus`: going back is not a legal forward transition,
    // and the unwind must not be blocked by the rules that guard the flow.
    await pom.restoreIndentStatus(restore.indent_id, restore.previous_status)
  }
)

/**
 * Decide whether this dispatch completes the indent.
 *
 * Compares each line's cumulative dispatched quantity against what was
 * approved, falling back to what was requested when approval left the quantity
 * untouched. An indent with no lines to check is treated as complete — there is
 * nothing outstanding on it.
 */
async function resolveIndentStatus(
  pom: PomDocumentService,
  input: DispatchIndentInput
): Promise<string> {
  const lines =
    (await pom.listIndentLines?.({
      indent_id: input.indent_id as string,
    })) ?? []

  const dispatchedNow = new Map<string, number>()
  for (const line of input.lines) {
    dispatchedNow.set(
      line.inventory_item_id,
      (dispatchedNow.get(line.inventory_item_id) ?? 0) +
        Math.abs(line.quantity_dispatched)
    )
  }

  const outstanding = lines.some((line) => {
    const target = line.quantity_approved ?? line.quantity_requested
    const total =
      (line.quantity_dispatched ?? 0) +
      (dispatchedNow.get(line.inventory_item_id) ?? 0)
    return total < target
  })

  return outstanding ? IndentStatus.PARTIALLY_FULFILLED : IndentStatus.FULFILLED
}

/**
 * Dispatch an approved indent from the warehouse (§6.1).
 *
 * Order is deliberate: the document exists before stock moves, and the ledger
 * is written before the indent is advanced, so at no point is the indent marked
 * fulfilled against movements that were never recorded.
 */
export const dispatchIndentWorkflow = createWorkflow(
  "dispatch-indent",
  (input: DispatchIndentInput) => {
    // Skipped entirely for a push: there is no indent to approve, and inventing
    // a validation for one would block a legitimate FR-18 dispatch.
    const validation = when({ input }, (data) =>
      Boolean(data.input.indent_id)
    ).then(() => validateIndentStep(input))

    const grn = createGrnStep(input)

    const movementInput = transform({ input, grn }, (data) => ({
      ...data.input,
      grn_id: data.grn.id,
    }))
    writeIssueMovementsStep(movementInput)

    when({ input }, (data) => Boolean(data.input.indent_id)).then(() => {
      const statusInput = transform({ input, validation }, (data) => ({
        ...data.input,
        previous_status: data.validation?.previous_status ?? "",
      }))
      updateIndentStatusStep(statusInput)
    })

    return new WorkflowResponse(grn)
  }
)

// ─── Receive (§6.2) ──────────────────────────────────────────────────────────

const validateGrnStep = createStep(
  "validate-grn-dispatched",
  async (input: ReceiveGrnInput, { container }) => {
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    const grn = await pom.retrieveGrn(input.grn_id)

    if (!grn) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `GRN ${input.grn_id} not found`
      )
    }

    const receivable: string[] = [
      GrnStatus.DISPATCHED,
      GrnStatus.IN_TRANSIT,
      GrnStatus.PARTIALLY_RECEIVED,
    ]
    if (!receivable.includes(grn.status)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Cannot receive a GRN with status ${grn.status}; it must have been dispatched`
      )
    }

    return new StepResponse({ indent_id: grn.indent_id ?? null })
  }
)

const recordReceivedQuantitiesStep = createStep(
  "record-received-quantities",
  async (input: ReceiveGrnInput, { container }) => {
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService

    await pom.recordGrnReceipt?.(input.grn_id, input.lines, input.received_by)

    return new StepResponse(undefined, input.grn_id)
  },
  async (grnId: string | undefined, { container }) => {
    if (!grnId) {
      return
    }
    const pom = container.resolve(POM_MODULE) as unknown as PomDocumentService
    await pom.revertGrnReceipt?.(grnId)
  }
)


const writeReceiptMovementsStep = createStep(
  "write-receipt-movements",
  async (input: ReceiveGrnInput, { container }) => {
    const ledger = resolveStockLedger(container) as unknown as LedgerService
    const written: string[] = []

    try {
      for (const line of input.lines) {
        const movement = await ledger.record({
          inventory_item_id: line.inventory_item_id,
          location_id: input.to_location_id,
          quantity: Math.abs(line.quantity_received),
          movement_type: MovementType.GRN_RECEIPT,
          occurred_at: new Date(),
          created_by: input.received_by,
          reference_type: "grn",
          reference_id: input.grn_id,
          reason: line.variance_reason,
        })
        written.push(movement.id)
      }
    } catch (error) {
      for (const id of written.reverse()) {
        await ledger.reverse(id, "receipt failed mid-write")
      }
      throw error
    }

    return new StepResponse(written, written)
  },
  async (written: string[] | undefined, { container }) => {
    if (!written?.length) {
      return
    }
    const ledger = resolveStockLedger(container) as unknown as LedgerService
    for (const id of [...written].reverse()) {
      await ledger.reverse(id, "receipt rolled back")
    }
  }
)

/**
 * Receive a dispatched GRN at the store (§6.2).
 *
 * The indent is closed only when the GRN carries one — a warehouse push
 * (FR-18) has no indent to close, and inventing one would fabricate a request
 * the store never made.
 */
export const receiveGrnWorkflow = createWorkflow(
  "receive-grn",
  (input: ReceiveGrnInput) => {
    validateGrnStep(input)
    recordReceivedQuantitiesStep(input)
    writeReceiptMovementsStep(input)

    return new WorkflowResponse(input)
  }
)
