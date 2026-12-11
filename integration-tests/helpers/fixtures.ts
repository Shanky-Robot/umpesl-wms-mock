/**
 * Shared fixtures for the HTTP integration suites.
 *
 * Every suite boots against a fresh, EMPTY throwaway database, so the
 * principals a test acts as must be created inside it. Users are built through
 * the app's own modules — a Medusa `user`, an `auth_identity` bound to it via
 * `app_metadata.user_id` (the shape the ban middleware and the session bridge
 * look up), and UAM roles carrying the permission matrix Cerbos reads — and
 * then given a JWT signed with the app's configured `jwtSecret`, with exactly
 * the claims Medusa's own minting writes.
 *
 * Signing directly (instead of driving a login route) keeps these fixtures
 * independent of the password-login path, which differs between the stock
 * emailpass provider and better-auth. Login itself is tested in its own suite.
 */
import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"
import jwt from "jsonwebtoken"

import { MovementType } from "../../src/modules/pom/models/stock-movement"
import { resolveStockLedger } from "../../src/modules/pom/stock-ledger-factory"
import {
  seedFieldCatalogue,
  type FieldCatalogueWriter,
} from "../../src/lib/cerbos/field-catalogue"

/** A principal a test acts as: its Medusa user id and ready-to-use headers. */
export interface Principal {
  userId: string
  headers: { headers: { Authorization: string } }
}

/**
 * One `{ resource, action }` grant in UAM's permission matrix, with optional
 * per-action conditions (action limits such as `max_risk_level`).
 */
export interface Grant {
  resource: string
  action: string
  conditions?: Record<string, unknown>
}

/** Narrow UAM surface the fixtures use. */
interface UamFixtureService {
  createRoles: (data: Record<string, unknown>) => Promise<{ id: string }>
  setRolePermissions: (roleId: string, grants: Grant[]) => Promise<unknown>
  createUserRoles: (data: Record<string, unknown>) => Promise<unknown>
}

/** Narrow POM surface the fixtures use. */
interface PomFixtureService {
  createUserLocations: (data: Record<string, unknown>) => Promise<unknown>
}

/** Minimal shape of the Medusa test client (axios-style). */
interface ApiClient {
  post: (
    url: string,
    body: unknown,
    config?: unknown
  ) => Promise<{ status: number; data: Record<string, unknown> }>
}

let sequence = 0

/** A value unique within (and across) runs, for emails, codes and names. */
export function unique(prefix: string): string {
  sequence += 1
  return `${prefix}-${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 6)}`
}

/**
 * Create a user who can authenticate, holding `roleName` with `grants`.
 *
 * @param container - `getContainer()` from the integration runner.
 * @param roleName - UAM role name; `"super_admin"` is the Cerbos superuser role.
 * @param grants - Permission-matrix entries for the role (`custom_permissions`).
 */
export async function createPrincipal(
  container: MedusaContainer,
  roleName: string,
  grants: Grant[] = []
): Promise<Principal> {
  const userService = container.resolve(Modules.USER)
  const authService = container.resolve(Modules.AUTH)
  const uam = container.resolve<UamFixtureService>(UAM_MODULE)

  const email = `${unique(roleName.toLowerCase().replace(/\W+/g, "-"))}@cortex-test.io`
  const user = await userService.createUsers({ email })

  const [authIdentity] = await authService.createAuthIdentities([
    {
      provider_identities: [{ provider: "emailpass", entity_id: email }],
      app_metadata: { user_id: user.id },
    },
  ])

  const role = await uam.createRoles({
    name: roleName === "super_admin" ? roleName : unique(roleName),
    description: `Integration-test role (${roleName})`,
    is_active: true,
  })
  if (grants.length > 0) {
    await uam.setRolePermissions(role.id, grants)
  }
  await uam.createUserRoles({
    user_id: user.id,
    role_id: role.id,
    assigned_by: "integration-test",
  })

  const { projectConfig } = container.resolve(
    ContainerRegistrationKeys.CONFIG_MODULE
  )
  const token = jwt.sign(
    {
      actor_id: user.id,
      actor_type: "user",
      auth_identity_id: authIdentity.id,
      app_metadata: { user_id: user.id },
      user_metadata: {},
    },
    projectConfig.http.jwtSecret as string,
    { expiresIn: "1h" }
  )

  return {
    userId: user.id,
    headers: { headers: { Authorization: `Bearer ${token}` } },
  }
}

/** A super-admin: Cerbos `super_admin_full_access` on every resource. */
export function createAdmin(container: MedusaContainer): Promise<Principal> {
  return createPrincipal(container, "super_admin")
}

/**
 * Grants for a store user as the F4.1 spec describes one (§3.7): runs indents
 * and receipts for its own store, records wastage there (FR-21), reads stock
 * and catalogue, never vendor cost. `read` — not `read_all` — is what makes
 * its location scoping (SC-1) bite.
 *
 * Note: the seeded "Store Manager" persona lacks `stock_movement.adjust`, so a
 * real store manager cannot record wastage today — the policy grants
 * stock-movement `create` through `adjust`.
 */
export const STORE_MANAGER_GRANTS: Grant[] = [
  ...["read", "create", "update", "submit"].map((action) => ({
    resource: "indent",
    action,
  })),
  { resource: "grn", action: "read" },
  { resource: "grn", action: "receive" },
  { resource: "stock_movement", action: "read" },
  { resource: "stock_movement", action: "adjust" },
  { resource: "location_profile", action: "read" },
  { resource: "vendor_item", action: "read" },
]

/** A store-scoped user; assign its store with {@link assignUserLocation}. */
export function createStoreUser(container: MedusaContainer): Promise<Principal> {
  return createPrincipal(container, "Store Manager", STORE_MANAGER_GRANTS)
}

/**
 * Scope a user to a location (F4.1 SC-1). Feeds `P.attr.scopes.location`, so
 * a user only reads and acts on records at the locations assigned here.
 */
export async function assignUserLocation(
  container: MedusaContainer,
  userId: string,
  locationId: string
): Promise<void> {
  const pom = container.resolve<PomFixtureService>("pom")
  await pom.createUserLocations({
    user_id: userId,
    stock_location_id: locationId,
    is_default: true,
  })
}

/** Create a vendor through the API; returns its id. */
export async function createVendor(
  api: ApiClient,
  admin: Principal,
  name: string
): Promise<string> {
  const res = await api.post(
    "/admin/vendors",
    {
      name,
      legal_name: `${name} Pvt Ltd`,
      vendor_type: "manufacturer",
      primary_contact_name: "Test Contact",
      primary_contact_email: `${unique("vendor")}@cortex-test.io`,
      primary_contact_phone: "9999999999",
      address_line_1: "1 Test Street",
      city: "Lucknow",
      state: "Uttar Pradesh",
      postal_code: "226001",
      country: "IN",
    },
    admin.headers
  )
  return (res.data.vendor as { id: string }).id
}

/** Create an inventory item through Medusa's admin API; returns its id. */
export async function createInventoryItem(
  api: ApiClient,
  admin: Principal,
  sku: string
): Promise<string> {
  const res = await api.post(
    "/admin/inventory-items",
    { sku, title: sku },
    admin.headers
  )
  return (res.data.inventory_item as { id: string }).id
}

/**
 * Put stock into a warehouse as a purchase-order receipt: a `po_receipt`
 * movement written through the stock ledger, the same path the PO delivery
 * workflow uses. The suites test indents and dispatch, not the purchase-order
 * flow itself, so the PO document is not created — only its ledger effect.
 */
export async function receiveIntoWarehouse(
  container: MedusaContainer,
  input: { inventory_item_id: string; location_id: string; quantity: number }
): Promise<void> {
  await resolveStockLedger(container).record({
    ...input,
    movement_type: MovementType.PO_RECEIPT,
    occurred_at: new Date(),
    created_by: "integration-test",
    reference_type: "purchase_order",
    reference_id: unique("po"),
  })
}

/**
 * Compute reorder suggestions for a warehouse. Suggestions are produced by a
 * replenishment run and stored, not computed on read, so a suite that sets up
 * reorder rules must run the engine before it lists suggestions. `dry_run`
 * computes and stores suggestions without creating purchase orders (FR-30).
 */
export async function runReplenishment(
  api: ApiClient,
  admin: Principal,
  locationId: string
): Promise<void> {
  await api.post(
    "/admin/replenishment-runs",
    { location_id: locationId, mode: "dry_run" },
    admin.headers
  )
}

/**
 * Write the field catalogue (UAM `field_definition` rows) into the throwaway
 * database. Cerbos field policies decide visibility, but the field-auth
 * service reads WHICH fields exist — and their sensitivity and category —
 * from the app database; without the catalogue nothing is hidden at all.
 * Deployed environments get it from `pnpm cerbos:seed`.
 */
export async function seedFields(container: MedusaContainer): Promise<number> {
  return seedFieldCatalogue(container.resolve<FieldCatalogueWriter>(UAM_MODULE))
}
