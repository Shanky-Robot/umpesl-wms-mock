/**
 * Sidebar Configuration Initializer Widget
 *
 * This widget serves as an early entry point to load the sidebar configuration
 * before the main dashboard app renders. The Medusa admin bundler processes
 * widget files early in the build process, making this the ideal place to
 * initialize sidebar configuration.
 *
 * The actual configuration logic is in ../sidebar-config.ts which sets
 * window.__MEDUSA_SIDEBAR_CONFIG__ and window.__MEDUSA_SETTINGS_SIDEBAR_CONFIG__
 * when imported.
 *
 * It also applies the native control colour scheme, for the same reason: both
 * need to be in place before the first paint.
 */
import { defineWidgetConfig } from "@medusajs/admin-sdk"

// Import sidebar configuration - this triggers applySidebarConfig()
// which sets the window globals before the dashboard renders
import "../sidebar-config"

// Same reason: this has to run before the dashboard paints, and this widget is
// the earliest hook the bundler gives us.
import { applyNativeControlTheme } from "../lib/native-control-theme"

applyNativeControlTheme()

/**
 * Empty widget component - this widget exists only to trigger
 * the sidebar configuration import. It renders nothing visible.
 */
const SidebarInitWidget = () => {
  return null
}

/**
 * Widget configuration - using a zone that loads early.
 * The widget renders nothing, so the zone choice doesn't affect UI.
 */
export const config = defineWidgetConfig({
  zone: "login.before",
})

export default SidebarInitWidget
