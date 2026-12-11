/**
 * Document Vault — private-vault scoping middlewares.
 *
 * "My Vault" is per-user: a caller sees and manages only the documents and
 * folders they own (`created_by == their user id`). Cerbos grants the baseline
 * `"user"` role create + own-read/update/delete (see
 * `modules/document-vault/policy`); these middlewares enforce the *collection*
 * side, which Cerbos can't (a list/tree check has no per-row owner):
 *
 *   - `scopeDocumentsToOwner`  GET /admin/documents  → force `created_by=<me>`
 *     (the fork handler already supports that filter). Skipped only for an
 *     entity-attachment listing of an authorizable entity, which
 *     `createEntityAttachmentReadGuard` has already checked the caller can read.
 *   - `scopeEntityDocumentsToOwner` GET /admin/documents/entity → the same rule
 *     for the dedicated attachment route (response-filtered).
 *   - `scopeFoldersToOwner`    GET /admin/folders      → filter the response to
 *     the caller's own folders (handler has no `created_by` filter).
 *   - `scopeFolderTreeToOwner` GET /admin/folders/tree → prune the tree to the
 *     caller's own folders.
 *   - `guardFolderOwnership`   PATCH/DELETE /admin/folders/:id → 403 unless the
 *     caller owns the folder (the legacy folder authz path carries no owner
 *     attr, so Cerbos can't enforce it).
 *   - `guardUploadFolderOwnership` POST /admin/documents/upload → 403 when
 *     uploading into a folder the caller doesn't own.
 *   - `createDocumentAttachGuard` POST/DELETE /admin/documents/entity → attach
 *     or detach needs `update` on the document and read on the entity.
 *
 * Document single-row read/update/delete are owner-enforced by Cerbos itself
 * (the authz middleware enriches `R.attr.created_by`).
 */

import {
  type MedusaRequest,
  type MedusaResponse,
  type MedusaNextFunction,
} from "@medusajs/framework/http"
import { DOCUMENT_VAULT_MODULE as DMS_MODULE } from "@cortex/document-vault"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, ApiErrorCode } from "../lib/api-errors"
import { interceptJson } from "../lib/intercept-json"
import {
  RESTRICTED,
  isRestrictedVisibleTo,
} from "../modules/document-vault/restricted-access"
import {
  computeAuthzAttributes,
  type ShareRow,
} from "../modules/document-vault/sharing"
import { authContextOf } from "../lib/request-context"
import type { DocumentVaultModuleService } from "@cortex/document-vault"

/** A folder (or folder-tree node) in a response: an owner plus nested children. */
interface OwnedNode {
  created_by?: string | null
  children?: OwnedNode[] | unknown
  [key: string]: unknown
}

/** The authenticated user's id (Cerbos principal id), or undefined if absent. */
function actorId(req: MedusaRequest): string | undefined {
  return authContextOf(req)?.actor_id as string | undefined
}

/**
 * Business entities whose attachments may be listed beyond the owner, mapped to
 * the Cerbos resource that guards the entity itself. Listing a purchase order's
 * attachments requires being able to read that purchase order.
 *
 * An entity type NOT in this map has no resource to check against, so its
 * attachment listings stay owner-scoped like the personal vault.
 */
const ATTACHABLE_ENTITY_RESOURCES: Record<string, string> = {
  purchase_order: "purchase_order",
  vendor: "vendor",
  contract: "contract",
  indent: "indent",
  grn: "grn",
}

/**
 * Segments under `/admin/documents/` that name a collection route, not a
 * document id (`/admin/documents/entity`, `/admin/documents/upload`). They must
 * not be treated as a document id by the authorization middleware.
 */
const DOCUMENT_COLLECTION_SEGMENTS = new Set(["entity", "upload"])

/** The business entity whose attachments a request reads or writes. */
export interface EntityTarget {
  /** Cerbos resource kind guarding the entity (e.g. `purchase_order`). */
  resource: string
  /** The entity's id. */
  id: string
}

/** True when `segment` is a document collection route rather than an id. */
export function isDocumentCollectionSegment(segment: string): boolean {
  return DOCUMENT_COLLECTION_SEGMENTS.has(segment)
}

/**
 * Action for a document sub-route that the generic method mapping gets wrong,
 * or null to fall back to it.
 *
 * Every `/admin/documents/:id/shares*` call — including GET — is the `share`
 * action. Listing shares returns the public link tokens, so it must not be
 * open to everyone who can merely read the document (a share recipient).
 */
export function documentSubrouteAction(path: string): string | null {
  return /\/admin\/documents\/[^/]+\/shares(?:\/|$)/.test(path) ? "share" : null
}

/**
 * Resolve an entity type + id pair to the entity a request targets. Returns
 * null unless both are single strings and the type is an attachable entity.
 */
export function resolveEntityTarget(
  type: unknown,
  id: unknown,
): EntityTarget | null {
  if (typeof type !== "string" || typeof id !== "string" || !id) {
    return null
  }
  const resource = ATTACHABLE_ENTITY_RESOURCES[type]
  return resource ? { resource, id } : null
}

/** A document's link to a business entity, as the vault stores it. */
export interface DocumentEntityLinkRow {
  entity_type: string
  entity_id: string
}

/**
 * True when the caller can read ANY business record the document is attached
 * to (document-access decision D1: attachments inherit read from their record).
 * Fed to Cerbos as `R.attr.readable_via_entity`; the restricted DENY rule
 * still overrides it.
 *
 * Links to entity types we cannot authorize are ignored. Checks run one at a
 * time and stop at the first readable record — a document is usually attached
 * to one or two.
 */
export async function isReadableViaAttachedEntity(
  links: DocumentEntityLinkRow[],
  canRead: (target: EntityTarget) => Promise<boolean>,
): Promise<boolean> {
  for (const link of links) {
    const target = resolveEntityTarget(link.entity_type, link.entity_id)
    if (target && (await canRead(target))) {
      return true
    }
  }
  return false
}

/** The request path without query string, regardless of how it was mounted. */
function requestPath(req: MedusaRequest): string {
  return (req.originalUrl || req.path || "").split("?")[0]
}

/**
 * The entity whose attachments a GET request lists, or null when it is not an
 * entity-attachment listing (or names an entity we cannot authorize):
 *
 *   - `GET /admin/documents/entity?entity_type=&entity_id=`
 *   - `GET /admin/documents?linked_entity_type=&linked_entity_id=`
 *   - `GET /admin/folders?linked_entity_type=&linked_entity_id=`
 */
export function entityAttachmentListTarget(
  req: MedusaRequest,
): EntityTarget | null {
  const q = req.query as Record<string, unknown>
  if (requestPath(req).endsWith("/documents/entity")) {
    return resolveEntityTarget(q.entity_type, q.entity_id)
  }
  return resolveEntityTarget(q.linked_entity_type, q.linked_entity_id)
}

/** A request handler in Medusa's middleware shape. */
type Middleware = (
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) => unknown

/**
 * Builds a middleware that checks one action on one specific resource via
 * Cerbos — denying with 403 (or 503 when Cerbos is unreachable) exactly like
 * the route authorization middleware. Supplied by `api/middlewares`.
 */
export type ResourceCheck = (
  resource: string,
  action: string,
  resourceId: string,
) => Middleware

/**
 * Listing the documents attached to a business entity requires read access to
 * that entity: a purchase order's attachments are visible to whoever can read
 * the purchase order, and to no one else. Listings that name no authorizable
 * entity pass through and are owner-scoped by the scope middlewares below.
 */
export function createEntityAttachmentReadGuard(
  check: ResourceCheck,
): Middleware {
  return (req, res, next) => {
    const target = entityAttachmentListTarget(req)
    if (!target) {
      return next()
    }
    return check(target.resource, "read", target.id)(req, res, next)
  }
}

/**
 * Attaching a document to an entity, or detaching it, changes who can see the
 * document — attachments are listed to everyone who can read the entity. So it
 * requires `update` on the document itself (owner, edit share, or document
 * manager) and read access to the entity. Without this, any user able to create
 * documents could attach someone else's document to an entity they can see and
 * then read it through the attachment listing.
 */
export function createDocumentAttachGuard(check: ResourceCheck): Middleware {
  return (req, res, next) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    if (typeof body.document_id !== "string" || !body.document_id) {
      // Malformed — the route handler rejects it with a validation error.
      return next()
    }
    const entity = resolveEntityTarget(body.entity_type, body.entity_id)
    const afterDocument: MedusaNextFunction = entity
      ? () => check(entity.resource, "read", entity.id)(req, res, next)
      : next
    return check("document", "update", body.document_id)(
      req,
      res,
      afterDocument,
    )
  }
}

/** The slice of UAM the `read_all` check reads. */
interface ReadAllUam {
  getUserPermissions: (
    userId: string,
  ) => Promise<Record<string, Record<string, boolean>> | null | undefined>
}

/**
 * True when the caller holds `document.read_all` (document-access decision
 * D2): the vault is then not owner-scoped for READS — lists, trees and folder
 * contents show everyone's documents. Restricted documents are still filtered
 * out (`filterRestrictedDocuments`) and denied by Cerbos; writes stay
 * owner-only. A lookup failure counts as "no" — the caller stays scoped.
 */
export async function hasReadAll(req: MedusaRequest): Promise<boolean> {
  const id = actorId(req)
  if (!id) {
    return false
  }
  try {
    const perms = await req.scope
      .resolve<ReadAllUam>(UAM_MODULE)
      .getUserPermissions(id)
    return perms?.document?.read_all === true
  } catch {
    return false
  }
}

/**
 * Force `GET /admin/documents` to the caller's own documents.
 *
 * The exception is an entity-attachment listing for an entity we can authorize
 * (see `entityAttachmentListTarget`): it surfaces every document attached to
 * that entity, and `entityAttachmentReadGuard` (api/middlewares) has already
 * required read access to the entity. Any other `linked_entity_*` query — an
 * unknown entity type, a missing id — is owner-scoped, so the filter can no
 * longer be used to read other users' documents.
 */
export async function scopeDocumentsToOwner(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = actorId(req)
  if (id && !entityAttachmentListTarget(req) && !(await hasReadAll(req))) {
    // Overwrite (not default) so an attacker-supplied `created_by` can't widen
    // the scope to another user's documents.
    ;(req.query as Record<string, unknown>).created_by = id
  }
  next()
}

/** Filter `GET /admin/folders` response down to the caller's own folders. */
export async function scopeFoldersToOwner(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = actorId(req)
  // No actor → let auth reject it. An authorized entity-attachment listing, or
  // a `read_all` holder → not owner-scoped (see scopeDocumentsToOwner).
  if (!id || entityAttachmentListTarget(req) || (await hasReadAll(req))) {
    return next()
  }
  const originalJson = res.json.bind(res)
  interceptJson(res, (body: unknown) => {
    const folders = (body as { folders?: unknown } | null)?.folders
    if (Array.isArray(folders)) {
      return originalJson({
        ...(body as Record<string, unknown>),
        folders: (folders as OwnedNode[]).filter((f) => f?.created_by === id),
      })
    }
    return originalJson(body)
  })
  next()
}

/**
 * Filter `GET /admin/documents/entity` down to the caller's own documents when
 * the listing is not for an entity we can authorize. That route takes no
 * `created_by` filter, so the response is filtered instead.
 */
export function scopeEntityDocumentsToOwner(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = actorId(req)
  if (!id || entityAttachmentListTarget(req)) {
    return next()
  }
  const originalJson = res.json.bind(res)
  res.json = (body: unknown) => {
    const documents = (body as { documents?: unknown } | null)?.documents
    if (Array.isArray(documents)) {
      body = {
        ...(body as Record<string, unknown>),
        documents: documents.filter(
          (d) => (d as { created_by?: unknown } | null)?.created_by === id,
        ),
      }
    }
    return originalJson(body)
  }
  next()
}

/** The slice of UAM the restricted-document list filter reads. */
interface RestrictedFilterUam {
  getUserRoleNames: (userId: string) => Promise<string[]>
  getUserAttributes: (userId: string) => Promise<{ department?: string | null }>
}

/** The slice of the document vault the restricted-document list filter reads. */
interface RestrictedFilterVault {
  listDocumentShares: (filters: {
    document_id: string[]
  }) => Promise<Array<ShareRow & { document_id: string | null }>>
}

/** A document row as list routes return it. */
interface ListedDocument {
  id: string
  created_by?: string | null
  department?: string | null
  sensitivity?: string | null
}

/**
 * Drop restricted documents the caller is not entitled to from a list
 * response (document-access D3). Cerbos guards single-document access with a
 * DENY rule; a list cannot be checked that way, so the same rule
 * (`isRestrictedVisibleTo`) is applied here, to `documents` arrays — top-level
 * or inside `folder` (folder contents).
 *
 * Only restricted rows the caller does not own cost anything: one UAM lookup
 * and one batched share query per response. Fails CLOSED — if the lookup
 * errors, those rows are dropped rather than served.
 */
export function filterRestrictedDocuments(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = actorId(req)
  if (!id) {
    return next()
  }
  const originalJson = res.json.bind(res)
  res.json = ((body: unknown) => {
    const found = findDocumentList(body)
    if (!found) {
      return originalJson(body)
    }
    const candidates = found.rows.filter(
      (d) => d?.sensitivity === RESTRICTED && d.created_by !== id,
    )
    if (candidates.length === 0) {
      return originalJson(body)
    }

    return visibleRestrictedIds(req, id, candidates)
      .catch(() => new Set<string>())
      .then((visible) =>
        originalJson(
          found.replace(
            found.rows.filter(
              (d) =>
                d?.sensitivity !== RESTRICTED ||
                d.created_by === id ||
                visible.has(d.id),
            ),
          ),
        ),
      )
  }) as MedusaResponse["json"]
  next()
}

/**
 * Locate the document rows in a response: a top-level `documents` array
 * (document lists) or `folder.documents` (folder contents). Returns the rows
 * and a function that rebuilds the body with filtered rows, or null.
 */
function findDocumentList(body: unknown): {
  rows: ListedDocument[]
  replace: (rows: ListedDocument[]) => unknown
} | null {
  const top = body as { documents?: unknown; folder?: unknown } | null
  if (Array.isArray(top?.documents)) {
    return {
      rows: top.documents as ListedDocument[],
      replace: (rows) => ({ ...(top as Record<string, unknown>), documents: rows }),
    }
  }
  const folder = top?.folder as { documents?: unknown } | null | undefined
  if (Array.isArray(folder?.documents)) {
    return {
      rows: folder.documents as ListedDocument[],
      replace: (rows) => ({
        ...(top as Record<string, unknown>),
        folder: { ...(folder as Record<string, unknown>), documents: rows },
      }),
    }
  }
  return null
}

/** Ids of the given restricted documents the caller may see. */
async function visibleRestrictedIds(
  req: MedusaRequest,
  userId: string,
  candidates: ListedDocument[],
): Promise<Set<string>> {
  const uam = req.scope.resolve<RestrictedFilterUam>(UAM_MODULE)
  const vault = req.scope.resolve<RestrictedFilterVault>(DMS_MODULE)
  const [roles, attributes, shares] = await Promise.all([
    uam.getUserRoleNames(userId),
    uam.getUserAttributes(userId),
    vault.listDocumentShares({ document_id: candidates.map((d) => d.id) }),
  ])
  const principal = {
    id: userId,
    roles,
    department: attributes?.department ?? null,
  }
  const now = new Date()
  return new Set(
    candidates
      .filter((doc) =>
        isRestrictedVisibleTo(
          computeAuthzAttributes(
            {
              id: doc.id,
              created_by: doc.created_by,
              department: doc.department,
              sensitivity: RESTRICTED,
            },
            shares.filter((s) => s.document_id === doc.id),
            now,
          ),
          principal,
        ),
      )
      .map((doc) => doc.id),
  )
}

/** Prune `GET /admin/folders/tree` to the caller's own folders (recursively). */
export async function scopeFolderTreeToOwner(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const id = actorId(req)
  if (!id || (await hasReadAll(req))) {
    return next()
  }
  // Keep only the caller's own folders, recursing into kept nodes. Fail-safe:
  // an owned subfolder nested under a non-owned ancestor is dropped with that
  // ancestor (hides too much, never leaks). This can't happen in the normal
  // per-user model (you can only create under folders you can see/own); it would
  // require creating under another user's folder id via the raw API — a deeper
  // parent-ownership-on-create guard is a follow-up.
  const prune = (nodes: OwnedNode[]): OwnedNode[] =>
    (nodes || [])
      .filter((n) => n?.created_by === id)
      .map((n) => ({
        ...n,
        children: Array.isArray(n.children) ? prune(n.children) : n.children,
      }))

  const originalJson = res.json.bind(res)
  interceptJson(res, (body: unknown) => {
    const tree = (body as { tree?: unknown } | null)?.tree
    if (Array.isArray(tree)) {
      return originalJson({
        ...(body as Record<string, unknown>),
        tree: prune(tree as OwnedNode[]),
      })
    }
    return originalJson(body)
  })
  next()
}

/**
 * Block any single-folder operation (GET / rename / move / delete) on a folder
 * the caller doesn't own. The folder authz path doesn't enrich owner attributes,
 * so Cerbos can't enforce this — we load the folder and compare `created_by`.
 * Reads `req.params.id`, so it works regardless of the sub-path (e.g. /move).
 *
 * Fails CLOSED: if the ownership lookup errors we deny rather than let the
 * request reach a handler that can't enforce ownership. A genuinely missing
 * folder (empty result) falls through so the handler returns its normal 404.
 */
export async function guardFolderOwnership(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  return requireFolderOwner(req, res, next, req.params.id)
}

/**
 * Block `POST /admin/documents/upload` into a folder the caller doesn't own.
 * The upload handler only checks that `folder_id` exists, so without this a
 * user could drop files into (and so reveal them to) another user's folder.
 * Uploads without a `folder_id` go to the vault root and pass through.
 */
export async function guardUploadFolderOwnership(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const folderId = (req.body as { folder_id?: unknown } | undefined)?.folder_id
  return requireFolderOwner(
    req,
    res,
    next,
    typeof folderId === "string" ? folderId : undefined,
  )
}

/** Shared ownership check behind the folder guards. */
async function requireFolderOwner(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
  folderId: string | undefined,
) {
  const id = actorId(req)
  if (!id || !folderId) {
    return next()
  }
  // A `read_all` holder may OPEN anyone's folder; rename/move/delete stay
  // owner-only.
  if (req.method === "GET" && (await hasReadAll(req))) {
    return next()
  }
  let folder: { created_by?: string } | undefined
  try {
    const service = req.scope.resolve<DocumentVaultModuleService>(DMS_MODULE)
    ;[folder] = await service.listFolders({ id: folderId })
  } catch {
    return sendError(
      res,
      ApiErrorCode.SERVICE_UNAVAILABLE,
      "Unable to verify folder ownership.",
      503,
    )
  }
  // Unknown folder → let the handler 404. Otherwise require ownership.
  if (folder && folder.created_by !== id) {
    return sendError(
      res,
      ApiErrorCode.FORBIDDEN,
      "You can only access folders you own.",
      403,
    )
  }
  next()
}
