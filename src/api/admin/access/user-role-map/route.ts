import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"

interface UserRoleAssignment {
  user_id: string
  role_id: string
}

interface RoleRecord {
  id: string
  name: string
}

interface MedusaUserRecord {
  id: string
  email: string
}

/**
 * GET /admin/access/user-role-map
 *
 * Bulk lookup of UAM role names keyed by user email, so a single call can
 * decorate an entire users list with its application roles instead of firing
 * one `/admin/users/:id/roles` request per row (N+1).
 *
 * The merged Users console keys accounts by email (better-auth users expose the
 * email but not the Medusa `user_id`), so this endpoint resolves the
 * `user_id → email` hop server-side and returns `email → roleNames[]`.
 *
 * Response: `{ map: Record<string, string[]> }` — keys are lowercased emails,
 * values are the user's UAM role names.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const userService = req.scope.resolve(Modules.USER) as unknown as {
    listUsers: (
      filters: Record<string, unknown>,
      config?: Record<string, unknown>
    ) => Promise<MedusaUserRecord[]>
  }

  // 1. All active user→role assignments and the role name lookup, in parallel.
  const [assignments, roles] = (await Promise.all([
    uamService.listUserRoles({}),
    uamService.listRoles({}),
  ])) as [UserRoleAssignment[], RoleRecord[]]

  const roleNameById = new Map<string, string>(
    (roles ?? []).map((r) => [r.id, r.name])
  )

  // 2. Group role names by Medusa user_id.
  const rolesByUserId = new Map<string, Set<string>>()
  for (const a of assignments ?? []) {
    if (!a?.user_id) continue
    const name = roleNameById.get(a.role_id)
    if (!name) continue
    let set = rolesByUserId.get(a.user_id)
    if (!set) {
      set = new Set<string>()
      rolesByUserId.set(a.user_id, set)
    }
    set.add(name)
  }

  // 3. Resolve user_id → email for just the assigned users, then re-key by email.
  const map: Record<string, string[]> = {}
  const userIds = [...rolesByUserId.keys()]
  if (userIds.length > 0) {
    const users = await userService.listUsers(
      { id: userIds },
      { select: ["id", "email"], take: userIds.length }
    )
    for (const u of users ?? []) {
      if (!u?.email) continue
      map[u.email.toLowerCase()] = [...(rolesByUserId.get(u.id) ?? [])]
    }
  }

  res.json({ map })
}
