/**
 * Feature Flags Initializer Widget
 *
 * Zero-render widget that exists only to trigger the side-effect import of
 * ../feature-flags. The Medusa admin bundler processes widget files early
 * in the build, which gives us a place to call setFeatureFlags() before
 * any @medusajs/ui component renders.
 *
 * Without this widget, the fork's enhanced Table / DataTable.Toolbar /
 * DataTable.Pagination behave like stock Medusa — column alignment and
 * filter UX revert to plain HTML.
 *
 * Delete this file (and ../feature-flags.ts) to revert to stock UI
 * rendering with zero other code changes.
 */

import { defineWidgetConfig } from "@medusajs/admin-sdk"

// Side-effect import — invokes setFeatureFlags() on module load
import "../feature-flags"

const FeatureFlagsInitWidget = () => null

export const config = defineWidgetConfig({
  // Loads on the login page so flags are set before anyone sees a real screen
  zone: "login.before",
})

export default FeatureFlagsInitWidget
