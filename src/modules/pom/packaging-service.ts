/**
 * Service-layer rules for the packaging ladder and its prices (F6.1).
 *
 * Kept out of `service.ts` — already ~1,270 lines — and written as free
 * functions taking the data they need rather than methods on the service, so
 * they stay unit-testable without a container. `POMService` composes them.
 *
 * **Why the invariants are enforced here rather than in the database.** I4 is a
 * partial unique index and belongs there. I1, I2 and I3 are statements about a
 * *set* of rows — "exactly one tier 1", "no gaps", "each tier bigger than the
 * last" — which a per-row constraint cannot express. A trigger could, but a
 * trigger cannot produce the message naming both units and both numbers that
 * makes the error fixable.
 */

import { MedusaError } from "@medusajs/framework/utils"

import { validateLadder, type PackagingRung } from "./packaging"

/** A ladder row as it comes back from the module service. */
export interface PersistedRung {
  id: string
  inventory_item_id: string
  packaging_unit_id: string
  tier: number
  conversion_factor: number
  is_default_sales_unit?: boolean
  is_active?: boolean
}

/** What a caller supplies to add or change a rung. */
export interface RungInput {
  id?: string
  inventory_item_id: string
  packaging_unit_id: string
  tier: number
  conversion_factor: number
  is_default_sales_unit?: boolean
  gtin?: string | null
  metadata?: Record<string, unknown> | null
}

/** Unit codes for messages, keyed by unit id. */
export type UnitCodes = Record<string, string>

const toRung = (
  row: { packaging_unit_id: string; tier: number; conversion_factor: number },
  codes: UnitCodes
): PackagingRung => ({
  packaging_unit_id: row.packaging_unit_id,
  unit_code: codes[row.packaging_unit_id] ?? row.packaging_unit_id,
  tier: row.tier,
  conversion_factor: row.conversion_factor,
})

/**
 * Apply a change to a ladder in memory and check the result.
 *
 * Validating the *resulting* ladder rather than the incoming row is what lets
 * I2 and I3 be checked at all — both are properties of the whole set, and
 * neither can be judged from one row in isolation.
 *
 * Throws `INVALID_DATA` carrying every violation, so the UI can mark several
 * fields at once instead of surfacing them one save at a time.
 */
export function assertLadderWithChange(
  existing: PersistedRung[],
  change: { type: "upsert"; row: RungInput } | { type: "remove"; id: string },
  codes: UnitCodes
): void {
  let next: Array<{
    id?: string
    packaging_unit_id: string
    tier: number
    conversion_factor: number
  }> = existing.map((row) => ({ ...row }))

  if (change.type === "remove") {
    next = next.filter((row) => row.id !== change.id)
  } else {
    const incoming = change.row
    const index = next.findIndex((row) =>
      incoming.id
        ? row.id === incoming.id
        : row.packaging_unit_id === incoming.packaging_unit_id
    )
    const replacement = {
      id: incoming.id,
      packaging_unit_id: incoming.packaging_unit_id,
      tier: incoming.tier,
      conversion_factor: incoming.conversion_factor,
    }
    if (index >= 0) {
      next[index] = replacement
    } else {
      next.push(replacement)
    }
  }

  // Removing the last rung leaves no ladder, which is a legitimate state — a
  // product simply has no packaging. Validating an empty set would report a
  // missing tier 1 and make the product impossible to clear.
  if (next.length === 0) {
    return
  }

  const violations = validateLadder(next.map((row) => toRung(row, codes)))
  if (violations.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      violations.map((violation) => violation.message).join(" "),
      // The invariant ids travel with the error so the UI can point at the
      // offending field rather than showing a form-level banner.
      violations.map((violation) => violation.invariant).join(",")
    )
  }
}

/**
 * Refuse a conversion-factor change on a rung that transactions already
 * reference.
 *
 * A silent edit here is the most consequential thing in the feature: shrinking a
 * case from 24 to 20 while the pack rate stays put is a 20% price rise nobody
 * typed. The caller supplies the reference count because counting spans tables
 * this module does not own.
 */
export function assertFactorMutable(
  current: PersistedRung,
  incoming: RungInput,
  referenceCount: number
): void {
  if (current.conversion_factor === incoming.conversion_factor) {
    return
  }
  if (referenceCount === 0) {
    return
  }

  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `This pack size is used by ${referenceCount} existing ${
      referenceCount === 1 ? "line" : "lines"
    }. Deactivate it and add a new one instead — changing it would reprice ` +
      `documents that are already closed.`,
    "FACTOR_IMMUTABLE"
  )
}

/**
 * At most one default sales unit per product.
 *
 * Scoped to the product rather than the tier: the default answers "which unit
 * does order entry pre-select", and that question has exactly one answer.
 */
export function assertSingleDefaultSalesUnit(
  existing: PersistedRung[],
  incoming: RungInput
): void {
  if (!incoming.is_default_sales_unit) {
    return
  }

  const clash = existing.find(
    (row) =>
      row.is_default_sales_unit &&
      row.packaging_unit_id !== incoming.packaging_unit_id &&
      row.id !== incoming.id
  )
  if (clash) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Another unit is already the default sales unit for this product. ` +
        `Clear it first.`,
      "DUPLICATE_DEFAULT_SALES_UNIT"
    )
  }
}

/**
 * Refuse to withdraw a unit that ladders still use.
 *
 * Deactivating is the intended escape hatch and stays allowed — it stops the
 * unit appearing on new ladders while leaving existing ones readable. Deleting
 * would orphan them.
 */
export function assertUnitDeletable(
  unitCode: string,
  ladderCount: number
): void {
  if (ladderCount === 0) {
    return
  }

  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `${unitCode} is used by ${ladderCount} ${
      ladderCount === 1 ? "product" : "products"
    }. Deactivate it instead of deleting it.`,
    "UNIT_IN_USE"
  )
}

/**
 * Refuse a code change on a unit any ladder references.
 *
 * The code appears on picking lists and invoices; renaming it would change what
 * historical documents appear to say without touching the documents themselves.
 */
export function assertCodeMutable(
  current: { code: string },
  incoming: { code?: string },
  ladderCount: number
): void {
  if (!incoming.code || incoming.code === current.code) {
    return
  }
  if (ladderCount === 0) {
    return
  }

  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `${current.code} is used by ${ladderCount} ${
      ladderCount === 1 ? "product" : "products"
    } and its code can't be changed.`,
    "CODE_IMMUTABLE"
  )
}
