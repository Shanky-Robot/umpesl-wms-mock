/**
 * Read the login-method restriction (018) for an account by email.
 *
 * The policy is stored on `auth_identity.app_metadata.login_policy` at accept.
 * For the email-bearing methods (emailpass, magic-link) the identity is the one
 * whose `provider_identity.entity_id` is the email, so a single join resolves
 * it. Uses a raw PG read (the same approach as the ban-enforcement middleware)
 * to stay cheap and dependency-light in the request path.
 *
 * Returns `undefined` when there is no account or no (valid) policy — i.e. no
 * restriction.
 */

import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { normalizeLoginPolicy, type LoginMethodPolicy } from "./login-methods"

export async function readLoginPolicyForEmail(
  container: MedusaContainer,
  email: string
): Promise<LoginMethodPolicy | undefined> {
  const trimmed = email?.trim()
  if (!trimmed) {
    return undefined
  }

  const pg = container.resolve<{
    raw: (
      sql: string,
      bindings?: unknown[]
    ) => Promise<{ rows?: unknown[] } | unknown[]>
  }>(ContainerRegistrationKeys.PG_CONNECTION)

  // The email-bearing methods store the email as the provider_identity
  // entity_id; read the owning identity's policy blob.
  const result = await pg.raw(
    `select ai.app_metadata->'login_policy' as login_policy
       from auth_identity ai
       join provider_identity pi on pi.auth_identity_id = ai.id
      where lower(pi.entity_id) = lower(?)
        and ai.deleted_at is null
      limit 1`,
    [trimmed]
  )
  const rows = ((result as { rows?: unknown[] })?.rows ?? result) as Array<{
    login_policy?: unknown
  }>
  return normalizeLoginPolicy(rows?.[0]?.login_policy)
}
