/**
 * Single source of truth for all module Cerbos policies.
 *
 * Both the Cerbos seeder (`src/scripts/seed-cerbos-policies.ts`) and the
 * `/admin/cerbos-resources` HTTP route import this list. Adding a new module
 * means appending one entry here — the seeder picks it up, and the admin UI
 * (notification "Required access" dropdown, future permission-matrix
 * surfaces) auto-discovers the new resource and its actions without any
 * other code edit.
 *
 * What this file is NOT:
 *   - Derived roles (e.g. `pomDerivedRoles`) — those are seeded separately
 *     before resource policies.
 *   - Platform/standalone field policies (e.g. PLATFORM_FIELD_POLICY,
 *     `userFieldPolicy`) — seeded outside the modules loop because they
 *     don't follow the SeedEntry shape.
 *
 * If you're adding a module: import its policy below and append a
 * SeedEntry. Run `pnpm cerbos:seed` to push to Cerbos and refresh field
 * definitions.
 */

import type { IModulePolicy } from "@cortex/authz"

import { documentPolicy } from "../../modules/document-vault/policy"
import {
  mimirDeveloperPolicy,
  mimirFrdDraftPolicy,
  mimirSkillScorePolicy,
  mimirTaskTemplatePolicy,
  mimirTechStackPolicy,
} from "../../modules/mimir/policy"
import { notificationConfigPolicy } from "../../modules/notification-config/policy"
import {
  notificationGlobalPrefsPolicy,
  notificationPreferencePolicy,
} from "../../modules/notification-preferences/policy"
import {
  contractPolicy,
  demandOverridePolicy,
  grnPolicy,
  indentPolicy,
  itemProfilePolicy,
  locationProfilePolicy,
  packagingUnitPolicy,
  productPackagingPolicy,
  productPackagingPricePolicy,
  purchaseOrderPolicy,
  reorderRulePolicy,
  stockMovementPolicy,
  vendorItemPolicy,
  vendorLeadTimeObservationPolicy,
  vendorPolicy,
} from "../../modules/pom/policy"
import { savedViewPolicy } from "../../modules/saved-views/policy"
import { WMS_POLICIES } from "../../modules/wms/policy"
import { rolePolicy } from "@cortex/uam"
// C.2 — the better-auth plugin owns the /admin/auth/* surface + its policy.
import { userAdminPolicy } from "@cortex/better-auth"
import {
  notificationEventPolicy,
  notificationSectionPolicy,
} from "../../policies/notification-registry"
import { notificationUserStatePolicy } from "../../policies/notification-user-state"
import { notificationSavedViewPolicy } from "../../policies/notification-saved-view"

/**
 * Maps a module's policy to the UAM module key its field definitions are
 * stored under. Usually equals `policy.resourceKind`, but a handful of
 * policies (e.g. `rolePolicy` owns user fields, stored under `"user"`)
 * override it.
 */
export interface SeedEntry {
  policy: IModulePolicy
  fieldDefModule?: string
}

/**
 * The canonical module policy list. Order is preserved by the seeder and
 * shown in the UI in the order declared here.
 */
export const MODULE_POLICIES: SeedEntry[] = [
  { policy: purchaseOrderPolicy, fieldDefModule: "purchase_order" },
  { policy: contractPolicy, fieldDefModule: "contract" },
  { policy: vendorPolicy, fieldDefModule: "vendor" },
  // F4.1 — distribution masters (warehouse → store)
  { policy: locationProfilePolicy, fieldDefModule: "location_profile" },
  { policy: vendorItemPolicy, fieldDefModule: "vendor_item" },
  // F4.1 — distribution flow (indent → dispatch → receipt → ledger)
  { policy: indentPolicy, fieldDefModule: "indent" },
  { policy: grnPolicy, fieldDefModule: "grn" },
  { policy: stockMovementPolicy, fieldDefModule: "stock_movement" },
  { policy: reorderRulePolicy, fieldDefModule: "reorder_rule" },
  // F5.1 — replenishment masters and measured vendor performance
  { policy: itemProfilePolicy, fieldDefModule: "item_profile" },
  { policy: demandOverridePolicy, fieldDefModule: "demand_override" },
  {
    policy: vendorLeadTimeObservationPolicy,
    fieldDefModule: "vendor_lead_time_observation",
  },
  // F6.1 — packaging ladder and tier pricing
  { policy: packagingUnitPolicy, fieldDefModule: "packaging_unit" },
  { policy: productPackagingPolicy, fieldDefModule: "product_packaging" },
  {
    policy: productPackagingPricePolicy,
    fieldDefModule: "product_packaging_price",
  },
  // rolePolicy owns user field definitions — fieldDefModule overridden.
  { policy: rolePolicy, fieldDefModule: "user" },
  // C.2 — better-auth /admin/auth/* management surface (fixes D1-03).
  { policy: userAdminPolicy, fieldDefModule: "user_admin" },
  { policy: documentPolicy, fieldDefModule: "document" },
  { policy: savedViewPolicy, fieldDefModule: "saved_view" },
  { policy: notificationConfigPolicy, fieldDefModule: "notification_config" },
  {
    policy: notificationPreferencePolicy,
    fieldDefModule: "notification_preference",
  },
  {
    policy: notificationGlobalPrefsPolicy,
    fieldDefModule: "notification_global_prefs",
  },
  // F2.1 — registry resources
  { policy: notificationEventPolicy, fieldDefModule: "notification_event" },
  { policy: notificationSectionPolicy, fieldDefModule: "notification_section" },
  // F2.1 follow-up — per-user state for bell + inbox actions.
  {
    policy: notificationUserStatePolicy,
    fieldDefModule: "notification_user_state",
  },
  // F2.1 saved filters — per-user inbox bookmarks (custom tabs).
  {
    policy: notificationSavedViewPolicy,
    fieldDefModule: "notification_saved_view",
  },
  // Mimir — AI Project Manager
  { policy: mimirDeveloperPolicy, fieldDefModule: "mimir_developer" },
  { policy: mimirFrdDraftPolicy, fieldDefModule: "mimir_frd_draft" },
  { policy: mimirSkillScorePolicy, fieldDefModule: "mimir_skill_score" },
  { policy: mimirTaskTemplatePolicy, fieldDefModule: "mimir_task_template" },
  { policy: mimirTechStackPolicy, fieldDefModule: "mimir_tech_stack" },
  // WMS water-network registry — every policy tenant-isolated (one ULB).
  ...WMS_POLICIES.map((policy) => ({ policy, fieldDefModule: policy.resourceKind })),
]
