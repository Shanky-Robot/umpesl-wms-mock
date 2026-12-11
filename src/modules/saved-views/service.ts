import { MedusaService } from "@medusajs/framework/utils"
import type { InferTypeOf } from "@medusajs/framework/types"
import {
  SavedView,
  SavedViewPermission,
  SavedViewVisibility,
  SavedViewPermissionLevel,
} from "./models"

/** A saved view row, as the generated list/retrieve methods return it. */
type SavedViewRecord = InferTypeOf<typeof SavedView>
/** A saved view's permission row. */
type SavedViewPermissionRecord = InferTypeOf<typeof SavedViewPermission>

export interface SavedViewAccessContext {
  /** Current actor (admin user) ID */
  userId: string
  /** Role IDs the current actor has */
  roleIds: string[]
}

export interface CreateSavedViewInput {
  resource_key: string
  name: string
  owner_id: string
  visibility?: (typeof SavedViewVisibility)[keyof typeof SavedViewVisibility]
  filter_model?: Record<string, unknown>
  sort_model?: unknown[]
  is_pinned?: boolean
  permissions?: SavedViewPermissionInput[]
}

export interface UpdateSavedViewInput {
  name?: string
  visibility?: (typeof SavedViewVisibility)[keyof typeof SavedViewVisibility]
  filter_model?: Record<string, unknown>
  sort_model?: unknown[]
  is_pinned?: boolean
}

export interface SavedViewPermissionInput {
  target_type: "user" | "role"
  target_id: string
  target_name?: string | null
  level?: "view" | "edit"
}

export interface SavedViewWithPermissions {
  id: string
  resource_key: string
  name: string
  owner_id: string
  visibility: string
  filter_model: Record<string, unknown>
  sort_model: unknown[]
  is_pinned: boolean
  created_at: Date
  updated_at: Date
  /** Set when shaped via listVisibleSavedViews — true if current actor can edit */
  can_edit?: boolean
  permissions: Array<{
    id: string
    target_type: string
    target_id: string
    target_name: string | null
    level: string
  }>
}

class SavedViewsService extends MedusaService({
  SavedView,
  SavedViewPermission,
}) {
  // ── List ────────────────────────────────────────────────────────────────

  /**
   * List views visible to the current actor for a given resource_key.
   *
   * A view is visible when:
   *   - owned by the actor, OR
   *   - visibility = "shared" AND a permission row matches (user_id OR role_id)
   */
  async listVisibleSavedViews(
    resourceKey: string,
    ctx: SavedViewAccessContext,
  ): Promise<SavedViewWithPermissions[]> {
    // Fetch all candidate views for this resource key in one shot.
    // A grid typically holds dozens-to-hundreds of saved views, so we filter
    // in-memory rather than push a complex OR query through the ORM.
    const candidates = await this.listSavedViews(
      { resource_key: resourceKey },
      { order: { name: "ASC" }, take: 1000 },
    )

    if (candidates.length === 0) return []

    const viewIds = candidates.map((v) => v.id)
    const allPermissions = await this.listSavedViewPermissions(
      { saved_view_id: viewIds },
      { take: 10000 },
    )

    // Group permissions by view id
    const permsByView = new Map<string, typeof allPermissions>()
    for (const p of allPermissions) {
      const list = permsByView.get(p.saved_view_id) || []
      list.push(p)
      permsByView.set(p.saved_view_id, list)
    }

    const visible: SavedViewWithPermissions[] = []
    for (const v of candidates) {
      const perms = permsByView.get(v.id) || []
      if (this.canView(v, perms, ctx)) {
        const shaped = this.shapeView(v, perms)
        shaped.can_edit = this.canEditInline(v, perms, ctx)
        visible.push(shaped)
      }
    }
    return visible
  }

  private canEditInline(
    view: SavedViewRecord,
    perms: SavedViewPermissionRecord[],
    ctx: SavedViewAccessContext,
  ): boolean {
    if (view.owner_id === ctx.userId) return true
    if (view.visibility !== SavedViewVisibility.SHARED) return false
    return perms.some(
      (p) =>
        p.level === SavedViewPermissionLevel.EDIT &&
        ((p.target_type === "user" && p.target_id === ctx.userId) ||
          (p.target_type === "role" && ctx.roleIds.includes(p.target_id))),
    )
  }

  // ── Single retrieve with permissions ────────────────────────────────────

  async getSavedViewWithPermissions(
    id: string,
  ): Promise<SavedViewWithPermissions> {
    const view = await this.retrieveSavedView(id)
    const perms = await this.listSavedViewPermissions({ saved_view_id: id })
    return this.shapeView(view, perms)
  }

  // ── Create ──────────────────────────────────────────────────────────────

  async createSavedViewWithPermissions(
    input: CreateSavedViewInput,
  ): Promise<SavedViewWithPermissions> {
    const view = await this.createSavedViews({
      resource_key: input.resource_key,
      name: input.name,
      owner_id: input.owner_id,
      visibility: input.visibility ?? SavedViewVisibility.PRIVATE,
      filter_model: input.filter_model ?? {},
      sort_model: (input.sort_model ?? []) as unknown as Record<string, unknown>,
      is_pinned: input.is_pinned ?? false,
    })

    if (input.permissions && input.permissions.length > 0) {
      await this.replacePermissions(view.id, input.permissions)
    }

    return this.getSavedViewWithPermissions(view.id)
  }

  // ── Update ──────────────────────────────────────────────────────────────

  async updateSavedView(
    id: string,
    input: UpdateSavedViewInput,
  ): Promise<SavedViewWithPermissions> {
    const data: Record<string, unknown> = {}
    if (input.name !== undefined) data.name = input.name
    if (input.visibility !== undefined) data.visibility = input.visibility
    if (input.filter_model !== undefined) data.filter_model = input.filter_model
    if (input.sort_model !== undefined) data.sort_model = input.sort_model
    if (input.is_pinned !== undefined) data.is_pinned = input.is_pinned

    if (Object.keys(data).length > 0) {
      await this.updateSavedViews({ selector: { id }, data })
    }
    return this.getSavedViewWithPermissions(id)
  }

  // ── Permissions ─────────────────────────────────────────────────────────

  /**
   * Replace the entire permission set for a view. Used by the share dialog.
   */
  async replacePermissions(
    viewId: string,
    permissions: SavedViewPermissionInput[],
  ): Promise<void> {
    // Wipe and re-create. Permission sets are tiny (<100 entries) so this is
    // simpler than diffing.
    const existing = await this.listSavedViewPermissions({
      saved_view_id: viewId,
    })
    if (existing.length > 0) {
      await this.deleteSavedViewPermissions(existing.map((p) => p.id))
    }
    if (permissions.length === 0) return

    await this.createSavedViewPermissions(
      permissions.map((p) => ({
        saved_view_id: viewId,
        target_type: p.target_type,
        target_id: p.target_id,
        target_name: p.target_name ?? null,
        level: p.level ?? SavedViewPermissionLevel.VIEW,
      })),
    )
  }

  // ── Access checks (used by route handlers) ──────────────────────────────

  /**
   * Check whether the current actor may view this saved view.
   */
  async canViewSavedView(
    id: string,
    ctx: SavedViewAccessContext,
  ): Promise<boolean> {
    const view = await this.retrieveSavedView(id).catch(() => null)
    if (!view) return false
    const perms = await this.listSavedViewPermissions({ saved_view_id: id })
    return this.canView(view, perms, ctx)
  }

  /**
   * Check whether the current actor may edit this saved view.
   * Owner always can edit. Sharees only if granted level=edit.
   */
  async canEditSavedView(
    id: string,
    ctx: SavedViewAccessContext,
  ): Promise<boolean> {
    const view = await this.retrieveSavedView(id).catch(() => null)
    if (!view) return false
    if (view.owner_id === ctx.userId) return true
    if (view.visibility !== SavedViewVisibility.SHARED) return false
    const perms = await this.listSavedViewPermissions({ saved_view_id: id })
    return perms.some(
      (p) =>
        p.level === SavedViewPermissionLevel.EDIT &&
        ((p.target_type === "user" && p.target_id === ctx.userId) ||
          (p.target_type === "role" && ctx.roleIds.includes(p.target_id))),
    )
  }

  // ── Internal helpers ────────────────────────────────────────────────────

  private canView(
    view: SavedViewRecord,
    perms: SavedViewPermissionRecord[],
    ctx: SavedViewAccessContext,
  ): boolean {
    if (view.owner_id === ctx.userId) return true
    if (view.visibility !== SavedViewVisibility.SHARED) return false
    return perms.some(
      (p) =>
        (p.target_type === "user" && p.target_id === ctx.userId) ||
        (p.target_type === "role" && ctx.roleIds.includes(p.target_id)),
    )
  }

  private shapeView(
    view: SavedViewRecord,
    perms: SavedViewPermissionRecord[],
  ): SavedViewWithPermissions {
    return {
      id: view.id,
      resource_key: view.resource_key,
      name: view.name,
      owner_id: view.owner_id,
      visibility: view.visibility,
      filter_model: view.filter_model || {},
      sort_model: Array.isArray(view.sort_model) ? view.sort_model : [],
      is_pinned: !!view.is_pinned,
      created_at: view.created_at,
      updated_at: view.updated_at,
      permissions: perms.map((p) => ({
        id: p.id,
        target_type: p.target_type,
        target_id: p.target_id,
        target_name: p.target_name ?? null,
        level: p.level,
      })),
    }
  }
}

export default SavedViewsService
