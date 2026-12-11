/**
 * Host-side handler for the Mimir plugin's `frdCommitted` workflow hook.
 *
 * Mirrors the ingested/decomposed hook handlers. After the plugin's commit-frd
 * workflow pushes the task tree to ClickUp, it fires `frdCommitted`; this
 * handler writes the `mimir.frd.committed` domain event transactionally.
 *
 * Auto-loaded by Medusa's WorkflowLoader (scans src/workflows recursively).
 */
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { commitFrdWorkflow } from "@cortex/mimir/workflows"
import { MIMIR_EVENTS } from "@cortex/mimir/modules/mimir"
import type {
  FrdCommittedHookInput,
  FrdCommittedPayload,
} from "@cortex/mimir/modules/mimir"
import { withDomainTransaction } from "../../lib/with-domain-transaction"
import type { EventMetadata } from "../../modules/event-store/types"

commitFrdWorkflow.hooks.frdCommitted(
  async (input: FrdCommittedHookInput, { container }) => {
    await withDomainTransaction(
      container,
      input.event_metadata as unknown as EventMetadata,
      async (ctx) => {
        ctx.addEvent({
          aggregateId: input.frd_draft_id,
          aggregateType: "mimir_frd_draft",
          eventType: MIMIR_EVENTS.FRD_COMMITTED,
          payload: {
            frd_draft_id: input.frd_draft_id,
            committed_at: input.committed_at,
            clickup_task_ids: input.clickup_task_ids,
          } satisfies FrdCommittedPayload,
        })
      }
    )

    return new StepResponse(undefined)
  }
)
