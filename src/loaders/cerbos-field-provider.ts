/**
 * Cerbos Field Definition Provider — startup loader.
 *
 * ⚠️ Medusa v2 does NOT execute `src/loaders/*`, so this never runs at server
 * startup. The provider is wired lazily by the field middlewares instead (see
 * `ensureUamFieldDefinitionProvider`). Kept as an explicit entry point for
 * scripts that build a container and want the UAM catalogue wired up front.
 */

import type { MedusaContainer } from "@medusajs/framework/types"

import { ensureUamFieldDefinitionProvider } from "../services/authorization/uam-field-definition-provider"

export default async function cerbosFieldProviderLoader(
  container: MedusaContainer,
): Promise<void> {
  try {
    ensureUamFieldDefinitionProvider(container)
    console.log("[CerbosFieldProvider] UAM field definition provider registered.")
  } catch {
    console.warn(
      "[CerbosFieldProvider] UAM service not registered — " +
        "field permissions will fall back to static config.",
    )
  }
}
