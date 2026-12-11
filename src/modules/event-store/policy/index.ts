/**
 * Event Store policy declaration — MANDATORY per CLAUDE.md.
 *
 * The event store is an infrastructure module with no HTTP API routes in this
 * iteration. It does not expose data to end-users directly — it is consumed
 * internally by other modules' services and workflows.
 *
 * Authorization is enforced at the consuming module's API layer, not here.
 * This file exists to satisfy the mandatory policy requirement and will be
 * populated if/when an admin UI or API is added for event browsing.
 */

export const eventStorePolicy = {
  resourceKind: "event_store",
  description: "Internal infrastructure module — no user-facing API routes",
  fieldDefinitions: [],
}
