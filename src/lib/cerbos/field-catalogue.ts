import type { FieldDefinition } from "@cortex/authz"

import { MODULE_POLICIES } from "./policy-registry"

/**
 * The field catalogue: every module policy's field definitions, as UAM
 * `field_definition` rows (names, sensitivity, category, editable, mask
 * config). Cerbos field policies decide visibility; this catalogue is what
 * they decide ABOUT — the field-auth service reads it from the app database.
 * Shared by `seed-cerbos-policies` and the integration-test fixtures (whose
 * throwaway database starts empty).
 */

/** UAM surface used to write the catalogue. */
export interface FieldCatalogueWriter {
  seedFieldDefinitions: (rows: ReturnType<typeof toUamSeedRows>) => Promise<unknown>
}

/**
 * Write the field catalogue for every registered module policy.
 *
 * @returns The number of field definitions written.
 */
export async function seedFieldCatalogue(uam: FieldCatalogueWriter): Promise<number> {
  let written = 0
  for (const { policy, fieldDefModule } of MODULE_POLICIES) {
    if (policy.fieldDefinitions.length === 0) continue
    const rows = toUamSeedRows(policy.fieldDefinitions, fieldDefModule ?? policy.resourceKind)
    await uam.seedFieldDefinitions(rows)
    written += rows.length
  }
  return written
}

/**
 * Convert IModulePolicy FieldDefinition[] to the row shape expected by
 * UAMService.seedFieldDefinitions().
 *
 * Key transformations:
 *   - camelCase fieldName/displayName → snake_case field_name/display_name
 *   - maskConfig.showLast → mask_config.show_last
 *   - editable stored inside mask_config JSON (no dedicated DB column)
 *   - default_permission derived from editable flag
 */
export function toUamSeedRows(
  fieldDefs: FieldDefinition[],
  module: string,
): Array<{
  module: string
  field_name: string
  display_name: string
  field_type: string
  sensitivity: string
  category?: string
  default_permission: string
  mask_config: Record<string, unknown> | null
  sort_order: number
}> {
  return fieldDefs.map((fd, index) => {
    const maskConfig: Record<string, unknown> = {
      type: fd.maskConfig?.type ?? "full",
      editable: fd.editable,
    }
    if (fd.maskConfig?.showLast !== undefined) {
      maskConfig.show_last = fd.maskConfig.showLast
    }

    return {
      module,
      field_name: fd.fieldName,
      display_name: fd.displayName,
      field_type: "string",
      sensitivity: fd.sensitivity,
      category: fd.category ?? undefined,
      // Use edit as default_permission for editable fields, view otherwise
      default_permission: fd.editable ? "edit" : "view",
      mask_config: maskConfig,
      sort_order: index,
    }
  })
}
