import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { logger } from "../lib/logger"

/** Minimal Medusa user-module surface this handler uses (typed to avoid `any`). */
interface UserModuleSlice {
  retrieveUser: (id: string) => Promise<{ id: string; email?: string }>
  deleteUsers: (ids: string[]) => Promise<void>
}

/** Minimal UAM surface for revoking the deleted user's pending invitations. */
interface UamSlice {
  getInvitationsByEmail: (
    email: string
  ) => Promise<Array<{ id: string; status: string }>>
  revokeInvitation: (id: string) => Promise<unknown>
  getInviteRoleMappings: (email: string) => Promise<Array<{ id: string }>>
  deleteInviteRoleMappings: (id: string) => Promise<void>
}

/**
 * Complete the user-delete cascade.
 *
 * The better-auth admin DELETE route (`DELETE /admin/auth/users/:id`) removes
 * the auth_identity + provider_identity and revokes sessions, then emits
 * `user.deleted { userId, authIdentityId }`. It does NOT remove the Medusa
 * `user` row the identity was bound to, so that row is left ACTIVE
 * (`deleted_at IS NULL`). The orphan then blocks re-inviting the same email:
 * `createInvitationFlow`'s existing-account check (`listAndCountUsers({ email })`,
 * which excludes soft-deleted users) still finds it and silently routes the
 * re-invite down the "existing user — assign roles directly, no token/email"
 * branch, so no invitation is ever sent ("invalid invitation" / "it doesn't
 * allow that").
 *
 * Here we soft-delete the Medusa user so the delete is complete. The
 * `IDX_user_email_unique` index is partial (`WHERE deleted_at IS NULL`), so a
 * subsequent invite → accept can recreate a fresh user with the same email.
 *
 * We ALSO revoke any pending invitations (and their legacy role mappings) for
 * the deleted email. Otherwise a leftover pending `invitation` row survives the
 * delete: it is invisible in the Users console (its mappings may be gone, so it
 * renders no row) yet still blocks re-inviting with a 409 "already exists" —
 * an invisible-but-blocking orphan. Revoking on delete keeps the two consistent
 * and lets the email be freshly invited again.
 *
 * Loop-safe: `deleteUsers` re-emits Medusa's own `user.deleted { id }` (WITHOUT
 * `authIdentityId`). We act ONLY on the plugin's explicit delete — gated on
 * `authIdentityId` — so the internal re-emit is a no-op and there is no delete
 * loop. Best-effort + idempotent: a failure here must not break the identity
 * delete, and the already-gone guard makes a double-fire harmless.
 */
export default async function cleanupDeletedUserHandler({
  event,
  container,
}: SubscriberArgs<{
  userId?: string
  id?: string
  authIdentityId?: string
}>): Promise<void> {
  // Only the better-auth plugin's explicit delete carries `authIdentityId`;
  // Medusa's internal re-emit from `deleteUsers` below does not. Gating on it
  // both scopes this to real user deletions and breaks the event loop.
  if (!event.data?.authIdentityId) {
    return
  }

  const userId = event.data.userId ?? event.data.id
  if (!userId) {
    logger.warn(`[cleanup-deleted-user] ${event.name} received with no userId`)
    return
  }

  try {
    const userModule = container.resolve(
      Modules.USER
    ) as unknown as UserModuleSlice

    // Already gone (retrieveUser excludes soft-deleted → throws) ⇒ nothing to do.
    let email: string | undefined
    try {
      const user = await userModule.retrieveUser(userId)
      email = user.email
    } catch {
      return
    }

    await userModule.deleteUsers([userId])
    logger.info(
      `[cleanup-deleted-user] soft-deleted Medusa user ${userId} to complete the identity-delete cascade (re-invite now works)`
    )

    // Revoke any pending invitations + legacy mappings for the deleted email so
    // no invisible-but-blocking orphan remains (see header). Best-effort.
    if (email) {
      try {
        const uam = container.resolve(UAM_MODULE) as unknown as UamSlice
        const normalized = email.toLowerCase()
        const pending = (await uam.getInvitationsByEmail(normalized)).filter(
          (inv) => inv.status === "pending"
        )
        for (const inv of pending) {
          await uam.revokeInvitation(inv.id)
        }
        const mappings = await uam.getInviteRoleMappings(normalized)
        for (const mapping of mappings) {
          await uam.deleteInviteRoleMappings(mapping.id)
        }
        if (pending.length || mappings.length) {
          logger.info(
            `[cleanup-deleted-user] revoked ${pending.length} pending invitation(s) + ${mappings.length} mapping(s) for ${normalized}`
          )
        }
      } catch (invError) {
        logger.error(
          `[cleanup-deleted-user] failed to revoke pending invitations for ${email}: ${
            invError instanceof Error ? invError.message : String(invError)
          }`
        )
      }
    }
  } catch (error) {
    logger.error(
      `[cleanup-deleted-user] failed to soft-delete user ${userId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: "user.deleted",
}
