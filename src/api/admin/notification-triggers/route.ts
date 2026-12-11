/**
 * GET /admin/notification-triggers — the triggers an admin can build a
 * notification on without a developer.
 *
 * Every audited `/admin/*` mutation emits `audit.entry_created` carrying a
 * derived event id of `<entity_type>.<verb>`, and `notify-from-audit` turns
 * that into a notification with no subscriber code. So "notify me when a
 * purchase order is created" needs no deploy — but only for entities the audit
 * middleware names correctly, which is the ones registered in
 * `ROUTE_ENTITY_MAP`.
 *
 * Drives the trigger picker in the Add-notification modal so an admin chooses
 * from real, working options instead of typing an event key they have to know.
 * A new module appears here automatically once it registers an audit resolver
 * — which the module checklist already requires — so no UI change is needed
 * to support it.
 *
 * Response shape:
 *   {
 *     verbs: [{ value, label }],
 *     entities: [{ entity_type, label, system }]
 *   }
 *
 * `system: true` marks entities describing the admin console itself. They are
 * usable triggers, just grouped below the business entities.
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { listNotificationTriggerEntities } from "../../../lib/audit-middleware"

/**
 * The verbs `deriveAuditEventId()` produces, each paired with the HTTP method
 * the registry stores as `http_verb`.
 *
 * `value` is what the event key uses ("purchase_order.created"); `http_verb`
 * is what `notification_event` persists so the audit dispatcher can match the
 * request. PATCH and PUT both derive "updated", so there are three verbs, not
 * four — PATCH is stored as the representative method.
 */
const VERBS = [
  { value: "created", label: "Created", http_verb: "POST" },
  { value: "updated", label: "Updated", http_verb: "PATCH" },
  { value: "deleted", label: "Deleted", http_verb: "DELETE" },
] as const

export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  const entities = listNotificationTriggerEntities().map((e) => ({
    ...e,
    label: humaniseEntity(e.entity_type),
  }))

  res.json({ verbs: VERBS, entities })
}

/** "purchase_order" → "Purchase order" */
function humaniseEntity(entityType: string): string {
  const cleaned = entityType.replace(/_+/g, " ")
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}
