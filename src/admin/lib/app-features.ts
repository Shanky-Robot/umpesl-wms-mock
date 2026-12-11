/**
 * App-level feature switches for the Cortex admin (product features, as
 * opposed to the `@medusajs/ui` rendering flags in ../feature-flags.ts).
 */
export const APP_FEATURES = {
  /**
   * Role / user approval limits and the per-module "Approval Permissions" tab.
   *
   * Off while approvals are redesigned as per-module Approval Workflows: the
   * current limit is a single role-level number with no module, workflow or
   * currency context, `0` is shown as "cannot approve" but enforced as
   * "unlimited", and the per-module permissions are never read at runtime.
   * Hidden rather than deleted — the data stays for the redesign to migrate.
   */
  approvalLimits: false,
} as const
