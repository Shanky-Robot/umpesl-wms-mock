import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { MIMIR_EVENTS } from "@cortex/mimir/modules/mimir"
import type { FrdIngestedPayload } from "@cortex/mimir/modules/mimir"
import { decomposeFrdWorkflow } from "@cortex/mimir/workflows"
import { logger } from "../lib/logger"

/**
 * Auto-decompose: when an FRD finishes ingestion, kick off the decomposition +
 * assignment workflow to produce version 1. Kept SEPARATE from the notification
 * subscriber so a decomposition failure never blocks ingestion or notifications —
 * the FRD stays at `ready_for_review` and the PM can regenerate via
 * POST /admin/mimir/frd/:id/decompose.
 */
export default async function mimirFrdDecomposeTrigger({
  event,
  container,
}: SubscriberArgs<FrdIngestedPayload>) {
  const { frd_draft_id } = event.data ?? {}
  if (!frd_draft_id) return

  try {
    await decomposeFrdWorkflow(container).run({
      input: {
        frd_draft_id,
        event_metadata: {
          user_id: "system",
          ip: "system",
          user_agent: "mimir-auto-decompose",
          correlation_id: frd_draft_id,
        },
      },
    })
  } catch (error) {
    logger.error(
      `[mimir-frd-decompose-trigger] auto-decomposition failed for FRD ${frd_draft_id}: ${
        (error as Error).message
      }`
    )
  }
}

export const config: SubscriberConfig = {
  event: MIMIR_EVENTS.FRD_INGESTED,
}
