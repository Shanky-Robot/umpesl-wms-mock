/**
 * Host-side handler for the Mimir plugin's `frdIngested` workflow hook.
 *
 * The plugin (@cortex/mimir) deliberately does NOT own domain-event emission
 * — that is cortex-base infrastructure (event store + outbox + BullMQ). After
 * the plugin's ingest workflow saves the FRD draft, it fires the `frdIngested`
 * hook; this handler writes the `mimir.frd.ingested` event transactionally,
 * which drives the existing BullMQ → EventBus → `mimir-frd-ingested`
 * subscriber → Novu notification chain (unchanged).
 *
 * This file is auto-loaded by Medusa's WorkflowLoader (it scans src/workflows
 * recursively). Importing the plugin workflow registers it; calling
 * `.hooks.frdIngested(...)` attaches this handler.
 */
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { ingestFrdWorkflow } from "@cortex/mimir/workflows"
import type { FrdIngestedHookInput } from "@cortex/mimir/workflows"
import { MIMIR_EVENTS } from "@cortex/mimir/modules/mimir"
import type { FrdIngestedPayload } from "@cortex/mimir/modules/mimir"
import { withDomainTransaction } from "../../lib/with-domain-transaction"
import type { EventMetadata } from "../../modules/event-store/types"

ingestFrdWorkflow.hooks.frdIngested(
  async (input: FrdIngestedHookInput, { container }) => {
    await withDomainTransaction(
      container,
      input.event_metadata as unknown as EventMetadata,
      async (ctx) => {
        ctx.addEvent({
          aggregateId:   input.frd_draft_id,
          aggregateType: "mimir_frd_draft",
          eventType:     MIMIR_EVENTS.FRD_INGESTED,
          payload: {
            frd_draft_id:    input.frd_draft_id,
            nerve_file_id:   input.nerve_file_id,
            source_type:     input.source_type,
            pm_developer_id: input.pm_developer_id,
            title:           input.title,
          } satisfies FrdIngestedPayload,
        })
      },
    )

    return new StepResponse(undefined)
  },
)
