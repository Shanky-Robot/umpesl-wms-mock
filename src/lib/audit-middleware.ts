/**
 * HTTP request audit middleware.
 *
 * Intercepts POST / PUT / PATCH / DELETE requests on admin routes,
 * captures before/after entity state, computes a diff, sanitizes
 * the request body, and persists an audit log entry with HTTP context.
 *
 * Every mutating admin request is logged. Routes with a registered
 * EntityResolver also get before/after diffs; routes without one
 * still receive a full audit entry (who, what, body, status, duration).
 *
 * Runs AFTER authorizationMiddleware so `req.authContext` is available.
 */
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { sanitizeBody } from "./audit-sanitizer"
import { UAM_MODULE } from "@cortex/uam"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { SAVED_VIEWS_MODULE } from "../modules/saved-views"
import type { NotificationRegistryModuleService } from "@cortex/notification-registry"
import { actorIdOf, authContextOf } from "./request-context"
import type { UAMService } from "@cortex/uam"
import type { IEventBusModuleService } from "@medusajs/framework/types"
import { interceptJson } from "./intercept-json"
import type POMService from "../modules/pom/service"
import type { DocumentVaultModuleService } from "@cortex/document-vault"
import type SavedViewsService from "../modules/saved-views/service"
// F2.1 — both old constants now resolve to the same registry module key.
// Kept as named constants for grep-ability; remove after the old module
// directories are deleted in a follow-up.
const NOTIFICATION_CONFIG_MODULE = "notificationRegistryModuleService"
const NOTIFICATION_PREFERENCES_MODULE = "notificationRegistryModuleService"

// ── Route → entity resolver mapping ────────────────────────────────────────

interface EntityResolver {
  entityType: string
  /**
   * Given the request, return the entity snapshot *before* the mutation.
   * Return null for POST (create) — there is no "before".
   */
  fetchBefore: (
    req: MedusaRequest,
    entityId: string,
  ) => Promise<Record<string, unknown> | null>
}

/** A plain-object copy of a record for an audit snapshot (null stays null). */
function snapshotOf(value: object | null | undefined): Record<string, unknown> | null {
  return value ? { ...value } : null
}

/** The POM module service (the snapshot loaders read POM records). */
function pomOf(req: MedusaRequest): POMService {
  return req.scope.resolve<POMService>("pom")
}

/** The UAM module service. */
function uamOf(req: MedusaRequest): UAMService {
  return req.scope.resolve<UAMService>(UAM_MODULE)
}

/**
 * Entity types that support audit-sourced notifications.
 *
 * An admin mutation emits `audit.entry_created` with a derived event id of
 * `<entity_type>.<verb>` (see `deriveAuditEventId`), which `notify-from-audit`
 * turns into a notification — no subscriber code required. That only works for
 * routes registered in `ROUTE_ENTITY_MAP`: routes without a resolver fall back
 * to `inferEntityType()`, which reads the plural URL segment
 * (`/admin/purchase-orders` -> `purchase_orders`) and so never matches the
 * singular Cerbos resource kinds an event row is bound to.
 *
 * Exposed via `GET /admin/notification-triggers` so the Add-notification UI
 * can offer only triggers that actually fire, rather than a free-text event
 * key an admin has to know by heart.
 *
 * `system: true` marks entities that describe the admin console itself
 * (notification settings, saved views, auth sessions). They are real, usable
 * triggers — "tell me when a role changes" is a legitimate security
 * notification — but they belong below the business entities in a picker.
 */
export interface NotificationTriggerEntity {
  entity_type: string
  system: boolean
}

const SYSTEM_ENTITY_TYPES: ReadonlySet<string> = new Set([
  "notification_config",
  "notification_event",
  "notification_section",
  "notification_preference",
  "notification_global_prefs",
  "saved_view",
  "field_definition",
  "auth_user",
  "auth_session",
])

export function listNotificationTriggerEntities(): NotificationTriggerEntity[] {
  const seen = new Set<string>()
  const entities: NotificationTriggerEntity[] = []

  for (const resolver of Object.values(ROUTE_ENTITY_MAP)) {
    if (seen.has(resolver.entityType)) continue
    seen.add(resolver.entityType)
    entities.push({
      entity_type: resolver.entityType,
      system: SYSTEM_ENTITY_TYPES.has(resolver.entityType),
    })
  }

  // Business entities first, alphabetical within each group.
  return entities.sort((a, b) =>
    a.system === b.system
      ? a.entity_type.localeCompare(b.entity_type)
      : Number(a.system) - Number(b.system),
  )
}

const ROUTE_ENTITY_MAP: Record<string, EntityResolver> = {
  // ── POM module ──
  "/admin/purchase-orders": {
    entityType: "purchase_order",
    async fetchBefore(req, id) {
      try {
        return (await pomOf(req).retrievePurchaseOrder(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  // Indents and GRNs carry a STATUS that people act on — approved, dispatched,
  // received — and without a resolver the audit row records that a change
  // happened but not what it was. "Who moved this to approved, and when?" is
  // exactly the question the trail exists to answer, and it could not.
  "/admin/indents": {
    entityType: "indent",
    async fetchBefore(req, id) {
      try {
        return (await pomOf(req).retrieveIndent(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/grns": {
    entityType: "grn",
    async fetchBefore(req, id) {
      try {
        return (await pomOf(req).retrieveGrn(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/vendors": {
    entityType: "vendor",
    async fetchBefore(req, id) {
      try {
        return (await pomOf(req).retrieveVendor(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/contracts": {
    entityType: "contract",
    async fetchBefore(req, id) {
      try {
        return (await pomOf(req).retrieveContract(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  // ── UAM module ──
  "/admin/roles": {
    entityType: "role",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).retrieveRole(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/invite-roles": {
    entityType: "invitation",
    async fetchBefore(req, _id) {
      const email = (req.query as Record<string, string>).email
      if (!email) return null
      try {
        const uam = uamOf(req)
        const mappings = await uam.getInviteRoleMappings(email)
        if (mappings.length === 0) return null
        return {
          email,
          roles: mappings.map((m: { role_id: string }) => m.role_id),
          department: mappings[0].department,
          reporting_manager: mappings[0].reporting_manager,
          invited_by: mappings[0].invited_by,
        } as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/delegations": {
    entityType: "delegation",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).retrieveApprovalDelegation(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/approval-permissions": {
    entityType: "approval_permission",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).retrieveApprovalPermission(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/approval-requests": {
    entityType: "approval_request",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).retrieveApprovalRequest(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/field-definitions": {
    entityType: "field_definition",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).retrieveFieldDefinition(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/users": {
    entityType: "user",
    async fetchBefore(req, id) {
      try {
        return (await uamOf(req).getUserAttributes(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  // ── better-auth access control (D.5) ──
  // Ban / unban / role-change / password-reset / session-revoke / delete on a
  // better-auth user all POST/DELETE under this prefix; tagging them
  // `auth_user` (with the correct entity id — see extractEntityId) makes every
  // revoke event a first-class audit row carrying the operator + reason (the
  // ban reason rides in request_body). No before-fetch: resolving better-auth
  // state cross-module is failure-prone and the actor/reason/status suffice.
  "/admin/auth/users": {
    entityType: "auth_user",
    async fetchBefore() {
      return null
    },
  },
  "/admin/auth/sessions": {
    entityType: "auth_session",
    async fetchBefore() {
      return null
    },
  },
  // ── DMS module ──
  "/admin/documents": {
    entityType: "document",
    async fetchBefore(req, id) {
      try {
        return (await req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE).getDocumentWithMetadata(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  "/admin/folders": {
    entityType: "folder",
    async fetchBefore(req, id) {
      try {
        return (await req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE).getFolderWithContents(id)) as Record<string, unknown>
      } catch {
        return null
      }
    },
  },
  // ── Saved Views ──
  "/admin/saved-views": {
    entityType: "saved_view",
    async fetchBefore(req, id) {
      try {
        return snapshotOf(
          await req.scope
            .resolve<SavedViewsService>(SAVED_VIEWS_MODULE)
            .getSavedViewWithPermissions(id),
        )
      } catch {
        return null
      }
    },
  },
  // ── Notification config (super-admin org defaults) ──
  // Note: entityType stays "notification_config" for audit-log continuity —
  // existing audit rows reference this string. The underlying table is
  // notification_event_config but the resolver's job here is to surface a
  // before-snapshot, which it does via the registry service's
  // getEventConfig() method.
  "/admin/notification-config": {
    entityType: "notification_config",
    async fetchBefore(req, id) {
      try {
        const svc = req.scope.resolve<NotificationRegistryModuleService>(NOTIFICATION_CONFIG_MODULE)
        return snapshotOf(await svc.getEventConfig(id))
      } catch {
        return null
      }
    },
  },
  // F2.1 — new resources owned by the registry module
  "/admin/notification-events": {
    entityType: "notification_event",
    async fetchBefore(req, id) {
      try {
        const svc = req.scope.resolve<NotificationRegistryModuleService>("notificationRegistryModuleService")
        const rows = await svc.listNotificationEvents({ id }, { take: 1 })
        return (rows[0] ?? null) as Record<string, unknown> | null
      } catch {
        return null
      }
    },
  },
  "/admin/notification-sections": {
    entityType: "notification_section",
    async fetchBefore(req, id) {
      try {
        const svc = req.scope.resolve<NotificationRegistryModuleService>("notificationRegistryModuleService")
        const rows = await svc.listNotificationSections({ id }, { take: 1 })
        return (rows[0] ?? null) as Record<string, unknown> | null
      } catch {
        return null
      }
    },
  },
  // ── Notification preferences (per-user) ──
  "/admin/notification-preferences": {
    entityType: "notification_preference",
    async fetchBefore(req, id) {
      try {
        const svc = req.scope.resolve<NotificationRegistryModuleService>(NOTIFICATION_PREFERENCES_MODULE)
        // For preference rows id is the row id; we list-by-id to get the
        // single row whose channels are about to mutate.
        const rows = await svc.listNotificationPreferences({ id }, { take: 1 })
        return (rows[0] ?? null) as Record<string, unknown> | null
      } catch {
        return null
      }
    },
  },
  "/admin/notification-preferences/global": {
    entityType: "notification_global_prefs",
    async fetchBefore(req, _id) {
      try {
        // Global prefs are scoped to the calling user; pull their row.
        const userId = actorIdOf(req)
        if (!userId) return null
        const svc = req.scope.resolve<NotificationRegistryModuleService>(NOTIFICATION_PREFERENCES_MODULE)
        return snapshotOf(await svc.getGlobalPrefs(userId))
      } catch {
        return null
      }
    },
  },
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"])

/**
 * Extract entity ID from admin paths like /admin/<resource>/:id or
 * /admin/<resource>/:id/action or /admin/users/:id/roles etc.
 *
 * Uses a generic pattern: the first UUID-like or non-action segment
 * after /admin/<resource>/.
 */
function extractEntityId(path: string): string | null {
  const NON_ID_SEGMENTS = new Set([
    "seed", "tree", "entity", "resend", "export", "summary", "debug",
  ])
  // D.5 — `/admin/auth/{users,sessions}/:id/...` nests the resource one level
  // deeper than the generic `/admin/<resource>/:id`, so the generic pattern
  // below would capture the literal "users"/"sessions" instead of the id.
  const authMatch = path.match(
    /\/admin\/auth\/(?:users|sessions)\/([^/]+)/,
  )
  if (authMatch) {
    return NON_ID_SEGMENTS.has(authMatch[1]) ? null : authMatch[1]
  }

  const match = path.match(
    /\/admin\/[\w-]+\/([^/]+)/,
  )
  if (!match) return null
  // Skip sub-resource keywords that aren't IDs
  const candidate = match[1]
  if (NON_ID_SEGMENTS.has(candidate)) return null
  return candidate
}

// F3.2: document share sub-routes. A static prefix can't capture the doc id in
// /admin/documents/:id/shares, so this is matched by regex ahead of the
// longest-prefix scan (which would otherwise tag these as "document").
const DOCUMENT_SHARE_RESOLVER: EntityResolver = {
  entityType: "document_share",
  async fetchBefore() {
    // Shares are created/revoked atomically (revoke is a soft-delete); there is
    // no meaningful before-state to diff. The audit row still records the
    // actor, action, body, and status.
    return null
  },
}

function resolverForPath(path: string): EntityResolver | null {
  if (/\/admin\/documents\/[^/]+\/shares(?:\/|$)/.test(path)) {
    return DOCUMENT_SHARE_RESOLVER
  }
  // Match longest prefix first by sorting descending
  const prefixes = Object.keys(ROUTE_ENTITY_MAP).sort(
    (a, b) => b.length - a.length,
  )
  for (const prefix of prefixes) {
    if (path.startsWith(prefix)) return ROUTE_ENTITY_MAP[prefix]
  }
  return null
}

/**
 * Infer entity type from the URL path when no resolver is registered.
 * Converts "/admin/some-resource/..." → "some_resource"
 */
function inferEntityType(path: string): string {
  const match = path.match(/\/admin\/([\w-]+)/)
  if (!match) return "unknown"
  return match[1].replace(/-/g, "_")
}

/**
 * Compute a shallow diff between `before` and `after` objects.
 * Returns an object whose keys are changed fields and values are
 * `{ from, to }`.
 */
function computeChanges(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): Record<string, { from: unknown; to: unknown }> {
  if (!before || !after) return {}

  const diff: Record<string, { from: unknown; to: unknown }> = {}
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)])

  for (const key of allKeys) {
    if (key === "updated_at" || key === "created_at" || key === "deleted_at") {
      continue
    }
    const a = JSON.stringify(before[key])
    const b = JSON.stringify(after[key])
    if (a !== b) {
      diff[key] = { from: before[key], to: after[key] }
    }
  }

  return diff
}

/**
 * Try to extract the entity snapshot from the response body.
 * Handles { purchase_order: {...} }, { vendor: {...} }, plain objects, etc.
 */
function extractEntityFromResponse(
  body: unknown,
  entityType: string,
): Record<string, unknown> | null {
  if (!body || typeof body !== "object") return null

  const obj = body as Record<string, unknown>

  if (obj[entityType] && typeof obj[entityType] === "object") {
    return obj[entityType] as Record<string, unknown>
  }

  if (obj.id && typeof obj.id === "string") {
    return obj as Record<string, unknown>
  }

  if (obj.email && typeof obj.email === "string") {
    return obj as Record<string, unknown>
  }

  return null
}

// ── Middleware ───────────────────────────────────────────────────────────────

export function auditMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next()
  }

  const resolver = resolverForPath(req.path)
  const entityType = resolver?.entityType ?? inferEntityType(req.path)

  const startTime = Date.now()
  let entityId = extractEntityId(req.path)

  // Invitations use email query param as entity identifier for DELETE
  if (!entityId && req.path.startsWith("/admin/invite-roles")) {
    const email = (req.query as Record<string, string>).email
    if (email) entityId = email
  }

  const isCreate = req.method === "POST"
  const needsBefore = !isCreate && entityId != null && resolver != null

  ;(async () => {
    let beforeSnapshot: Record<string, unknown> | null = null

    if (needsBefore && entityId && resolver) {
      try {
        beforeSnapshot = await resolver.fetchBefore(req, entityId)
      } catch {
        // If we can't fetch before, we still continue — log what we can.
      }
    }

    // Intercept the response to capture the after-state and status code
    const originalJson = res.json.bind(res)
    interceptJson(res, function (body: unknown) {
      const durationMs = Date.now() - startTime
      const responseStatus = res.statusCode

      // Fire-and-forget: persist audit log after response is sent
      setImmediate(() => {
        persistAuditLog(
          req,
          entityType,
          entityId,
          beforeSnapshot,
          body,
          responseStatus,
          durationMs,
        )
      })
      return originalJson(body)
    })

    next()
  })().catch((err) => {
    console.error("[AuditMiddleware] Error in before-fetch:", err)
    next()
  })
}

async function persistAuditLog(
  req: MedusaRequest,
  entityType: string,
  entityIdFromPath: string | null,
  beforeSnapshot: Record<string, unknown> | null,
  responseBody: unknown,
  responseStatus: number,
  durationMs: number,
) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

    const authUser = authContextOf(req)
    const userId = authUser?.actor_id || "system"

    // Determine after snapshot & entity ID
    let afterSnapshot: Record<string, unknown> | null = null
    let entityId = entityIdFromPath

    if (req.method === "DELETE") {
      afterSnapshot = null
    } else {
      afterSnapshot = extractEntityFromResponse(responseBody, entityType)
      if (req.method === "POST" && afterSnapshot?.id) {
        entityId = afterSnapshot.id as string
      }
      if (!entityId && afterSnapshot?.email) {
        entityId = afterSnapshot.email as string
      }
    }

    // Sanitize snapshots and compute diff
    const sanitizedBefore = sanitizeBody(beforeSnapshot)
    const sanitizedAfter = sanitizeBody(afterSnapshot)
    const changes = computeChanges(sanitizedBefore, sanitizedAfter)

    // Sanitize request body
    const sanitizedRequestBody = sanitizeBody(
      req.body as Record<string, unknown> | null,
    )

    // Build the action string: "POST /admin/tenders"
    const action = `${req.method} ${req.path}`

    const persisted = await uamService.logAuditEntry({
      user_id: userId,
      action,
      http_method: req.method,
      entity_type: entityType,
      entity_id: entityId || null,
      changes,
      request_body: sanitizedRequestBody,
      response_status: responseStatus,
      ip_address: req.ip || null,
      user_agent: req.headers["user-agent"] || null,
      duration_ms: durationMs,
    })

    // Emit audit.entry_created so notification dispatchers (and any other
    // downstream consumers) can react. Only emit on successful mutations
    // (2xx) — failed/denied mutations don't deserve to fan out as events.
    if (responseStatus >= 200 && responseStatus < 300) {
      try {
        const eventBus = req.scope.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
        await eventBus?.emit?.({
          name: "audit.entry_created",
          data: {
            audit_log_id: (persisted as { id?: string } | undefined)?.id,
            user_id: userId,
            action,
            http_method: req.method,
            entity_type: entityType,
            entity_id: entityId || null,
            changes,
            response_status: responseStatus,
            // The notification permission map's event_id format for audit-
            // sourced events: `<entity_type>.<verb>` where verb is derived
            // from the HTTP method (POST → created, PATCH/PUT → updated,
            // DELETE → deleted).
            notification_event_id: deriveAuditEventId(
              entityType,
              req.method
            ),
          },
        })
      } catch (emitErr) {
        // Audit row is already written — emit failure is informational.
        console.error("[AuditMiddleware] audit.entry_created emit failed:", emitErr)
      }
    }
  } catch (err) {
    console.error("[AuditMiddleware] Failed to persist audit log:", err)
  }
}

/**
 * Derives a stable notification event id from an audit row, used by the
 * audit-driven notification dispatcher (`subscribers/notify-from-audit.ts`).
 * Maps to the keys in `src/lib/notification-permission-map.ts`. Only events
 * whose `source: "audit"` will actually fire — others are dropped by the
 * dispatcher.
 *
 * Examples:
 *   POST   /admin/orders             → "order.created"
 *   PATCH  /admin/orders/:id         → "order.updated"
 *   DELETE /admin/orders/:id         → "order.deleted"
 */
function deriveAuditEventId(entityType: string, httpMethod: string): string {
  const verb =
    httpMethod === "POST"
      ? "created"
      : httpMethod === "DELETE"
        ? "deleted"
        : "updated"
  return `${entityType}.${verb}`
}
