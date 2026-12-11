/**
 * Shared "Auth & Identity" settings-sidebar section (FEAT-CORTEX-UI-16072026-009).
 *
 * The `id` MUST match the better-auth plugin's `AUTH_IDENTITY_SECTION`
 * (`@cortex/better-auth` → `settings/auth/constants.ts`) so the dashboard
 * groups this app's UAM access-console pages (Roles, User-Roles, Invitations,
 * Field Definitions, …) under the SAME collapsible "Auth & Identity" header as
 * the plugin's pages — one section, contributed cross-repo.
 *
 * Duplicated (rather than imported from the plugin) because the plugin ships
 * only its built dist; grouping is by `id`, so a matching literal is all the
 * dashboard needs.
 */
export const AUTH_IDENTITY_SECTION = {
  id: "auth-identity",
  label: "Auth & Identity",
  order: 100,
} as const
