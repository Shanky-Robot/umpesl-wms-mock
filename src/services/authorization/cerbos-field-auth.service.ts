/**
 * cerbos-field-auth.service.ts — consumer wiring shim.
 *
 * The field-level authorization engine now ships from `@cortex/authz`
 * (CerbosFieldAuthService). This file wires the app-specific dependencies into
 * it — the Redis cache adapter, the static field-definition fallback, and the
 * env-derived Cerbos endpoint / cache TTL — and re-exports the singleton plus
 * the public types under the original path, so every importer
 * (middlewares, subscribers, scripts, loader) keeps working unchanged.
 */

import {
  CerbosFieldAuthService,
  type FieldDefinitionProvider as CoreFieldDefinitionProvider,
  type FieldDefinition as CoreFieldDefinition,
} from "@cortex/authz"
import { redisService } from "../cache/redis.service"
import { getModuleFields, FieldDefinition } from "../../config/field-definitions"

// Re-export the public value/types so existing importers resolve them from the
// same path as before.
export type {
  FieldPermission,
  FieldPermissionResult,
  FilteredData,
} from "@cortex/authz"

/**
 * App-facing provider contract, expressed in terms of the app's local
 * FieldDefinition (src/config/field-definitions). Structurally identical to the
 * core provider — the only nominal difference is `category` (string here vs the
 * core FieldCategory union), which is why the wiring below casts at the seam.
 */
export interface FieldDefinitionProvider {
  getModuleFields(module: string): Promise<FieldDefinition[]>
  getFieldDefinition(
    module: string,
    fieldName: string,
  ): Promise<FieldDefinition | undefined>
}

// Cache TTL in seconds (default: 60s — kept short so permission changes
// propagate quickly). Parse with an explicit radix and fall back to the
// default on invalid input (e.g. FIELD_PERM_CACHE_TTL=abc → NaN) so a typo
// can't push a NaN TTL into the authz cache.
const DEFAULT_CACHE_TTL = 60
const parsedCacheTtl = parseInt(process.env.FIELD_PERM_CACHE_TTL ?? "", 10)
const CACHE_TTL =
  Number.isFinite(parsedCacheTtl) && parsedCacheTtl >= 0
    ? parsedCacheTtl
    : DEFAULT_CACHE_TTL

export const cerbosFieldAuthService = new CerbosFieldAuthService({
  cerbosEndpoint: process.env.CERBOS_ENDPOINT || "http://localhost:3592",
  // redisService implements the FieldPermissionCache surface.
  cache: redisService,
  // The deprecated static config is the fallback until the UAM provider is
  // wired by the loader. App FieldDefinition ⊆ core FieldDefinition at runtime.
  staticFieldProvider: getModuleFields as unknown as (
    module: string,
  ) => CoreFieldDefinition[],
  cacheTtlSeconds: CACHE_TTL,
})

/**
 * Set the runtime field definition provider.
 * Called once by the Medusa loader (src/loaders/cerbos-field-provider.ts)
 * so the service reads live definitions from the UAM DB.
 */
export function setFieldDefinitionProvider(
  provider: FieldDefinitionProvider,
): void {
  cerbosFieldAuthService.setFieldDefinitionProvider(
    provider as unknown as CoreFieldDefinitionProvider,
  )
}

export { CerbosFieldAuthService }
export default CerbosFieldAuthService
