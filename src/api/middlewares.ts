import {
  authenticate,
  defineMiddlewares,
  type MedusaRequest,
  type MedusaResponse,
  type MedusaNextFunction,
} from "@medusajs/framework/http"
import { cerbosService } from "../services/cerbos"
import {
  accessAttributes,
  createAuthorizationMiddleware,
  CerbosService as CortexCerbosService,
  type RoleProvider,
  type AuthzRequest,
  type AuthzResponse,
  type AuthzNext,
  type AuthorizationMiddlewareOptions,
} from "@cortex/authz"
import { UAM_MODULE } from "@cortex/uam"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import {
  scopeDocumentsToOwner,
  scopeFoldersToOwner,
  scopeFolderTreeToOwner,
  guardFolderOwnership,
  guardUploadFolderOwnership,
  filterRestrictedDocuments,
  isReadableViaAttachedEntity,
  type DocumentEntityLinkRow,
  scopeEntityDocumentsToOwner,
  createEntityAttachmentReadGuard,
  createDocumentAttachGuard,
  isDocumentCollectionSegment,
  documentSubrouteAction,
} from "./document-vault-scope"
import { customErrorHandler } from "../lib/api-error-handler"
import { sendError, ApiErrorCode } from "../lib/api-errors"
import { requestIdMiddleware } from "../lib/request-id-middleware"
import { requestLoggingMiddleware } from "../lib/request-logging-middleware"
import { auditMiddleware } from "../lib/audit-middleware"
import { filterResponseRecords } from "../lib/field-filter-response"
import {
  cerbosFieldFilterMiddleware,
  cerbosFieldValidateMiddleware,
} from "./middlewares/cerbos-field-filter.middleware"
import { rateLimitMiddleware } from "../lib/auth/rate-limit-middleware"
import { loginResponseMiddleware } from "../lib/auth/login-middleware"
import { loginMethodGuardMiddleware } from "../lib/auth/login-method-guard-middleware"
import { twoFactorGateMiddleware } from "../lib/auth/two-factor-gate-middleware"
import { passwordChangeMiddleware } from "../lib/auth/password-change-middleware"
import { banEnforcementMiddleware } from "../lib/auth/ban-enforcement"
import {
  requireTenantAssigned,
  tenantContextMiddleware,
  networkScopePaths,
  tenantScopeIds,
} from "../lib/tenancy/tenant-context"
import { withProjectRolePermissions } from "../lib/tenancy/project-role"
import { WMS_MODULE, type WmsModuleService } from "../modules/wms"
import { superAdminOnlyMiddleware } from "../lib/auth/super-admin-only-middleware"
import { tokenIssueGateMiddleware } from "../lib/auth/token-issue-gate-middleware"
import { logger } from "../lib/logger"
// F4.1 — POM supplies the distribution location scope for store-scoped authz.
import { POM_MODULE } from "../modules/pom"
import {
  grnAccess,
  indentAccess,
  LOCATION_DIMENSION,
  stockMovementAccess,
  vendorAccess,
} from "../modules/pom/policy/access"
import { authContextOf } from "../lib/request-context"
import type { UAMService } from "@cortex/uam"
import type POMService from "../modules/pom/service"
import type { DocumentVaultModuleService } from "@cortex/document-vault"
import { interceptJson } from "../lib/intercept-json"

// Route prefix to Cerbos resource mapping
const ROUTE_RESOURCE_MAP: Record<string, string> = {
  "/admin/purchase-orders": "purchase_order",
  "/admin/vendors": "vendor",
  "/admin/contracts": "contract",
  // F4.1 — distribution masters. `stock-levels` is gated by location_profile:
  // seeing what a location holds is the same entitlement as seeing the
  // location, and inventing a second resource for a read-only view would mean
  // two permissions to keep in step for no gain.
  "/admin/locations": "location_profile",
  "/admin/stock-levels": "location_profile",
  // Deciding who may act at a location is the same entitlement as
  // administering the location itself, so it shares the resource.
  "/admin/user-locations": "location_profile",
  "/admin/vendor-items": "vendor_item",
  // F4.1 — distribution flow. `stock-adjustments` is gated by stock_movement:
  // an adjustment IS a movement, and the route only exists because posting one
  // by hand is a different privilege from reading history.
  // WMS water network — isolated per Project and scope (modules/wms/policy).
  // The approvals inbox lists Circle set-up, so it reads as `wms_circle`.
  "/admin/wms/circles": "wms_circle",
  "/admin/wms/approvals": "wms_circle",
  "/admin/wms/ulbs": "wms_ulb",
  "/admin/wms/dmas": "wms_dma",
  "/admin/wms/sub-dmas": "wms_sub_dma",
  "/admin/wms/consumers": "wms_consumer",
  "/admin/wms/meters": "wms_meter",
  "/admin/wms/team": "wms_team",
  "/admin/indents": "indent",
  "/admin/grns": "grn",
  "/admin/stock-movements": "stock_movement",
  "/admin/stock-adjustments": "stock_movement",
  // Suggestions are gated by `reorder_rule` with the `evaluate` action: reading
  // a suggestion exposes vendor lead times and order quantities, which is a
  // commercially fuller picture than reading the rule that produced it.
  // A run reads rules and writes suggestions, so it is gated by the rule with
  // the `evaluate` action — the same entitlement the suggestions list uses.
  "/admin/replenishment-runs": "reorder_rule",
  // Rebuilding the demo dataset rewrites rules and history wholesale, so it
  // needs at least the entitlement to evaluate them. The environment check in
  // the route is the real guard.
  "/admin/demo-data": "reorder_rule",
  "/admin/item-profiles": "item_profile",
  // F6.1 — packaging ladder and tier pricing. The prices route is gated by
  // `product_packaging_price` for every method including the PUT preview:
  // resolving a hypothetical line returns MSP and margin, so ungating it would
  // be a side channel around the field permissions on the stored rate.
  "/admin/packaging-units": "packaging_unit",
  "/admin/product-packaging": "product_packaging",
  "/admin/packaging-prices": "product_packaging_price",
  // The line builder returns totals and rates, so it is gated as pricing data
  // rather than as packaging structure.
  "/admin/packaging-lines": "product_packaging_price",
  "/admin/demand-overrides": "demand_override",
  "/admin/reorder-rules": "reorder_rule",
  "/admin/reorder-suggestions": "reorder_rule",
  "/admin/roles": "role",
  // System routes — gated by the "role" resource (requires role.read)
  "/admin/user-roles": "role",
  "/admin/invite-roles": "role",
  "/admin/invitations": "role",
  "/admin/audit": "role",
  "/admin/field-definitions": "role",
  "/admin/field-access-log": "role",
  "/admin/delegations": "role",
  "/admin/documents": "document",
  "/admin/folders":   "document",
  "/admin/upload":    "document",
  "/admin/document-types": "document",
  "/admin/saved-views": "saved_view",
  // Org-wide notification config — super_admin write, all read.
  "/admin/notification-config": "notification_config",
  // Per-user notification preferences (per-event + global). Owner-only via
  // policy condition; route handlers additionally scope all queries to the
  // calling user, so the API surface itself can never leak cross-user.
  "/admin/notification-preferences": "notification_preference",
  // Mimir module routes
  "/admin/mimir/skill-scores": "mimir_skill_score",
  "/admin/mimir/developers": "mimir_developer",
  "/admin/mimir/frd":        "mimir_frd_draft",
  // Task-description templates have their own resource (mimir_task_template) so
  // template edits don't run the FRD-draft owner rules / attribute lookup.
  "/admin/mimir/templates":  "mimir_task_template",
  // Tech-stack catalogue — managed list selectable on Technology-axis scores.
  "/admin/mimir/tech-stacks": "mimir_tech_stack",
  // ClickUp lookup/invite helpers (list members/spaces/lists, create developer
  // from ClickUp). They exist to support developer management, so they gate on
  // the same resource — GET lookups need mimir_developer.read, and the
  // from-clickup create is already covered by the /developers prefix (create).
  "/admin/mimir/clickup":    "mimir_developer",
}

// HTTP method to default action
const METHOD_ACTION_MAP: Record<string, string> = {
  GET: "read",
  POST: "create",
  PUT: "update",
  PATCH: "update",
  DELETE: "delete",
}

// URL suffix to override action
const ACTION_SUFFIXES: Array<{ suffix: string; action: string }> = [
  { suffix: "/approve", action: "approve" },
  { suffix: "/reject", action: "reject" },
  { suffix: "/submit", action: "submit" },
  { suffix: "/cancel", action: "cancel" },
  // Acknowledging a late delivery amends an existing order rather than
  // creating anything, so it must not fall through to the POST default of
  // `create` — that would let anyone able to raise a purchase order silence a
  // warning on someone else's.
  { suffix: "/accept-late", action: "update" },
  { suffix: "/activate", action: "activate" },
  // Setting a vendor's risk level is its own permission, separate from
  // editing the vendor, so an editor cannot downgrade risk to slip past
  // the activation check.
  { suffix: "/risk", action: "set_risk" },
  { suffix: "/deactivate", action: "deactivate" },
  { suffix: "/blacklist", action: "blacklist" },
  { suffix: "/terminate", action: "terminate" },
  { suffix: "/export", action: "export" },
  { suffix: "/deliveries", action: "receive_delivery" },
  // F4.1: confirming a GRN at the store. Distinct from `/deliveries`, which is
  // the vendor → warehouse receipt on a purchase order.
  { suffix: "/receive", action: "receive" },
  { suffix: "/decompose", action: "decompose" },
  { suffix: "/commit", action: "commit" },
]

function getResourceFromPath(path: string): string | null {
  for (const [prefix, resource] of Object.entries(ROUTE_RESOURCE_MAP)) {
    if (path.startsWith(prefix)) {
      return resource
    }
  }
  return null
}

/** Drop the query string (and any fragment) from a URL path. */
function stripQueryString(path: string): string {
  return path.split(/[?#]/, 1)[0]
}

function getActionFromRequest(method: string, path: string): string {
  // F3.2: every document share sub-route — list, create, revoke — is the
  // "share" action. Listing is NOT a plain "read": it returns the public link
  // tokens, which a share recipient must not be able to harvest.
  const documentAction = documentSubrouteAction(path)
  if (documentAction) {
    return documentAction
  }

  // F4.1: reading a suggestion is `evaluate`, not `read`. It exposes vendor
  // lead times and order quantities — a commercially fuller picture than the
  // rule that produced it — so it is separately grantable.
  if (path.startsWith("/admin/reorder-suggestions")) {
    return "evaluate"
  }
  // WMS Circle set-up (SRS BR-H-08): the maker submits — an edit of the
  // draft — and the checker approves or sends back, both the `approve` action.
  if (path.startsWith("/admin/wms/")) {
    if (path.endsWith("/submit")) return "update"
    if (path.endsWith("/approve") || path.endsWith("/reject")) return "approve"
  }
  for (const { suffix, action } of ACTION_SUFFIXES) {
    if (path.endsWith(suffix)) {
      return action
    }
  }
  // WMS follows Medusa's convention: POST to a record (`/admin/wms/meters/:id`)
  // edits it. Left to the POST default it would be checked as `create`, so a
  // role allowed to edit meters but not register them could do neither.
  if (method === "POST" && /^\/admin\/wms\/[\w-]+\/[^/]+$/.test(path)) {
    return "update"
  }
  return METHOD_ACTION_MAP[method] || "read"
}

function getResourceIdFromPath(path: string): string | null {
  // Match patterns like /admin/purchase-orders/{id} or /admin/purchase-orders/{id}/approve
  const match = path.match(
    /\/admin\/(?:purchase-orders|vendors|contracts|roles|documents|field-definitions|user-roles|saved-views|notification-config|notification-preferences|indents|grns)\/([^/]+)/,
  )
  if (match) {
    // `/admin/documents/entity` and `/admin/documents/upload` are collection
    // routes, not a document called "entity" — check them as the collection.
    if (
      path.startsWith("/admin/documents/") &&
      isDocumentCollectionSegment(match[1])
    ) {
      return null
    }
    return match[1]
  }

  // WMS nested paths: /admin/wms/{resource}/{id}
  const wmsMatch = path.match(/\/admin\/wms\/[\w-]+\/([^/]+)/)
  if (wmsMatch) {
    return wmsMatch[1]
  }

  // Mimir nested paths: /admin/mimir/{resource}/{id}
  const mimirMatch = path.match(/\/admin\/mimir\/[\w-]+\/([^/]+)/)
  return mimirMatch ? mimirMatch[1] : null
}

/**
 * D1 — can the caller read a business record this document is attached to?
 * Only computed for reads (GET covers view and download): it costs a Cerbos
 * check per linked record, and attachment inheritance grants read only.
 * Isolated from the other document attributes so a lookup failure denies the
 * inheritance (`false`) without stripping ownership/share attributes.
 */
async function readableViaEntity(
  req: MedusaRequest,
  documentId: string,
): Promise<boolean> {
  if (req.method !== "GET") {
    return false
  }
  try {
    const dms = req.scope.resolve<{
      getEntitiesForDocument: (id: string) => Promise<DocumentEntityLinkRow[]>
    }>(DMS_MODULE)
    return await isReadableViaAttachedEntity(
      await dms.getEntitiesForDocument(documentId),
      (target) => canAccessResource(req, target.resource, "read", target.id),
    )
  } catch {
    return false
  }
}

/**
 * Get resource attributes from the POM module for conditional policy checks
 */
async function getResourceAttributes(
  req: MedusaRequest,
  resource: string,
  resourceId: string,
): Promise<Record<string, unknown>> {
  try {
    const pomService = req.scope.resolve<POMService>("pom")

    switch (resource) {
      case "purchase_order": {
        const po = await pomService.retrievePurchaseOrder(resourceId)
        return {
          id: po.id,
          status: po.status,
          amount: Number(po.total_amount) || 0,
          created_by: po.created_by,
          department: po.metadata?.department || "",
          vendor_id: po.vendor_id,
        }
      }
      // F4.1 SC-1 / SC-5 — the location and segregation fields the access
      // declarations read (store/warehouse ends, requester, dispatcher),
      // taken from the same declaration the policy compiles.
      case "indent": {
        const indent = await pomService.retrieveIndent(resourceId)
        return {
          id: indent.id,
          status: indent.status,
          ...accessAttributes(indentAccess, indent),
        }
      }
      case "grn": {
        const grn = await pomService.retrieveGrn(resourceId)
        return {
          id: grn.id,
          status: grn.status,
          ...accessAttributes(grnAccess, grn),
        }
      }
      case "vendor": {
        const vendor = await pomService.retrieveVendor(resourceId)
        return {
          id: vendor.id,
          status: vendor.status,
          // Gates activation (vendor policy `dynamic_activate`).
          risk_level: vendor.risk_level,
          // created_by / risk_assessed_by: segregation of duties on activate.
          ...accessAttributes(vendorAccess, vendor),
          credit_limit: Number(vendor.credit_limit) || 0,
        }
      }
      case "contract": {
        const contract = await pomService.retrieveContract(resourceId)
        return {
          id: contract.id,
          status: contract.status,
          value: Number(contract.total_value) || 0,
          created_by: contract.metadata?.created_by || "",
          requires_legal_review:
            contract.metadata?.requires_legal_review || false,
        }
      }
      case "role": {
        const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
        const role = await uamService.retrieveRole(resourceId)
        const userCount = await uamService.getRoleUserCount(resourceId)
        return {
          id: role.id,
          is_system_role: role.is_system_role,
          approval_limit: Number(role.approval_limit) || 0,
          name: role.name,
          user_count: userCount,
        }
      }
      case "document": {
        const dmsService = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)
        const doc = await dmsService.retrieveDocument(resourceId)
        // F3.2: feed the sharing + sensitivity attributes the document Cerbos
        // policy depends on (is_shared, shared_with_{users,roles,departments},
        // shared_can_{update,delete}_*, sensitivity). Without this merge the
        // policy's share + field-sensitivity rules silently evaluate to false.
        const authz = await dmsService.getDocumentAuthzAttributes(resourceId)
        return {
          id: doc.id,
          folder_id: doc.folder_id || "",
          is_deleted: doc.is_deleted,
          // created_by, department, sharing + sensitivity attributes:
          ...authz,
          readable_via_entity: await readableViaEntity(req, resourceId),
        }
      }
      // WMS: the record's TRUE Project (unscoped lookup — Cerbos must see
      // the owner, not the caller's view). A failed lookup falls through to
      // `{ id }`, which carries no tenant_id, so the tenant-isolation rule
      // denies it (fail closed).
      // A team "record" is the target person's membership of the Project the
      // caller works in (or the one being created there), so it is always in
      // the caller's Project; the team routes check the scope rules.
      case "wms_team": {
        const [projectId] = tenantScopeIds()
        return projectId ? { id: resourceId, tenant_id: projectId } : { id: resourceId }
      }
      case "wms_circle":
      case "wms_ulb": {
        const wms = req.scope.resolve<WmsModuleService>(WMS_MODULE)
        const record =
          resource === "wms_circle"
            ? await wms.retrieveCircle(resourceId)
            : await wms.retrieveUlb(resourceId)
        return { id: record.id, tenant_id: record.tenant_id, scope_path: record.scope_path }
      }
      case "wms_dma":
      case "wms_sub_dma":
      case "wms_consumer":
      case "wms_meter": {
        const wms = req.scope.resolve<WmsModuleService>(WMS_MODULE)
        const record =
          resource === "wms_dma"
            ? await wms.retrieveDma(resourceId)
            : resource === "wms_sub_dma"
              ? await wms.retrieveSubDma(resourceId)
              : resource === "wms_consumer"
                ? await wms.retrieveConsumer(resourceId)
                : await wms.retrieveSmartMeter(resourceId)
        return {
          id: record.id,
          tenant_id: record.tenant_id,
          // Absent only for a row the migration has not reached: the
          // hierarchy rule then denies narrowed users (fail closed).
          ...(record.scope_path ? { scope_path: record.scope_path } : {}),
        }
      }
      case "mimir_frd_draft": {
        // Feeds R.attr the mimir_frd_draft policy's pm_owner_* rules depend on
        // (pm_developer_id, status). Without this the update/commit/decompose
        // owner rules silently evaluate to false. Mimir is a plugin now, but the
        // module container key is still "mimir".
        // @cortex/mimir ships no service types; this is the one method used.
        const mimirService = req.scope.resolve<{
          retrieveMimirFrdDraft: (
            id: string,
          ) => Promise<{ id: string; pm_developer_id?: string | null; status?: string }>
        }>("mimir")
        const draft = await mimirService.retrieveMimirFrdDraft(resourceId)
        return {
          id: draft.id,
          pm_developer_id: draft.pm_developer_id,
          status: draft.status,
        }
      }
      default:
        return { id: resourceId }
    }
  } catch {
    // Resource may not exist yet (e.g., during creation)
    return { id: resourceId }
  }
}

/**
 * Attributes for a create, which names no record yet (F4.1 SC-1): the location
 * the new record would land at, so the scope rule checks the right end.
 *   - indent → the store it is raised for;
 *   - grn → the warehouse it leaves from (taken from the indent when dispatching
 *     against one, from the body for a push);
 *   - stock adjustment → the location adjusted.
 * Anything else, or a malformed body, yields `{}` — the scope rule then has no
 * field to match and denies, and the route's own validation reports the error.
 */
async function getCollectionAttributes(
  req: MedusaRequest,
  resource: string,
  action: string,
): Promise<Record<string, unknown>> {
  if (action !== "create") {
    return {}
  }
  const body = (req.body ?? {}) as Record<string, unknown>
  try {
    switch (resource) {
      case "indent":
        return accessAttributes(indentAccess, body)
      case "grn": {
        if (typeof body.indent_id === "string" && body.indent_id) {
          const pom = req.scope.resolve<POMService>(POM_MODULE)
          const indent = await pom.retrieveIndent(body.indent_id)
          return accessAttributes(grnAccess, {
            from_location_id: indent.warehouse_location_id,
            to_location_id: indent.store_location_id,
          })
        }
        return accessAttributes(grnAccess, body)
      }
      case "stock_movement":
        return accessAttributes(stockMovementAccess, body)
      default:
        return {}
    }
  } catch {
    // e.g. an unknown indent id — deny on scope; the route reports not-found.
    return {}
  }
}

const RESOURCE_LABELS: Record<string, string> = {
  purchase_order: "Purchase Order",
  vendor: "Vendor",
  indent: "Indent",
  grn: "Dispatch Note",
  stock_movement: "Stock Movement",
  contract: "Contract",
  role: "Role",
  document: "Document",
}

/** Ordering of vendor risk levels, for comparing against a role's ceiling. */
const RISK_ORDER: Record<string, number> = { low: 1, medium: 2, high: 3 }

/**
 * Generate human-readable denial reason with per-module context
 */
function getDenialReason(
  action: string,
  resource: string,
  resourceAttrs: Record<string, unknown>,
  principalAttrs: Record<string, unknown>,
  actionLimits: Record<string, Record<string, unknown>>,
): string {
  const resourceLabel = RESOURCE_LABELS[resource] || resource
  const self = principalAttrs.id

  // Segregation of duties (./modules/pom/policy/access.ts) — checked first:
  // these deny whatever else the principal holds.
  if (resource === "indent" && action === "approve" && resourceAttrs.requested_by === self) {
    return "You cannot approve an indent you raised. Another approver at the supplying warehouse must approve it."
  }
  if (resource === "grn" && action === "receive" && resourceAttrs.dispatched_by === self) {
    return "You cannot receive a dispatch you sent. Someone at the receiving store must confirm it."
  }
  if (resource === "vendor" && action === "activate") {
    if (resourceAttrs.created_by === self) {
      return "You cannot activate a vendor you created."
    }
    if (resourceAttrs.risk_assessed_by === self) {
      return "You cannot activate a vendor whose risk you assessed."
    }
    const risk = String(resourceAttrs.risk_level ?? "low")
    const maxRisk = actionLimits.activate?.max_risk_level
    if (typeof maxRisk === "string" && RISK_ORDER[risk] > (RISK_ORDER[maxRisk] ?? 0)) {
      return `This vendor is ${risk} risk; you may activate vendors up to ${maxRisk} risk.`
    }
    if (risk === "high" && principalAttrs.can_approve_high_risk !== true && maxRisk !== "high") {
      return "This vendor is high risk; activating it needs high-risk approval rights."
    }
  }

  if (action === "approve" || action === "reject") {
    if (resourceAttrs.created_by === principalAttrs.id) {
      return `You cannot ${action} your own ${resourceLabel}s.`
    }
    const amount = Number(resourceAttrs.amount || resourceAttrs.value) || 0
    // Only the per-action "Max Amount" (permission matrix) caps approvals now;
    // the role-level approval limit is disabled pending the Approval
    // Workflows redesign, so it must not appear in denial messages either.
    const effectiveLimit = Number(actionLimits[action]?.max_amount) || 0
    if (amount > 0 && effectiveLimit > 0 && amount > effectiveLimit) {
      return `The amount (₹${amount.toLocaleString()}) exceeds your ${action} limit of ₹${effectiveLimit.toLocaleString()} for ${resourceLabel}s.`
    }
    if (
      resourceAttrs.status !== "submitted" &&
      resourceAttrs.status !== "draft" &&
      resourceAttrs.status !== "pending_approval"
    ) {
      return `This ${resourceLabel} cannot be ${action === "approve" ? "approved" : "rejected"} because its status is "${resourceAttrs.status}".`
    }
  }

  if (action === "submit") {
    if (resourceAttrs.status !== "draft") {
      return `Only draft ${resourceLabel}s can be submitted.`
    }
    const amount = Number(resourceAttrs.amount) || 0
    const submitLimit = Number(actionLimits.submit?.max_amount) || 0
    if (amount > 0 && submitLimit > 0 && amount > submitLimit) {
      return `The amount (₹${amount.toLocaleString()}) exceeds your submit limit of ₹${submitLimit.toLocaleString()} for ${resourceLabel}s.`
    }
    if (amount > 0) {
      return `You do not have permission to submit this ${resourceLabel}.`
    }
  }

  if (action === "update" && resourceAttrs.status !== "draft") {
    return `Only draft ${resourceLabel}s can be edited.`
  }

  if (action === "delete" && resourceAttrs.status !== "draft") {
    return `Only draft ${resourceLabel}s can be deleted.`
  }

  return `You do not have permission to ${action} this ${resourceLabel}.`
}

/**
 * Enforce app-layer conditions that cannot be checked in Cerbos policies.
 * Returns a denial reason string if conditions fail, or null if all pass.
 */
function checkAppLayerConditions(
  action: string,
  resource: string,
  actionConds: Record<string, unknown>,
  req: MedusaRequest,
): string | null {
  const resourceLabel = RESOURCE_LABELS[resource] || resource

  // require_notes: request body must have a non-empty notes field
  if (actionConds.require_notes === true) {
    const body = req.body as
      | { notes?: unknown; reason?: unknown; comment?: unknown }
      | undefined
    const notes = body?.notes || body?.reason || body?.comment || ""
    const minLength = Number(actionConds.min_notes_length) || 1
    if (typeof notes !== "string" || notes.trim().length < minLength) {
      return `Notes are required to ${action} this ${resourceLabel}. Minimum ${minLength} character(s).`
    }
  }

  // require_attachment: request body must reference attachments
  if (actionConds.require_attachment === true) {
    const body = req.body as
      | { attachments?: unknown; files?: unknown }
      | undefined
    const attachments = body?.attachments || body?.files || []
    const minCount = Number(actionConds.min_attachments) || 1
    if (!Array.isArray(attachments) || attachments.length < minCount) {
      return `At least ${minCount} attachment(s) required to ${action} this ${resourceLabel}.`
    }
  }

  // business_hours_only: 9am-6pm local time
  if (actionConds.business_hours_only === true) {
    const hour = new Date().getHours()
    if (hour < 9 || hour >= 18) {
      return `${action} on ${resourceLabel}s is only allowed during business hours (9:00 AM - 6:00 PM).`
    }
  }

  // no_weekends
  if (actionConds.no_weekends === true) {
    const day = new Date().getDay()
    if (day === 0 || day === 6) {
      return `${action} on ${resourceLabel}s is not allowed on weekends.`
    }
  }

  return null
}

/**
 * Authorization middleware that checks Cerbos permissions
 */
async function authorizationMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  // ⚠️ KNOWN BUG (F3.2 investigation 2026-06-11): these middlewares are
  // registered without a `method`, so the framework mounts them via
  // `app.use(matcher, handler)`. Express matches the whole path into
  // `req.baseUrl` and leaves `req.path` as "/", so `getResourceFromPath`
  // returns null and authorization is SILENTLY SKIPPED for every request —
  // i.e. Cerbos enforcement is currently OFF app-wide. The one-line fix is to
  // use the full path (req.originalUrl), but turning enforcement on also
  // requires the RBAC role data to resolve (getUserRoleNames reads the empty
  // UAM `user_role` table while assignments live in `user_rbac_role`, and role
  // names must match the policy). Until that is reconciled, activating this
  // denies everyone including the super-admin. See the F3.2 open-bugs writeup.
  const resource = getResourceFromPath(req.path)

  // No resource mapping found, skip authorization
  if (!resource) {
    return next()
  }

  // Get authenticated user
  const authUser = authContextOf(req)
  if (!authUser?.actor_id) {
    return sendError(res, ApiErrorCode.UNAUTHORIZED, "Authentication required", 401)
  }

  const userId = authUser.actor_id
  const action = getActionFromRequest(req.method, req.path)
  const resourceId = getResourceIdFromPath(req.path)

  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

    // Load user's roles, attributes, permissions, action limits from UAM module
    const [roleNames, userAttributes, customPermissions, delegation, actionLimits] =
      await Promise.all([
        uamService.getUserRoleNames(userId),
        uamService.getUserAttributes(userId),
        uamService.getUserPermissions(userId),
        uamService.getActiveDelegation(userId, resource),
        uamService.getUserActionLimits(userId, resource),
      ])

    // Load resource attributes for conditional checks (only when we have an ID)
    const resourceAttributes = resourceId
      ? await getResourceAttributes(req, resource, resourceId)
      : { id: "*" }

    // Build per-action conditions payload for Cerbos
    const conditionsPayload =
      Object.keys(actionLimits).length > 0
        ? { action_limits: actionLimits }
        : undefined

    // Check with Cerbos
    const result = await cerbosService.checkPermissionWithContext({
      principalId: userId,
      principalRoles: roleNames.length > 0 ? roleNames : ["user"],
      principalAttributes: userAttributes,
      resource,
      resourceId: resourceId || "*",
      resourceAttributes,
      action,
      customPermissions,
      conditions: conditionsPayload,
      delegation: delegation || undefined,
    })

    // Enforce app-layer conditions (require_notes, require_attachment, time checks)
    // These are checked after Cerbos allows, before the action proceeds
    if (result.allowed) {
      const actionConds = actionLimits[action] || {}
      const appLayerDenial = checkAppLayerConditions(
        action,
        resource,
        actionConds,
        req,
      )
      if (appLayerDenial) {
        result.allowed = false
        result.reason = appLayerDenial
      }
    }

    // Log the check
    uamService
      .logPermissionCheck({
        actor_id: userId,
        actor_roles: roleNames,
        actor_department: userAttributes.department ?? undefined,
        action,
        resource_type: resource,
        resource_id: resourceId ?? undefined,
        resource_attributes: resourceAttributes,
        principal_attributes: userAttributes,
        conditions_evaluated: {
          custom_permissions: !!customPermissions,
          action_limits: actionLimits,
        },
        decision: result.allowed ? "ALLOW" : "DENY",
        denial_reason: result.reason,
        ip_address: req.ip,
        user_agent: req.headers["user-agent"],
      })
      .catch((err: Error) =>
        console.error("Failed to log audit:", err.message),
      )

    if (!result.allowed) {
      return sendError(res, ApiErrorCode.FORBIDDEN, "Permission denied", 403, {
        resource,
        action,
        reason: getDenialReason(action, resource, resourceAttributes, {
          ...userAttributes,
          id: userId,
        }, actionLimits),
      })
    }

    // Attach auth context to request for use in route handlers
    Object.assign(req, {
      authContext: {
        userId,
        resource,
        action,
        userRoles: roleNames,
        userAttributes,
        resourceAttributes,
      },
    })

    next()
  } catch (error) {
    console.error("Authorization middleware error:", error)
    // If Cerbos is down, decide policy: fail-open or fail-closed
    // Default: fail-closed (deny)
    return sendError(res, ApiErrorCode.SERVICE_UNAVAILABLE, "Authorization service unavailable", 503)
  }
}

// ── @cortex/authz authorization middleware ───────────────────────────────────
// Resources are migrated off the legacy `authorizationMiddleware` (above) onto
// this library-built middleware incrementally, one matcher at a time. It uses
// the full ROUTE_RESOURCE_MAP, so it gates whichever resource the matcher it's
// registered on routes to. The library factory contains THE PATH FIX (resolves
// the resource from req.originalUrl, not the framework-stripped req.path), so
// authorization actually runs. Resources still on the legacy middleware behave
// exactly as before until their matcher is switched over.
const cortexCerbos = new CortexCerbosService()

function adaptUamRoleProvider(uam: UAMService, pom?: POMService): RoleProvider {
  return {
    getUserRoleNames: async (userId: string) => {
      const roles: string[] = await uam.getUserRoleNames(userId)
      // Every authenticated principal also carries the baseline "user" role.
      // The Cerbos policies' dynamic_* rules (driven by the permission matrix via
      // `custom_permissions`) are scoped to roles:["user"]; named roles like
      // "Viewer"/"New Roles" are the matrix layer, not policy role-gates. Without
      // this baseline, a user with read permission but no "user" role is denied.
      return roles.includes("user") ? roles : [...roles, "user"]
    },
    getUserAttributes: (userId) => uam.getUserAttributes(userId),
    /**
     * Scope assignments by dimension (F4.1 SC-1, spec §10.1), passed to Cerbos
     * as `P.attr.scopes` for the access declarations in
     * `modules/pom/policy/access.ts`. `location` comes from `UserLocation`.
     *
     * Fails to an EMPTY list for the dimension, never an absent key, so a
     * failed lookup denies everything location-scoped for a reason visible in
     * a trace — and never takes down every other authorization check.
     */
    getUserScopes: async (userId) => {
      let locationIds: string[] = []
      try {
        locationIds = (await pom?.getUserLocationIds?.(userId)) ?? []
      } catch (error) {
        logger.error(
          `[authz] location scope lookup failed for ${userId}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
      }
      // `tenant`: the request's Project (tenant context middleware) — the
      // scope the tenant isolation rule reads; `network`: the scope paths
      // inside it, which the hierarchy rule reads.
      return {
        [LOCATION_DIMENSION]: locationIds,
        tenant: tenantScopeIds(),
        network: networkScopePaths(),
      }
    },
    // WMS rights come from the role on the current Project's membership,
    // never from platform-wide roles (SRS BR-R-01, BR-T-07).
    getUserPermissions: async (userId) =>
      withProjectRolePermissions(uam, await uam.getUserPermissions(userId)),
    getUserActionLimits: (userId, resource) =>
      uam.getUserActionLimits(userId, resource),
    getActiveDelegation: (userId, resource) =>
      uam.getActiveDelegation(userId, resource),
    // @cortex/authz logs `resource_id: null` for collection checks; UAM's
    // audit input takes `undefined` instead. The created row isn't needed.
    logPermissionCheck: async (input) => {
      await uam.logPermissionCheck({
        ...input,
        resource_id: input.resource_id ?? undefined,
      })
    },
  }
}

/**
 * Options shared by every @cortex/authz middleware instance: the full
 * route-derived gate below and the targeted per-request checks
 * (`checkResourceAccess`), so all of them resolve principals, attributes and
 * denials identically.
 */
const cortexAuthzOptions: AuthorizationMiddlewareOptions = {
  cerbos: cortexCerbos,
  resolveRoleProvider: (req) =>
    adaptUamRoleProvider(
      // The library's AuthzRequest is framework-agnostic and omits `scope`.
      (req as unknown as MedusaRequest).scope.resolve<UAMService>(UAM_MODULE),
      // POM supplies the distribution location scope (SC-1).
      (req as unknown as MedusaRequest).scope.resolve<POMService>(POM_MODULE),
    ),
  // Full route→resource map (same as the legacy middleware), so this one
  // middleware gates whichever resource its registered matcher routes to —
  // including /admin/purchase-orders-grid (the AG page) via the prefix match.
  //
  // `fullPath` is derived from `req.originalUrl`, which carries the query
  // string. Strip it before matching: otherwise `getActionFromRequest`'s
  // `endsWith("/approve")` misses on `/approve?foo=bar`, and
  // `getResourceIdFromPath` captures IDs with `?query=...` appended — both
  // leading to wrong authorization decisions.
  getResource: (fullPath) => getResourceFromPath(stripQueryString(fullPath)),
  getAction: (method, fullPath) =>
    getActionFromRequest(method, stripQueryString(fullPath)),
  getResourceId: (fullPath) => getResourceIdFromPath(stripQueryString(fullPath)),
  loadResourceAttributes: (req, resource, id) =>
    getResourceAttributes(req as unknown as MedusaRequest, resource, id),
  loadCollectionAttributes: (req, resource, action) =>
    getCollectionAttributes(req as unknown as MedusaRequest, resource, action),
  responders: {
    unauthorized: (res) =>
      sendError(
        res as unknown as MedusaResponse,
        ApiErrorCode.UNAUTHORIZED,
        "Authentication required",
        401,
      ),
    forbidden: (res, info) =>
      sendError(res as unknown as MedusaResponse, ApiErrorCode.FORBIDDEN, "Permission denied", 403, {
        resource: info.resource,
        action: info.action,
        reason: info.reason,
      }),
    unavailable: (res) =>
      sendError(
        res as unknown as MedusaResponse,
        ApiErrorCode.SERVICE_UNAVAILABLE,
        "Authorization service unavailable",
        503,
      ),
  },
  checkAppLayerConditions: (action, resource, conds, req) =>
    checkAppLayerConditions(
      action,
      resource,
      conds,
      req as unknown as MedusaRequest,
    ),
  denialReason: (action, resource, resourceAttrs, principalAttrs, actionLimits) =>
    getDenialReason(
      action,
      resource,
      resourceAttrs,
      principalAttrs,
      actionLimits,
    ),
}

const cortexAuthzFactory = createAuthorizationMiddleware(cortexAuthzOptions)

/**
 * The WMS gate: as above, but a named record the caller may not even read
 * answers 404, never 403, so its existence in another Project or another
 * part of the network is not revealed (SRS BR-I-05, AC-UM-02 / 39).
 */
const wmsAuthzFactory = createAuthorizationMiddleware({
  ...cortexAuthzOptions,
  hideUnreadableRecords: true,
  responders: {
    ...cortexAuthzOptions.responders,
    notFound: (res) =>
      sendError(res as unknown as MedusaResponse, ApiErrorCode.RESOURCE_NOT_FOUND, "Not found", 404),
  },
})

async function wmsAuthorizationMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  return wmsAuthzFactory(
    req as unknown as AuthzRequest,
    res as unknown as AuthzResponse,
    next as unknown as AuthzNext,
  )
}

async function cortexAuthorizationMiddleware(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  return cortexAuthzFactory(
    req as unknown as AuthzRequest,
    res as unknown as AuthzResponse,
    next as unknown as AuthzNext,
  )
}

/**
 * Cerbos check of one action on one specific resource, independent of the
 * request path. Used where the resource being acted on is named in the query or
 * body rather than the URL (document attachments). Denials, audit logging and
 * failure handling are identical to `cortexAuthorizationMiddleware`.
 */
function checkResourceAccess(
  resource: string,
  action: string,
  resourceId: string,
) {
  const check = createAuthorizationMiddleware({
    ...cortexAuthzOptions,
    getResource: () => resource,
    getAction: () => action,
    getResourceId: () => resourceId,
  })
  return (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) =>
    check(
      req as unknown as AuthzRequest,
      res as unknown as AuthzResponse,
      next as unknown as AuthzNext,
    )
}

/**
 * Cerbos decision for one action on one resource, as a boolean — no response
 * is written. Same principal resolution and audit logging as the route
 * middleware. Any denial, missing actor or Cerbos failure is `false`.
 */
function canAccessResource(
  req: MedusaRequest,
  resource: string,
  action: string,
  resourceId: string,
): Promise<boolean> {
  return new Promise((resolve) => {
    const deny = () => resolve(false)
    const check = createAuthorizationMiddleware({
      ...cortexAuthzOptions,
      getResource: () => resource,
      getAction: () => action,
      getResourceId: () => resourceId,
      responders: { unauthorized: deny, forbidden: deny, unavailable: deny },
    })
    check(
      req as unknown as AuthzRequest,
      {} as AuthzResponse,
      (() => resolve(true)) as unknown as AuthzNext,
    ).catch(deny)
  })
}

// H1 / H4 — entity-attachment read + attach/detach guards (see
// document-vault-scope for the rules), bound to the real Cerbos check.
const entityAttachmentReadGuard =
  createEntityAttachmentReadGuard(checkResourceAccess)
const documentAttachGuard = createDocumentAttachGuard(checkResourceAccess)

// ==================== FIELD-LEVEL AUTHORIZATION MIDDLEWARE ====================

/**
 * Creates a middleware that filters response data based on field-level permissions.
 * Intercepts res.json() to apply field filtering before sending the response.
 */
function fieldFilterMiddleware(module: string) {
  return async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    const authUser = authContextOf(req)
    if (!authUser?.actor_id) {
      return next()
    }

    // Store original json method
    const originalJson = res.json.bind(res)

    // Override json to apply field filtering
    interceptJson(res, async function (data: unknown) {
      try {
        const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
        const userId = authUser.actor_id

        // Get user's roles
        const roles = await uamService.getUserRoles(userId)
        const roleIds = roles.map((r) => r.id)

        const context = {
          userId,
          roleIds,
          module,
          action: "view" as const,
        }

        // Filter every record in the response, whatever its shape: bare
        // arrays, `{ data }` / `{ items }`, and resource-named keys such as
        // `{ vendor_items: [...] }` or `{ indent: {...} }` (see
        // lib/field-filter-response.ts — the fixed-shape version let those
        // through unfiltered).
        return originalJson(
          await filterResponseRecords(data, {
            filterArray: (records) =>
              uamService.filterArrayForRole(records, context),
            filterOne: (record) => uamService.filterDataForRole(record, context),
          }),
        )
      } catch (error) {
        console.error("[FieldFilter] Error filtering response:", error)
        // Fail-closed: do not leak unfiltered data when field auth fails
        res.status(503)
        return originalJson({
          message: "Field-level authorization unavailable. Please try again later.",
          type: "service_unavailable",
        })
      }
    })

    next()
  }
}

/**
 * Creates a middleware that validates update payloads against field-level permissions.
 * Strips fields the user cannot edit from the request body.
 */
function fieldValidateMiddleware(module: string) {
  return async (
    req: MedusaRequest,
    res: MedusaResponse,
    next: MedusaNextFunction,
  ) => {
    // Only apply to write methods
    if (!["PUT", "PATCH", "POST"].includes(req.method)) {
      return next()
    }

    const authUser = authContextOf(req)
    if (!authUser?.actor_id || !req.body) {
      return next()
    }

    try {
      const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
      const userId = authUser.actor_id

      const roles = await uamService.getUserRoles(userId)
      const roleIds = roles.map((r) => r.id)

      const validation = await uamService.validateUpdatePayload(
        (req.body ?? {}) as Record<string, unknown>,
        {
          userId,
          roleIds,
          module,
          action: "edit" as const,
        },
      )

      if (validation.rejected.length > 0) {
        console.warn(
          `[FieldValidate] User ${userId} attempted to edit restricted fields in ${module}:`,
          validation.rejected,
        )

        // Silently strip restricted fields from payload
        req.body = validation.valid
        Object.assign(req, { _rejectedFields: validation.rejected })
      }

      next()
    } catch (error) {
      console.error("[FieldValidate] Error validating payload:", error)
      next()
    }
  }
}

export default defineMiddlewares({
  errorHandler: customErrorHandler,
  routes: [
    // ── Global middleware ──
    {
      matcher: "/*",
      middlewares: [requestIdMiddleware, requestLoggingMiddleware],
    },
    // Audit logging for ALL admin mutations — applied globally so new
    // routes are covered automatically. The middleware skips GET requests
    // internally and infers entity type from the URL when no explicit
    // resolver is registered.
    {
      matcher: "/admin/*",
      method: ["POST", "PUT", "PATCH", "DELETE"],
      middlewares: [auditMiddleware],
    },
    // D.2 — reject banned / revoked principals BEFORE Cerbos, on every /admin
    // request (all methods). Placed after the audit matcher (so a blocked
    // mutation is still logged) and before the per-resource authorization
    // middlewares, closing the JWT window where a ban wasn't enforced (D1-01).
    {
      matcher: "/admin/*",
      middlewares: [banEnforcementMiddleware],
    },
    // WMS multi-tenancy: resolve the user's Project membership for every
    // admin request (from @cortex/tenancy, never from the token) and run the
    // request in it. After ban enforcement, before any route's authorization.
    {
      matcher: "/admin/*",
      middlewares: [tenantContextMiddleware],
    },
    // UAM approval requests had NO authorization (not in ROUTE_RESOURCE_MAP,
    // and approveRequest checks status only), so any signed-in user could
    // approve/reject/escalate any request. Super-admin only until the
    // Approval Workflows redesign replaces this system.
    {
      matcher: "/admin/approval-requests*",
      middlewares: [superAdminOnlyMiddleware],
    },
    {
      matcher: "/admin/me/pending-approvals",
      middlewares: [superAdminOnlyMiddleware],
    },
    // WMS tenancy: only the platform administrator sees every Project and
    // gives people their first membership of one.
    {
      matcher: "/admin/tenancy*",
      middlewares: [superAdminOnlyMiddleware],
    },
    // WMS water network: users with no Project membership are refused
    // outright, then Cerbos decides (Project and scope isolation + the
    // permission matrix of their Project role; 404 for unreadable records).
    {
      matcher: "/admin/wms*",
      middlewares: [requireTenantAssigned, wmsAuthorizationMiddleware],
    },
    // Same enforcement for store customers. Medusa authenticates /store with
    // allowUnauthenticated before project middlewares run, so a customer's
    // actor is already on the request; anonymous store traffic passes through.
    {
      matcher: "/store/*",
      middlewares: [banEnforcementMiddleware],
    },
    // ── Auth: Rate limiting + refresh token on login ──
    {
      matcher: "/auth/admin/emailpass",
      method: ["POST"],
      middlewares: [
        rateLimitMiddleware,
        loginMethodGuardMiddleware,
        loginResponseMiddleware,
        // Runs AFTER loginResponseMiddleware so its res.json wrapper is
        // outermost: a 2FA account's token is withheld before the refresh
        // token is ever issued (2FA-ordering fix).
        twoFactorGateMiddleware,
        // Outermost of all: a banned / deleted / revoked principal gets no
        // token (and so no refresh token) in the first place.
        tokenIssueGateMiddleware,
      ],
    },
    // The dashboard signs in as actor type "user" (sdk.auth.login("user", …)),
    // which hits /auth/USER/emailpass — a DIFFERENT route from /auth/admin/…
    // above. The login-method guard (018), the 2FA gate AND the token-issue
    // gate MUST cover this path too, or they are silently bypassed on the
    // real login flow.
    {
      matcher: "/auth/user/emailpass",
      method: ["POST"],
      middlewares: [
        loginMethodGuardMiddleware,
        twoFactorGateMiddleware,
        tokenIssueGateMiddleware,
      ],
    },
    // Store customers sign in on their own actor path; without these gates a
    // 2FA-enrolled or banned customer received a token from the password alone.
    {
      matcher: "/auth/customer/emailpass",
      method: ["POST"],
      middlewares: [twoFactorGateMiddleware, tokenIssueGateMiddleware],
    },
    // The better-auth → Medusa JWT bridge (magic link, social, passkey, 2FA
    // completion) checks only that a session exists; never mint for a
    // blocked principal.
    {
      matcher: "/auth/session/token",
      method: ["GET"],
      middlewares: [tokenIssueGateMiddleware],
    },
    // /auth/* is unauthenticated by default, so logout-all never saw an
    // actor and answered 401 to everyone.
    {
      matcher: "/auth/logout-all",
      method: ["POST"],
      middlewares: [authenticate("user", ["bearer", "session"])],
    },
    // Also handle the callback variant (OAuth-style flows)
    {
      matcher: "/auth/admin/emailpass/callback",
      method: ["POST"],
      middlewares: [loginResponseMiddleware],
    },
    // ── Auth: Revoke tokens on password change ──
    {
      matcher: "/auth/admin/emailpass/update",
      method: ["POST"],
      middlewares: [passwordChangeMiddleware],
    },
    // ── Notifications: per-user scope ──
    // Medusa's GET /admin/notifications returns ALL feed rows without per-
    // user scoping, which would leak other admins' notifications to every
    // signed-in user. notify() writes one row per recipient (`to = userId`),
    // so we inject `to` into filterableFields here so the underlying ORM
    // narrows the result set to the current user. The notification-route
    // validator does not include `to` as an accepted URL param on purpose —
    // injecting it server-side is the right place because it must always
    // come from the auth context, never from the client.
    {
      matcher: "/admin/notifications",
      method: ["GET"],
      middlewares: [
        (
          req: MedusaRequest,
          _res: MedusaResponse,
          next: MedusaNextFunction,
        ) => {
          const userId = (req as unknown as {
            auth_context?: { actor_id?: string }
          }).auth_context?.actor_id
          if (userId) {
            const ff = (req as unknown as {
              filterableFields?: Record<string, unknown>
            }).filterableFields ?? {}
            ;(req as unknown as {
              filterableFields: Record<string, unknown>
            }).filterableFields = { ...ff, to: userId }
          }
          next()
        },
      ],
    },
    // ── Purchase Orders ──
    // ── F4.1 Distribution masters ──────────────────────────────────────────
    {
      matcher: "/admin/locations*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/locations*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("location_profile")],
    },
    {
      matcher: "/admin/locations*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("location_profile")],
    },
    {
      matcher: "/admin/stock-levels*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/user-locations*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/vendor-items*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      // Strips `unit_price` for principals without the financial permission
      // (SC-2) while leaving the mapping itself readable.
      matcher: "/admin/vendor-items*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("vendor_item")],
    },
    {
      matcher: "/admin/vendor-items*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("vendor_item")],
    },
    // ── F4.1 Distribution flow ─────────────────────────────────────────────
    {
      matcher: "/admin/indents*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/indents*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("indent")],
    },
    {
      matcher: "/admin/indents*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("indent")],
    },
    {
      matcher: "/admin/grns*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/grns*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("grn")],
    },
    {
      matcher: "/admin/grns*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("grn")],
    },
    {
      matcher: "/admin/stock-movements*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      // Strips `unit_cost` for principals without the financial permission
      // (SC-2). There is no write matcher because the ledger has no write
      // route — corrections go through /admin/stock-adjustments.
      matcher: "/admin/stock-movements*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("stock_movement")],
    },
    {
      matcher: "/admin/stock-adjustments*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/replenishment-runs*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/demo-data*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/item-profiles*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/item-profiles*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("item_profile")],
    },
    // ── F6.1 Packaging & tier pricing ───────────────────────────────────────
    {
      matcher: "/admin/packaging-units*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/packaging-units*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("packaging_unit")],
    },
    {
      matcher: "/admin/product-packaging*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/product-packaging*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("product_packaging")],
    },
    {
      matcher: "/admin/packaging-prices*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      // The PUT preview is deliberately included: it returns MSP and margin,
      // so it must be filtered on the same terms as the stored rate.
      matcher: "/admin/packaging-prices*",
      method: ["GET", "PUT"],
      middlewares: [cerbosFieldFilterMiddleware("product_packaging_price")],
    },
    {
      matcher: "/admin/packaging-lines*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/packaging-lines*",
      method: ["POST"],
      middlewares: [cerbosFieldFilterMiddleware("product_packaging_price")],
    },
    {
      matcher: "/admin/demand-overrides*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/demand-overrides*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("demand_override")],
    },
    {
      matcher: "/admin/reorder-rules*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/reorder-rules*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("reorder_rule")],
    },
    {
      matcher: "/admin/reorder-rules*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("reorder_rule")],
    },
    {
      // No field filter: a suggestion is a computed row, not a `reorder_rule`
      // record, so the rule's field definitions do not describe it. Its own
      // confidential term — the vendor's unit price — is not returned at all.
      matcher: "/admin/reorder-suggestions*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      // Authorization runs through @cortex/authz (cortexAuthorizationMiddleware,
      // with the path fix). Most admin resources are migrated onto it — only the
      // document-vault routes (documents/upload/folders/document-types) remain on
      // the legacy authorizationMiddleware. See the factory definition above.
      matcher: "/admin/purchase-orders*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/purchase-orders*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("purchase_order")],
    },
    {
      matcher: "/admin/purchase-orders*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("purchase_order")],
    },
    // ── Vendors ──
    {
      matcher: "/admin/vendors*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/vendors*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("vendor")],
    },
    {
      matcher: "/admin/vendors*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("vendor")],
    },
    // ── Contracts ──
    {
      matcher: "/admin/contracts*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/contracts*",
      method: ["GET"],
      middlewares: [cerbosFieldFilterMiddleware("contract")],
    },
    {
      matcher: "/admin/contracts*",
      method: ["PUT", "PATCH"],
      middlewares: [cerbosFieldValidateMiddleware("contract")],
    },
    // ── Roles ──
    {
      matcher: "/admin/roles*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Invitations ──
    {
      matcher: "/admin/invite-roles*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      // B.4 — the canonical invitation surface, gated on the same "role"
      // resource as invite-roles (create/list/get/revoke require role access).
      matcher: "/admin/invitations*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── User Roles ──
    {
      matcher: "/admin/user-roles*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Audit ──
    {
      matcher: "/admin/audit*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Documents ──
    {
      // document is on the @cortex/authz factory (req.originalUrl path fix → the
      // check actually runs). getResourceAttributes("document") feeds the sharing
      // + sensitivity attrs via getDocumentAuthzAttributes, so the F3.2 share
      // rules enforce. Also gates /admin/documents/:id/shares (action "share").
      matcher: "/admin/documents*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/documents",
      method: ["GET"],
      middlewares: [fieldFilterMiddleware("document")],
    },
    {
      matcher: "/admin/documents/:id",
      method: ["GET"],
      middlewares: [fieldFilterMiddleware("document")],
    },
    {
      matcher: "/admin/documents/:id",
      method: ["PUT", "PATCH"],
      middlewares: [fieldValidateMiddleware("document")],
    },
    {
      matcher: "/admin/documents/:id/rename",
      method: ["PUT"],
      middlewares: [fieldValidateMiddleware("document")],
    },
    {
      matcher: "/admin/documents/:id/move",
      method: ["PUT"],
      middlewares: [fieldValidateMiddleware("document")],
    },
    // Entity-attachment listings require read access to the entity they name.
    // Restricted documents the caller is not entitled to never appear in a
    // list (D3) — Cerbos's DENY rule covers single-document access.
    {
      matcher: "/admin/documents",
      method: ["GET"],
      middlewares: [entityAttachmentReadGuard, filterRestrictedDocuments],
    },
    {
      matcher: "/admin/documents/entity",
      method: ["GET"],
      middlewares: [
        entityAttachmentReadGuard,
        scopeEntityDocumentsToOwner,
        filterRestrictedDocuments,
      ],
    },
    // Attach / detach changes who can see a document — see documentAttachGuard.
    {
      matcher: "/admin/documents/entity",
      method: ["POST", "DELETE"],
      middlewares: [documentAttachGuard],
    },
    // Uploading into a folder requires owning it.
    {
      matcher: "/admin/documents/upload",
      method: ["POST"],
      middlewares: [guardUploadFolderOwnership],
    },
    // Private vault: scope the document list to the caller's own documents.
    {
      matcher: "/admin/documents",
      method: ["GET"],
      middlewares: [scopeDocumentsToOwner],
    },
    // ── Upload ──
    {
      // NOTE: this prefix also matches Medusa's stock `/admin/uploads` (product
      // images), which is why it is NOT moved to cortexAuthorizationMiddleware —
      // that would demand `document:create` for every product image upload.
      // Vault uploads are `/admin/documents/upload`, gated above.
      matcher: "/admin/upload*",
      middlewares: [authorizationMiddleware],
    },
    // ── Folders ──
    {
      // Use the SAME authz path as documents (cortexAuthorizationMiddleware,
      // which has the originalUrl path fix) so the `document` policy +
      // `custom_permissions` apply to folders too. The legacy
      // authorizationMiddleware's path handling left folder create/rename/delete
      // unauthorized even when the role was granted document access.
      matcher: "/admin/folders*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // Private vault: scope folder list + tree to the caller's own folders, and
    // block rename/delete of folders they don't own (the folder authz path
    // can't enforce ownership). Tree entry precedes the bare-list entry so the
    // more specific path wins its own scoper.
    {
      matcher: "/admin/folders/tree",
      method: ["GET"],
      middlewares: [scopeFolderTreeToOwner],
    },
    {
      matcher: "/admin/folders",
      method: ["GET"],
      middlewares: [entityAttachmentReadGuard, scopeFoldersToOwner],
    },
    // Owner guard on every single-folder operation. GET is included because the
    // folder authz path carries no owner attr, so Cerbos can't stop a user from
    // reading another user's folder (and its child folders + documents) by id.
    {
      matcher: "/admin/folders/:id",
      method: ["GET", "PATCH", "PUT", "DELETE"],
      middlewares: [guardFolderOwnership],
    },
    // Folder contents list documents too — drop restricted ones the caller is
    // not entitled to (matters once `read_all` lets them open others' folders).
    {
      matcher: "/admin/folders/:id",
      method: ["GET"],
      middlewares: [filterRestrictedDocuments],
    },
    // Sub-actions (e.g. move) live under /:id/* and don't match the entry above,
    // so guard them explicitly — otherwise a user could move a folder they don't
    // own. `guardFolderOwnership` reads the :id param regardless of sub-path.
    {
      matcher: "/admin/folders/:id/move",
      method: ["PUT", "POST"],
      middlewares: [guardFolderOwnership],
    },
    // ── Document Types ──
    {
      // No route serves this today; gate it for real so one added later is not
      // silently open (the legacy authorizationMiddleware never enforced).
      matcher: "/admin/document-types*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Field Definitions ──
    {
      matcher: "/admin/field-definitions*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Field Access Log ──
    {
      matcher: "/admin/field-access-log*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Delegations ──
    {
      matcher: "/admin/delegations*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Saved Views ──
    {
      matcher: "/admin/saved-views*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Notification config (org defaults / locks) ──
    {
      matcher: "/admin/notification-config*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Notification preferences (per-user) ──
    // Authorization runs on every request; row-level ownership is enforced
    // by the Cerbos `notification_preference` policy condition. The route
    // handlers additionally scope queries to the caller's user_id so the
    // API surface itself can never leak across users.
    {
      matcher: "/admin/notification-preferences*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    // ── Mimir ──
    // FRD ingestion accepts base64-encoded PDFs and large pasted documents,
    // which exceed the framework's default 100KB JSON body limit. Raise it for
    // this route only so a big FRD doesn't 413 (PayloadTooLargeError).
    {
      matcher: "/admin/mimir/frd",
      method: ["POST"],
      bodyParser: { sizeLimit: "25mb" },
    },
    {
      matcher: "/admin/mimir*",
      middlewares: [cortexAuthorizationMiddleware],
    },
    {
      matcher: "/admin/mimir*",
      method: ["GET"],
      middlewares: [fieldFilterMiddleware("mimir")],
    },
    {
      matcher: "/admin/mimir*",
      method: ["PUT", "PATCH"],
      middlewares: [fieldValidateMiddleware("mimir")],
    },
  ],
})
