import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import {
  notify,
  getAllAdminUserIds,
  getEventPermissionEntry,
} from "@cortex/notifications"
import { logger } from "../lib/logger"
import { ensureRegistered } from "../lib/notifications-registration"

/**
 * Audit-driven notification dispatcher.
 *
 * Subscribes to `audit.entry_created` (emitted by `auditMiddleware` after a
 * successful `/admin/*` mutation). For each entry, looks up the matching
 * notification event in the permission map; if the entry has
 * `source: "audit"`, fires `notify()` with audit-derived payload data.
 *
 * Phase 2a: no events are sourced from audit yet (all 5 are `event-bus`).
 * This subscriber sits idle until events are flipped over in 2b/2c. Keeping
 * it deployed but inert means we can route a single event to audit by
 * editing one line in the permission map — no further wiring needed.
 *
 * Payload shape (what notify() receives via `args.payload`):
 *   - title       — built from entity_type + verb
 *   - description — short summary of the change (from `changes`)
 *   - deepLink    — best-effort link based on entity_type + entity_id
 *   - auditLogId  — for "View change details" navigation
 *   - actor       — the user who triggered the audit row
 *
 * Audience: starts as "all admins" minus the actor; the recipient pipeline
 * narrows via Cerbos / org config / user prefs.
 */

interface AuditEntryCreatedPayload {
  audit_log_id?: string
  user_id: string
  action: string
  http_method: string
  entity_type: string
  entity_id: string | null
  changes: Record<string, { old: unknown; new: unknown }> | null
  response_status: number
  notification_event_id: string
}

export default async function notifyFromAudit({
  event,
  container,
}: SubscriberArgs<AuditEntryCreatedPayload>) {
  const data = event.data
  if (!data?.notification_event_id) return

  // Medusa never runs project-level loaders, so registration happens here.
  await ensureRegistered(container)

  const entry = getEventPermissionEntry(data.notification_event_id)
  // Only fire for events explicitly sourced from audit. Unmapped events are
  // dropped silently (the audit row is still persisted; we just don't
  // generate a notification from it).
  if (!entry || entry.source !== "audit") return

  try {
    const adminIds = await getAllAdminUserIds(container)

    const verb = verbFromHttpMethod(data.http_method)
    const entityLabel = humanizeEntity(data.entity_type)
    const title = `${entityLabel} ${verb}`
    const description = summarizeChanges(data.changes)

    await notify({
      event: data.notification_event_id,
      payload: {
        deepLink: bestEffortDeepLink(data.entity_type, data.entity_id),
        title,
        description,
        auditLogId: data.audit_log_id,
        entityType: data.entity_type,
        entityId: data.entity_id,
        verb,
      },
      candidates: {
        userIds: adminIds,
        actorUserId: data.user_id,
        entityId: data.entity_id ?? undefined,
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[notify-from-audit] failed for ${data.notification_event_id}: ${
        (error as Error).message
      }`
    )
  }
}

function verbFromHttpMethod(method: string): string {
  if (method === "POST") return "created"
  if (method === "DELETE") return "deleted"
  return "updated"
}

function humanizeEntity(entityType: string): string {
  return entityType
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ")
}

function bestEffortDeepLink(
  entityType: string,
  entityId: string | null
): string {
  if (!entityId) return `/audit?entity_type=${entityType}`
  // Admin routes are at the React Router root (no `/admin/` prefix — that's
  // a server-side API namespace, not a frontend path). Most routes follow
  // `<entity-type-plural>/<id>` — pluralise the singular entity_type.
  const segment = entityType.endsWith("s") ? entityType : `${entityType}s`
  return `/${segment.replace(/_/g, "-")}/${entityId}`
}

function summarizeChanges(
  changes: Record<string, { old: unknown; new: unknown }> | null
): string {
  if (!changes || Object.keys(changes).length === 0) {
    return ""
  }
  const fields = Object.keys(changes).slice(0, 3)
  const parts = fields.map((f) => {
    const c = changes[f]
    return `${f}: ${formatVal(c.old)} → ${formatVal(c.new)}`
  })
  const rest = Object.keys(changes).length - fields.length
  return rest > 0 ? `${parts.join(", ")} (+${rest} more)` : parts.join(", ")
}

function formatVal(v: unknown): string {
  if (v === null || v === undefined) return "—"
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
    return String(v).slice(0, 40)
  }
  return "…"
}

export const config: SubscriberConfig = {
  event: "audit.entry_created",
}
