/**
 * Access declarations for POM resources — WHERE a principal may act (scope)
 * and WHO may not (segregation of duties).
 *
 * Each declaration is compiled into Cerbos rules by `accessRules()` in the
 * resource's policy, and drives the attribute loader through
 * `accessAttributes()` in `src/api/middlewares.ts`, so the fields a rule reads
 * and the fields the loader sends come from the same place.
 *
 * Location scope (F4.1 SC-1, decision 4b-1): each action is checked at the end
 * of the journey that physically performs it. Reads match either end.
 *   - indent: raised, edited, submitted and cancelled by the STORE; approved by
 *     the supplying WAREHOUSE, which sets the approved quantities.
 *   - grn: dispatched (= created) and cancelled by the sending WAREHOUSE;
 *     received by the destination STORE.
 *   - stock_movement: adjusted at its own location.
 * Head-office roles act everywhere with `<resource>.manage_all` ("Act at All
 * Locations"); `read_all` remains view-only.
 *
 * Segregation of duties (SC-5, decision 4b-3) is a hard DENY that binds every
 * role including `super_admin`: nobody approves an indent they raised, receives
 * a dispatch they sent, or activates a vendor they created or risk-assessed.
 *
 * Run `pnpm cerbos:seed` after any change here.
 */

import { accessDeclaration } from "@cortex/authz"

/** Location scope dimension; `getUserScopes()` supplies the user's assigned locations. */
export const LOCATION_DIMENSION = "location"

export const indentAccess = accessDeclaration({
  resource: "indent",
  scope: {
    dimension: LOCATION_DIMENSION,
    read: ["store_location_id", "warehouse_location_id"],
    actions: {
      create: "store_location_id",
      update: "store_location_id",
      submit: "store_location_id",
      cancel: "store_location_id",
      approve: "warehouse_location_id",
    },
  },
  segregation: [{ action: "approve", notSameAs: "requested_by" }],
})

export const grnAccess = accessDeclaration({
  resource: "grn",
  scope: {
    dimension: LOCATION_DIMENSION,
    read: ["from_location_id", "to_location_id"],
    actions: {
      // Creating a GRN IS the dispatch — one permission governs both actions.
      dispatch: { fields: "from_location_id", actions: ["create", "dispatch"] },
      cancel: "from_location_id",
      receive: "to_location_id",
    },
  },
  segregation: [{ action: "receive", notSameAs: "dispatched_by" }],
})

export const stockMovementAccess = accessDeclaration({
  resource: "stock_movement",
  scope: {
    dimension: LOCATION_DIMENSION,
    read: ["location_id"],
    actions: {
      // `/admin/stock-adjustments` checks `adjust`; a POST there is `create`.
      adjust: { fields: "location_id", actions: ["adjust", "create"] },
    },
  },
})

export const vendorAccess = accessDeclaration({
  resource: "vendor",
  segregation: [
    { action: "activate", notSameAs: "created_by" },
    { action: "activate", notSameAs: "risk_assessed_by" },
  ],
})
