/**
 * Settings-sidebar section shared by every `/settings/monitoring/*` page.
 *
 * Each page passes this to `defineRouteConfig({ section })` so the dashboard
 * groups them under a single collapsible "Monitoring & Logging" header — a flat
 * section of entries (Audit Trail, Field Access Log), NOT a hub landing page.
 * Mirrors the better-auth plugin's `AUTH_IDENTITY_SECTION` mechanism.
 *
 * `id` ties the pages together; `order` positions the section among sibling
 * settings sections (after Auth & Identity's 100).
 */
export const MONITORING_SECTION = {
  id: "monitoring",
  label: "Monitoring & Logging",
  order: 110,
} as const
