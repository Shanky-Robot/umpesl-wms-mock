import type { MedusaRequest } from "@medusajs/framework/http"
import { applyScopeFilter, resolveListScope, type ListScope } from "@cortex/authz"
import { UAM_MODULE } from "@cortex/uam"

import { LOCATION_DIMENSION } from "../../../modules/pom/policy/access"

/**
 * Location scoping for distribution LIST endpoints (F4.1 SC-1) — the Medusa
 * adapter over `@cortex/authz`'s list scoping.
 *
 * A list request names no record, so Cerbos only decides whether the caller
 * may reach the collection (the `<resource>_scoped_list` rule), not which rows
 * they may see. Deciding rows one by one after fetching a page breaks
 * pagination, so the scope is applied to the QUERY, mirroring the policy that
 * `accessRules()` compiles from `modules/pom/policy/access.ts`:
 *   - `super_admin`, `<resource>.read_all` ("View All Locations"), or
 *     `read` + `manage_all` ("Act at All Locations") → no restriction;
 *   - otherwise only rows touching one of the caller's assigned locations.
 *
 * Fails closed: with no authorization context, or no assigned locations, the
 * filter matches nothing.
 */

/** Authorization context `@cortex/authz` attaches to every request it guards. */
interface CortexAuthContext {
  userId: string
  userRoles?: string[]
  /** `scopes` is `RoleProvider.getUserScopes()`, merged in by the middleware. */
  userAttributes?: { scopes?: Record<string, unknown> }
}

/** Who the caller may see: unrestricted, or the location ids they are assigned. */
export type LocationScope = ListScope

/** UAM surface used here: the flattened `{ resource: { action: true } }` matrix. */
type UamPermissions = {
  getUserPermissions: (
    userId: string
  ) => Promise<Record<string, Record<string, boolean>> | undefined>
}

/**
 * Resolve the caller's location scope for `resource` (e.g. `"indent"`).
 *
 * @param req - A request already passed through the Cortex authorization
 *              middleware (it supplies `authContext`).
 * @param resource - Cerbos resource kind whose bypass permissions lift the
 *                   restriction.
 */
export async function resolveLocationScope(
  req: MedusaRequest,
  resource: string
): Promise<LocationScope> {
  const auth = (req as unknown as { authContext?: CortexAuthContext })
    .authContext
  if (!auth?.userId) {
    return { unrestricted: false, ids: [] }
  }
  // Short-circuit before the UAM round trip.
  if (auth.userRoles?.includes("super_admin")) {
    return { unrestricted: true }
  }

  // `authContext` carries roles and attributes but not the permission matrix,
  // so read the bypass permissions from UAM directly.
  const uam = req.scope.resolve<UamPermissions>(UAM_MODULE)
  const permissions = (await uam.getUserPermissions(auth.userId)) ?? {}

  return resolveListScope({
    resource,
    dimension: LOCATION_DIMENSION,
    roles: auth.userRoles,
    scopes: auth.userAttributes?.scopes,
    permissions,
  })
}

/**
 * Narrow a list query's `filters` to the scope: a row is visible when ANY of
 * `locationFields` holds one of the caller's locations (an indent is seen by
 * both its store and its warehouse). Caller-supplied filters still apply on
 * top, so they can only narrow further, never widen.
 */
export const applyLocationScope = applyScopeFilter
