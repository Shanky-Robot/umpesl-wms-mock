/** Reading the acting principal off a request. */

import { MedusaRequest } from "@medusajs/framework/http"

interface AuthContextCarrier {
  auth_context?: { actor_id?: string }
}

/**
 * The id of the user performing the request, or `"system"` when there is none.
 *
 * Every distribution mutation records an actor (SC-6), so this is read once at
 * the top of each handler rather than threaded through call sites.
 */
export function getActorId(req: MedusaRequest): string {
  return (req as unknown as AuthContextCarrier).auth_context?.actor_id ?? "system"
}
