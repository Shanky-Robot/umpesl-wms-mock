/**
 * Users Console Provider Initializer
 *
 * Zero-render widget whose only job is to trigger the side-effect import of
 * ../users-console-provider-init, which publishes cortex-base as the host
 * provider for the better-auth plugin's Users console. The Medusa admin
 * bundler imports widget files eagerly, so the provider is registered on
 * `window` before the Users page (or anything else) renders.
 *
 * Delete this file (and ../users-console-provider-init.tsx) to revert the
 * console to pure better-auth behaviour with zero other changes.
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"

// Side-effect import — registers window.__CORTEX_USERS_CONSOLE_PROVIDER__.
import "../users-console-provider-init"

const UsersConsoleInitWidget = () => null

export const config = defineWidgetConfig({
  // Loads on the login page so the provider is set before any real screen.
  zone: "login.before",
})

export default UsersConsoleInitWidget
