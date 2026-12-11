/**
 * Mimir Module Links
 *
 * Defines the link between a MimirDeveloper and the core Medusa User entity.
 * This lets you Query Graph across both modules:
 *
 * ```typescript
 * const { data } = await query.graph({
 *   entity: "mimir_developer",
 *   fields: ["*", "user.*"],
 * })
 * ```
 *
 * The link is 1:1 — one developer profile per Medusa user.
 * Registration in medusa-config.ts is required (see links[] array).
 */

import { defineLink } from "@medusajs/framework/utils"
import UserModule from "@medusajs/user"
import MimirModule from "@cortex/mimir/modules/mimir"

export const mimirDeveloperUserLink = defineLink(
  MimirModule.linkable.mimirDeveloper,
  UserModule.linkable.user,
)

export default {
  mimirDeveloperUserLink,
}
