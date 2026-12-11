/**
 * UAM-backed field catalogue for Cerbos field-level authorization.
 *
 * `CerbosFieldAuthService` learns WHICH fields a module has — and each field's
 * sensitivity, category and editability — from a FieldDefinitionProvider.
 * Without one it falls back to the static `src/config/field-definitions.ts`,
 * which only knows purchase_order, vendor, document and user: every other
 * module (vendor_item, indent, grn, stock_movement, …) then has an empty
 * catalogue and NO field is hidden.
 *
 * The catalogue rows live in UAM's `field_definition` table, written by
 * `pnpm cerbos:seed` (and `seedFields` in integration tests).
 *
 * Wiring happens lazily from the field middlewares via
 * `ensureUamFieldDefinitionProvider`, because Medusa v2 does not execute
 * `src/loaders/*` — the startup loader that was meant to do this never ran.
 */

import type { MaskType } from "@cortex/authz"
import { UAM_MODULE } from "@cortex/uam"

import type { FieldDefinition } from "../../config/field-definitions"
import {
  setFieldDefinitionProvider,
  type FieldDefinitionProvider,
} from "./cerbos-field-auth.service"

/** A UAM `field_definition` row, as returned by `getFieldDefinitions`. */
export interface FieldDefinitionRow {
  field_name: string
  display_name: string
  category?: string | null
  sensitivity?: string | null
  mask_config?: {
    type?: string
    show_last?: number
    editable?: boolean
  } | null
}

/** The slice of the UAM service the provider reads. */
export interface UamFieldCatalogueSource {
  getFieldDefinitions: (module: string) => Promise<FieldDefinitionRow[]>
}

/** Anything that can resolve the UAM service (a Medusa container or scope). */
interface ServiceResolver {
  resolve: <T>(key: string) => T
}

/**
 * Convert a UAM row to the FieldDefinition shape CerbosFieldAuthService uses.
 * `editable` lives in `mask_config.editable` (there is no dedicated column).
 */
export function rowToFieldDefinition(row: FieldDefinitionRow): FieldDefinition {
  const mc = row.mask_config ?? undefined
  return {
    fieldName: row.field_name,
    displayName: row.display_name,
    category: row.category ?? "basic_info",
    sensitivity: (row.sensitivity ?? "internal") as FieldDefinition["sensitivity"],
    editable: mc?.editable === true,
    maskConfig: mc?.type
      ? { type: mc.type as MaskType, showLast: mc.show_last }
      : undefined,
  }
}

/** Build a provider that reads the field catalogue from UAM. */
export function createUamFieldDefinitionProvider(
  uam: UamFieldCatalogueSource,
): FieldDefinitionProvider {
  return {
    async getModuleFields(module) {
      const rows = await uam.getFieldDefinitions(module)
      return rows.map(rowToFieldDefinition)
    },
    async getFieldDefinition(module, fieldName) {
      // UAM caches by module, so a bulk load then find is cheap.
      const rows = await uam.getFieldDefinitions(module)
      const row = rows.find((r) => r.field_name === fieldName)
      return row ? rowToFieldDefinition(row) : undefined
    },
  }
}

let wired = false

/**
 * Register the UAM provider on first use. Idempotent; throws if UAM cannot be
 * resolved so the calling middleware fails closed instead of filtering against
 * the incomplete static catalogue.
 */
export function ensureUamFieldDefinitionProvider(scope: ServiceResolver): void {
  if (wired) {
    return
  }
  const uam = scope.resolve<UamFieldCatalogueSource>(UAM_MODULE)
  setFieldDefinitionProvider(createUamFieldDefinitionProvider(uam))
  wired = true
}

/** Test hook: forget the wiring so the next call registers again. */
export function resetUamFieldDefinitionProviderForTests(): void {
  wired = false
}
