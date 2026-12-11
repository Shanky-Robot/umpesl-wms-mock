import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"
import type { IUserModuleService } from "@medusajs/framework/types"

import {
  applyInviteTenancy,
  latestInviteTenancy,
} from "../lib/invitations/invite-tenancy"

/**
 * Listens for user.created events and auto-assigns pre-configured roles
 * from invite-role mappings.
 */
export default async function userCreatedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const userId = data.id

  try {
    // Get the user's email from the user module
    const userService = container.resolve<IUserModuleService>("user")
    const user = await userService.retrieveUser(userId)

    if (!user?.email) {
      return
    }

    // WMS: give the invitee the Project role and scope the inviter chose
    // (stored on the invitation). Before the role step, so it is applied
    // even when no role mapping is left to consume.
    const invited = await latestInviteTenancy(container, user.email)
    if (invited) {
      const outcome = await applyInviteTenancy(
        container,
        userId,
        invited.tenancy,
        invited.invitedBy
      )
      console.info(`[tenancy] Invite ${outcome} Project membership for new user ${user.email}`)
    }

    // Check for invite-role mappings
    const uamService = container.resolve<UAMService>(UAM_MODULE)
    const mappings = await uamService.getInviteRoleMappings(user.email)

    if (mappings.length === 0) {
      return
    }

    // Sole writer for invite role application (B.6): the atomic accept flow
    // deliberately does NOT assign roles itself — this subscriber is the single
    // place roles are applied from `user.created`, so there is no double-apply
    // race (`processInviteAcceptance` does not dedupe).
    const result = await uamService.processInviteAcceptance(
      user.email,
      userId,
    )

    console.info(
      `[UAM] Auto-assigned ${result.assigned} role(s) to new user ${user.email}`,
    )

    // Mirror the applied UAM roles onto the better-auth `role` column (C.3).
    // `processInviteAcceptance` writes the user_role rows but does NOT emit the
    // event the sync-role-to-better-auth subscriber listens for (unlike the UI
    // role-assign path), so without this the invited user's better-auth role
    // stays "user" and the admin shows no roles. Emit it here to trigger the
    // mirror.
    if (result.assigned > 0) {
      const eventBus = container.resolve(Modules.EVENT_BUS) as {
        emit: (event: {
          name: string
          data: Record<string, unknown>
        }) => Promise<void>
      }
      await eventBus.emit({ name: "user.role_updated", data: { userId } })
    }
  } catch (error) {
    console.error(
      `[UAM] Failed to process invite role assignment for user ${userId}:`,
      error,
    )
  }
}

export const config: SubscriberConfig = {
  event: "user.created",
}
