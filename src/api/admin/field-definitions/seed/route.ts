import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { UAM_MODULE } from "@cortex/uam"
import { DEFAULT_FIELD_DEFINITIONS } from "@cortex/uam"
import type { UAMService } from "@cortex/uam"

/**
 * POST /admin/field-definitions/seed - Seed default field definitions (idempotent)
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

    // @cortex/uam's own seed list types `mask_config.type` as `string`, while
    // its service expects the `MaskConfig` union — a mismatch inside the
    // package (fixed in the cortex-core `any` pass). The values are valid.
    const results = await uamService.seedFieldDefinitions(
      DEFAULT_FIELD_DEFINITIONS as Parameters<UAMService["seedFieldDefinitions"]>[0],
    )

    res.json({
      message: `Seeded ${results.length} field definitions`,
      count: results.length,
    })
  } catch (error) {
    throw error
  }
}
