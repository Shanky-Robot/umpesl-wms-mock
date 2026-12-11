/**
 * Activates `@medusajs/ui` feature flags for cortex-base.
 *
 * The fork's UI package ships stock components by default. Consumer apps
 * opt into enhancements by calling setFeatureFlags() once at boot. This
 * file is imported as a side-effect from src/admin/widgets/feature-flags-init.tsx
 * so it runs before any UI renders.
 *
 * To revert to stock @medusajs/ui rendering, delete this file and the
 * corresponding widget — no other code changes needed.
 *
 * Reference: cortex-core/docs/fork-guide/03-feature-flags.md
 */

import { setFeatureFlags } from "@medusajs/ui"

setFeatureFlags({
  // AG-Grid-backed Table internals — proper column alignment, virtualisation,
  // resizable headers, etc. Without this flag stock <Table> renders plain HTML.
  enhancedTable: true,

  // DataTable.Toolbar upgrades when callers pass filterDefinitions —
  // unified search, filter popovers, saved views, CSV export.
  advancedToolbar: true,

  // Enhanced pagination footer (rows-per-page selector, record range).
  enhancedPagination: true,

  // Cortex owns the notification surface end-to-end. Stock Medusa
  // notification UI (Store > Notifications tab, etc.) is hidden so the
  // visible surface honestly reflects what works in this app.
  // F2.1 — Dynamic Notifications.
  notificationsManagedByFork: true,
})
