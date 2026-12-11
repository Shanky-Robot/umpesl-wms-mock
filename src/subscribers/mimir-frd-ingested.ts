import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { MIMIR_MODULE, MIMIR_EVENTS } from "@cortex/mimir/modules/mimir"
import type { FrdIngestedPayload } from "@cortex/mimir/modules/mimir"
// Epic E retired `lib/novu`, `lib/notification-helpers` and
// `lib/notification-permission-map` from this app — the notify pipeline, the
// admin-recipient helper and the event→permission registry now live in the
// @medusajs/notifications plugin, which re-exports all three unchanged. This
// subscriber arrived from develop still importing the old paths; repointed
// during the merge.
import {
  getAllAdminUserIds,
  getEventPermissionEntry,
  notify,
} from "@cortex/notifications"

import { logger } from "../lib/logger"
import { ensureRegistered } from "../lib/notifications-registration"
import type { IUserModuleService } from "@medusajs/framework/types"

const EVENT = MIMIR_EVENTS.FRD_INGESTED

const SOURCE_LABELS: Record<string, string> = {
  google_doc:  "Google Doc",
  confluence:  "Confluence",
  clickup_doc: "ClickUp Doc",
  pdf:         "PDF",
  paste:       "Paste",
}

/**
 * mimir.frd.ingested → notify all admins that a new FRD has been ingested
 * and is ready for AI decomposition review.
 *
 * The PM who submitted the ingestion is identified via their mimir_developer
 * record (resolved by pm_developer_id). Their Medusa user_id is looked up by
 * email so they can be excluded from the recipient list (actors don't receive
 * their own action notifications).
 */
export default async function mimirFrdIngested({
  event,
  container,
}: SubscriberArgs<FrdIngestedPayload>) {
  // Medusa never runs project-level loaders, so registration happens here.
  await ensureRegistered(container)

  const entry = getEventPermissionEntry(EVENT)
  if (entry?.source !== "event-bus") return

  const { frd_draft_id, source_type, pm_developer_id, title } = event.data ?? {}
  if (!frd_draft_id) return

  try {
    // ── Resolve PM developer info ─────────────────────────────────────────────
    // @cortex/mimir ships no service types; this is the one method used here.
    const mimirService = container.resolve<{
      retrieveMimirDeveloper: (
        id: string,
      ) => Promise<{ email?: string | null; full_name?: string | null }>
    }>(MIMIR_MODULE)
    // Resolve the submitting PM's developer record (for the actor label + the
    // email→user lookup below). Non-fatal — fall back to a generic label.
    const developer = await mimirService
      .retrieveMimirDeveloper(pm_developer_id)
      .catch(() => null)

    const developerEmail: string | null = developer?.email ?? null
    const developerName: string = developer?.full_name ?? "A PM"

    // Map developer email → Medusa user id for actor exclusion
    let actorUserId: string | null = null
    if (developerEmail) {
      try {
        const userService = container.resolve<IUserModuleService>("user")
        const users: Array<{ id: string; email: string }> = await userService.listUsers(
          { email: developerEmail },
          { take: 1, select: ["id", "email"] }
        )
        actorUserId = users[0]?.id ?? null
      } catch {
        // Non-fatal — actor exclusion is best-effort
      }
    }

    // ── Broadcast to all admins ───────────────────────────────────────────────
    const adminIds = await getAllAdminUserIds(container)
    const sourceLabel = SOURCE_LABELS[source_type] ?? source_type
    const frdTitle = title || "Untitled FRD"

    await notify({
      event: EVENT,
      payload: {
        frdDraftId:  frd_draft_id,
        sourceType:  source_type,
        sourceLabel,
        title:       frdTitle,
        deepLink:    `/mimir/frd/${frd_draft_id}`,
        title_text:  `${developerName} ingested FRD: ${frdTitle}`,
        description: `Source: ${sourceLabel} · Ready for AI decomposition`,
        actor: developer
          ? {
              name:     developerName,
              initials: developerName.split(/\s+/).slice(0, 2).map((p: string) => p[0]?.toUpperCase() ?? "").join("") || "?",
            }
          : undefined,
      },
      candidates: {
        userIds:     adminIds,
        actorUserId: actorUserId ?? undefined,
        entityId:    frd_draft_id,
      },
      container,
    })
  } catch (error) {
    logger.error(
      `[mimir-frd-ingested] notification failed for FRD ${frd_draft_id}: ${(error as Error).message}`
    )
  }
}

export const config: SubscriberConfig = {
  event: MIMIR_EVENTS.FRD_INGESTED,
}
