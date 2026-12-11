import { model } from "@medusajs/framework/utils"

/**
 * One execution of the replenishment engine over one location (F5.1 §3.9).
 *
 * **A run is a record, not a log line.** Every suggestion belongs to exactly one
 * run, so "what did the engine think on Tuesday and why did it stop early?" has
 * an answer that survives the inputs moving underneath it.
 *
 * `engine_version` is stored because the calculation will change. Without it, a
 * suggestion from before a formula correction is indistinguishable from one
 * after, and the first question anyone asks about a surprising old number is
 * whether the rules were different then.
 */

export const RunMode = {
  /** Writes suggestions and may draft orders, subject to autonomy level. */
  LIVE: "live",
  /** Computes and persists everything, but never creates a purchase order. */
  DRY_RUN: "dry_run",
} as const

export const RunStatus = {
  RUNNING: "running",
  COMPLETED: "completed",
  /** Stopped by an error; partial suggestions may already be written. */
  FAILED: "failed",
  /** Never started — the kill switch was on (`suppressed_reason`). */
  SUPPRESSED: "suppressed",
} as const

const ReplenishmentRun = model.define("replenishment_run", {
  id: model.id().primaryKey(),
  /** The warehouse this run evaluated. */
  location_id: model.text().searchable(),
  mode: model.enum(Object.values(RunMode)).default(RunMode.LIVE),
  status: model.enum(Object.values(RunStatus)).default(RunStatus.RUNNING),

  started_at: model.dateTime(),
  /** Null while running, and after a crash — the two are told apart by status. */
  finished_at: model.dateTime().nullable(),

  /**
   * Identifies the calculation that produced this run's numbers.
   *
   * Bumped whenever the formula changes, not whenever the code does. A version
   * that tracked deploys would churn without telling anyone anything.
   */
  engine_version: model.text(),

  /** `{ ok: 12, exception: 3, no_vendor: 1, ... }` — the run summary. */
  counts_by_status: model.json().nullable(),

  /**
   * Why the engine did not run. The kill switch writes here (NFR-6).
   *
   * A suppressed run is still recorded. A missing row is indistinguishable from
   * a scheduler that never fired, and "why did nothing get ordered last night?"
   * is precisely the question this answers.
   */
  suppressed_reason: model.text().nullable(),

  /** Failure detail when `status` is `failed`, for the ops view. */
  error_message: model.text().nullable(),

  /** Who or what started it — a user id, or the scheduler's identifier. */
  triggered_by: model.text(),

  metadata: model.json().nullable(),
}).indexes([
  {
    // "Show me this warehouse's recent runs, newest first" — the ops view, and
    // the lookup the engine itself does to find the previous run.
    on: ["location_id", "started_at"],
    where: "deleted_at IS NULL",
  },
])

export default ReplenishmentRun
