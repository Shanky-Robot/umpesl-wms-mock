/**
 * Host-side handler for the Mimir plugin's `frdDecomposed` workflow hook.
 *
 * Mirrors src/workflows/hooks/mimir-frd-ingested.ts. The plugin's decompose-frd
 * workflow saves the decomposition output then fires `frdDecomposed`; this
 * handler writes the `mimir.frd.decomposed` domain event transactionally, which
 * drives the BullMQ → EventBus → subscriber → notification chain.
 *
 * Auto-loaded by Medusa's WorkflowLoader (scans src/workflows recursively).
 */
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { decomposeFrdWorkflow } from "@cortex/mimir/workflows"
import { MIMIR_EVENTS } from "@cortex/mimir/modules/mimir"
import type {
  FrdDecomposedHookInput,
  FrdDecomposedPayload,
} from "@cortex/mimir/modules/mimir"
import { withDomainTransaction } from "../../lib/with-domain-transaction"
import type { EventMetadata } from "../../modules/event-store/types"

decomposeFrdWorkflow.hooks.frdDecomposed(
  async (input: FrdDecomposedHookInput, { container }) => {
    await withDomainTransaction(
      container,
      input.event_metadata as unknown as EventMetadata,
      async (ctx) => {
        ctx.addEvent({
          aggregateId: input.frd_draft_id,
          aggregateType: "mimir_frd_draft",
          eventType: MIMIR_EVENTS.FRD_DECOMPOSED,
          payload: {
            frd_draft_id: input.frd_draft_id,
            decomposition_output_id: input.decomposition_output_id,
            version: input.version,
          } satisfies FrdDecomposedPayload,
        })
      }
    )

    return new StepResponse(undefined)
  }
)
