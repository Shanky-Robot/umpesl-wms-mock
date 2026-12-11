/**
 * Typed access to the request fields Medusa attaches after authentication.
 *
 * Route handlers and middlewares are often typed as plain `MedusaRequest`
 * (which has no `auth_context`), and used to reach the auth context through
 * `(req as any).auth_context`. These helpers give the same access with real
 * types: `AuthContext` from `@medusajs/framework/http`.
 *
 * In handlers that only ever run authenticated (all `/admin/*` routes), prefer
 * typing the parameter as `AuthenticatedMedusaRequest` and reading
 * `req.auth_context` directly.
 */

import type {
  AuthContext,
  AuthenticatedMedusaRequest,
  MedusaRequest,
} from "@medusajs/framework/http"

/** A request that may or may not have been authenticated. */
type MaybeAuthenticatedRequest = MedusaRequest & Partial<Pick<AuthenticatedMedusaRequest, "auth_context">>

/** The request's auth context, or undefined when it is not authenticated. */
export function authContextOf(req: MedusaRequest): AuthContext | undefined {
  return (req as MaybeAuthenticatedRequest).auth_context
}

/** The authenticated actor's id (the Medusa user id for admins), if any. */
export function actorIdOf(req: MedusaRequest): string | undefined {
  return authContextOf(req)?.actor_id
}
