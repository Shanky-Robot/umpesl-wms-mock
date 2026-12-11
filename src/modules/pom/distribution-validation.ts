/**
 * Distribution validation rules (F4.1).
 *
 * Spec ref: §8 (validation table), §8.1 (UOM consistency), §9 (error mapping).
 *
 * Pure predicates with no I/O, so the rules are testable in isolation and the
 * services stay thin. Several of these DELIBERATELY ALLOW things a naive
 * implementation forbids — each carries the reason, because "tightening" them
 * later would look like a fix and would in fact destroy the data this module
 * exists to accumulate.
 */

import { MedusaError } from "@medusajs/framework/utils"

import { IndentStatus, type IndentStatusValue } from "./models/indent"

/**
 * Re-exported so callers get the lifecycle and the rules that govern it from
 * one place. The values themselves live on the model, next to the column that
 * constrains them — a second copy here would eventually drift from the enum the
 * database actually enforces.
 */
export { IndentStatus }
export type { IndentStatusValue }

/**
 * Legal transitions. Cancellation is available from every pre-fulfilment state
 * but never after — once stock has physically moved, the corrective action is a
 * return, not a status change.
 */
const ALLOWED_TRANSITIONS: Record<IndentStatusValue, IndentStatusValue[]> = {
  [IndentStatus.DRAFT]: [IndentStatus.SUBMITTED, IndentStatus.CANCELLED],
  [IndentStatus.SUBMITTED]: [IndentStatus.APPROVED, IndentStatus.CANCELLED],
  [IndentStatus.APPROVED]: [
    IndentStatus.PARTIALLY_FULFILLED,
    IndentStatus.FULFILLED,
    IndentStatus.CANCELLED,
  ],
  [IndentStatus.PARTIALLY_FULFILLED]: [
    IndentStatus.FULFILLED,
    IndentStatus.CANCELLED,
  ],
  [IndentStatus.FULFILLED]: [],
  [IndentStatus.CANCELLED]: [],
}

/**
 * Guard an indent status change (FR-12).
 *
 * @throws MedusaError INVALID_DATA when the transition is not permitted.
 */
export function assertIndentTransition(
  from: IndentStatusValue,
  to: IndentStatusValue
): void {
  const allowed = ALLOWED_TRANSITIONS[from] ?? []

  if (!allowed.includes(to)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Invalid indent status transition: ${from} → ${to}`
    )
  }
}

export interface ApprovedQuantityInput {
  requested: number
  approved: number
}

/**
 * Validate a quantity approved on an indent line (FR-13, EC-1).
 *
 * Distinct from {@link assertReceiptQuantities} because approval and receipt are
 * different acts. Approving 60 of 100 requested is a **decision** — the
 * warehouse allocating scarce stock, or knowing about a promotion the store does
 * not — so it needs no justification and may go either way. A receipt differing
 * from what was dispatched is a **discrepancy**, and does.
 *
 * Conflating the two would either force a reason on every routine allocation
 * (noise nobody reads) or accept unexplained stock loss in transit.
 *
 * @throws MedusaError INVALID_DATA on a negative quantity.
 */
export function assertApprovedQuantity(input: ApprovedQuantityInput): void {
  if (input.approved < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Approved quantity cannot be negative"
    )
  }
}

export interface ReceiptQuantityInput {
  /** Quantity expected — requested on an indent, or dispatched on a GRN. */
  expected: number
  /** Quantity actually approved or received. */
  actual: number
  /** Required whenever `actual` differs from `expected` (FR-16). */
  reason?: string
  /** Resulting on-hand balance, when the caller knows it (EC-8). */
  resultingBalance?: number
}

export interface ReceiptQuantityResult {
  /** True when the outcome is unusual but permitted — see EC-8. */
  flagged: boolean
  flag_reason?: string
}

/**
 * Validate an approved or received quantity against what was expected
 * (FR-13, FR-16, EC-1, EC-2, EC-3, EC-8).
 *
 * Deliberately permissive in three places:
 *
 *  - **Over-approval / over-receipt is allowed** (EC-1, EC-3). A warehouse may
 *    know about a promotion the store does not, and an over-receipt is a real
 *    counting outcome. Capping either would force an out-of-system workaround
 *    and the ledger would stop matching the shelf.
 *  - **Any variance needs a reason**, in either direction — that is what keeps
 *    the permissiveness honest.
 *  - **A negative resulting balance is allowed and flagged** (EC-8). Blocking it
 *    makes staff skip recording the movement entirely, which loses the history
 *    outright; a flag keeps both the record and the signal.
 *
 * @throws MedusaError INVALID_DATA on a negative quantity or a missing reason.
 */
export function assertReceiptQuantities(
  input: ReceiptQuantityInput
): ReceiptQuantityResult {
  const { expected, actual, reason, resultingBalance } = input

  if (actual < 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Quantity cannot be negative"
    )
  }

  if (actual !== expected && !reason?.trim()) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Quantity variance (expected ${expected}, got ${actual}) requires a reason`
    )
  }

  if (typeof resultingBalance === "number" && resultingBalance < 0) {
    return {
      flagged: true,
      flag_reason: `Resulting balance is negative (${resultingBalance})`,
    }
  }

  return { flagged: false }
}

export interface PreferredVendorInput {
  inventory_item_id: string
  existing: { vendor_id: string; is_preferred: boolean }[]
  incoming: { vendor_id: string; is_preferred: boolean }
}

/**
 * Enforce at most one preferred vendor per item (FR-7, EC-7).
 *
 * Re-saving the vendor that is already preferred is a no-op, not a conflict —
 * otherwise an ordinary edit of an unrelated field would fail.
 *
 * @throws MedusaError CONFLICT when a second vendor claims preference.
 */
export function assertSinglePreferredVendor(
  input: PreferredVendorInput
): void {
  const { existing, incoming } = input

  if (!incoming.is_preferred) {
    return
  }

  const clash = existing.find(
    (e) => e.is_preferred && e.vendor_id !== incoming.vendor_id
  )

  if (clash) {
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      `Item already has a preferred vendor (${clash.vendor_id}); unset it first`
    )
  }
}

export interface LineUomInput {
  /** UOM declared on the item master. */
  itemUom: string
  /** UOM on the line, when supplied. */
  lineUom?: string
}

/**
 * Enforce unit-of-measure consistency (§8.1).
 *
 * There is no conversion: the units in use (`EA`, `MTR`, `KG`) are
 * dimensionally incompatible, so a mismatch is a data error rather than a unit
 * change. An absent line UOM inherits the item's rather than failing — the item
 * master is the authority and restating it is redundant.
 *
 * @throws MedusaError INVALID_DATA on a mismatch.
 */
export function assertLineUom(input: LineUomInput): void {
  const { itemUom, lineUom } = input

  if (!lineUom) {
    return
  }

  if (lineUom.trim().toLowerCase() !== itemUom.trim().toLowerCase()) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Line UOM "${lineUom}" does not match the item UOM "${itemUom}"; ` +
        `units are not convertible`
    )
  }
}

export interface LocationDeactivationInput {
  onHandQuantity: number
  openIndentCount: number
}

/**
 * Guard location deactivation (FR-2, EC-12).
 *
 * Deactivation is not deletion — historical records referencing the location
 * stay readable. What it must not do is strand stock or in-flight paperwork.
 *
 * @throws MedusaError INVALID_DATA when stock or open indents remain.
 */
export function assertLocationDeactivatable(
  input: LocationDeactivationInput
): void {
  const { onHandQuantity, openIndentCount } = input

  if (onHandQuantity > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Cannot deactivate: location still holds ${onHandQuantity} units of stock`
    )
  }

  if (openIndentCount > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Cannot deactivate: ${openIndentCount} open indent(s) reference this location`
    )
  }
}
