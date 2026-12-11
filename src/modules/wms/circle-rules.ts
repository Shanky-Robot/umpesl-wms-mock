import { MedusaError } from "@medusajs/framework/utils"
import { isWithinScopePath } from "@cortex/tenancy"

import { CircleStatus, UlbStatus } from "./models"

/**
 * The Circle set-up rules (SRS BR-H-08 to BR-H-11, BR-H-13, E-RA-08), as
 * pure checks the service runs before every hierarchy change. Each throws
 * the message people see, so the rules read the same in code and in tests.
 */

/** The parts of a Circle the rules look at. */
export interface CircleState {
  id: string
  status: CircleStatus
  submitted_by: string | null
}

/** The parts of a ULB the rules look at. */
export interface UlbState {
  status: UlbStatus
  submitted_by: string | null
  scope_path: string
}

/** The person acting: their role in the Project and their scope. */
export interface Checker {
  userId: string
  role: string | null
  /** Empty = the whole Project. */
  scopePaths: string[]
}

/** Roles that may approve a Circle or a ULB addition (BR-H-09). */
const CHECKER_ROLES = new Set(["SA", "PA", "MG", "UA"])

/**
 * The Circle and its ULB list can still change: only while it is a draft.
 *
 * @throws NOT_ALLOWED once submitted or approved.
 */
export function assertCircleEditable(circle: CircleState, what: string): void {
  if (circle.status === CircleStatus.DRAFT) return
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    circle.status === CircleStatus.APPROVED
      ? `The Circle is approved and locked: its ${what} cannot change.`
      : `The Circle is waiting for approval: its ${what} cannot change until it is approved or sent back.`
  )
}

/**
 * A ULB's code and Circle can change only while it is pending in a draft
 * Circle; once active, never (BR-H-08: "existing mappings never change").
 */
export function assertUlbMappingEditable(
  ulb: UlbState,
  circle: CircleState,
  what: string
): void {
  if (ulb.status === UlbStatus.ACTIVE) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `The ULB is active and locked: its ${what} cannot change.`
    )
  }
  assertCircleEditable(circle, what)
}

/** A Circle goes for approval only as a draft with at least one ULB. */
export function assertSubmittable(circle: CircleState, ulbCount: number): void {
  assertCircleEditable(circle, "approval state")
  if (ulbCount === 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Add at least one ULB before submitting the Circle."
    )
  }
}

/**
 * The checker may decide on a submission made by `makerId` in the Circle at
 * `circlePath` (BR-H-09):
 * - never the maker (E-RA-08);
 * - a Super Admin, Project Admin or Management user anywhere in the Project;
 * - a ULB Admin only for the Circle of their own ULB.
 *
 * @throws NOT_ALLOWED otherwise.
 */
export function assertChecker(
  checker: Checker,
  makerId: string | null,
  circlePath: string
): void {
  if (makerId !== null && checker.userId === makerId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "You cannot approve your own request.")
  }
  if (!checker.role || !CHECKER_ROLES.has(checker.role)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Circle set-up is approved by a Management user, a Project Admin, a ULB Admin or a second Super Admin."
    )
  }
  const ownCircle =
    checker.role !== "UA" ||
    checker.scopePaths.some((path) => isWithinScopePath(path, circlePath))
  if (!ownCircle) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A ULB Admin approves only the Circle of their own ULB."
    )
  }
}

/** A Circle can be approved or sent back only while it waits for a checker. */
export function assertAwaitingApproval(circle: CircleState): void {
  if (circle.status !== CircleStatus.SUBMITTED) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The Circle is not waiting for approval."
    )
  }
}

/**
 * A ULB addition can be decided only when it was added to an approved
 * Circle and is still pending (ULBs of a draft Circle are approved with it).
 */
export function assertUlbAwaitingApproval(ulb: UlbState, circle: CircleState): void {
  if (
    ulb.status !== UlbStatus.PENDING ||
    circle.status !== CircleStatus.APPROVED ||
    ulb.submitted_by === null
  ) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This ULB is not waiting for its own approval."
    )
  }
}

/** Nothing is placed under a ULB, or given to a person, before it is active. */
export function assertUlbActive(ulb: { status: UlbStatus }): void {
  if (ulb.status !== UlbStatus.ACTIVE) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This ULB is pending approval of its Circle: it cannot take users or data yet."
    )
  }
}

/** Approved Circles and active ULBs are never deleted (BR-H-13). */
export function assertDiscardable(circle: CircleState): void {
  assertCircleEditable(circle, "existence")
}

/** Codes compare ignoring case and outer spaces (BR-H-11); stored upper-case. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase()
}

/**
 * A DMA or Sub-DMA code as stored (BR-H-09): upper-case, with spaces and
 * underscores turned into hyphens, so an imported `DMA_03` becomes `DMA-03`.
 */
export function normalizeNetworkCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s_]+/g, "-")
}

/**
 * The code to store and, when normalising changed it, the text it came
 * from (kept for traceability, BR-H-09).
 */
export function networkCode(typed: string): { code: string; original_code: string | null } {
  const code = normalizeNetworkCode(typed)
  return { code, original_code: code === typed.trim() ? null : typed.trim() }
}

/**
 * Refuse a code change once something sits under the DMA or Sub-DMA
 * (BR-H-09), with the SRS message E-PH-04.
 */
export function assertCodeUnused(inUse: boolean): void {
  if (inUse) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This value is locked and cannot be changed.")
  }
}

/** Names compare ignoring case and outer spaces (BR-H-11). */
export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}
