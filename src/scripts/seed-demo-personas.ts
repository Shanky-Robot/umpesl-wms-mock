/**
 * The four people in the HitoMile demo, with the permissions that make each
 * perspective real rather than narrated.
 *
 * **Why this exists.** The demo claims a store manager cannot see another
 * store's stock, and cannot see vendor cost. Saying that is weak; signing in and
 * showing an empty column is not. Every restriction below is enforced by Cerbos
 * at the API — the UI only reflects it.
 *
 * **The interesting one is the warehouse officer.** They can read every
 * packaging ladder, because a picker needs to know a case holds 24 — and cannot
 * read a single price, because pack sizes and money are different questions.
 * That split is the clearest demonstration of field-level authorization the
 * system has.
 *
 * Run with:  pnpm exec medusa exec ./src/scripts/seed-demo-personas.ts
 *
 * Passwords are deliberately identical and obvious. These are demo accounts on
 * a demo database; a memorable password that is typed correctly on the first
 * attempt in front of a client is worth more than a strong one that is not.
 */

import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import { POM_MODULE } from "../modules/pom"
import {
  normalizeBetterAuthCredential,
  type AuthModuleMaybeBetterAuth,
} from "../lib/auth/normalize-credential"

const DEMO_PASSWORD = "Demo123!"

interface Permission {
  resource: string
  action: string
}

/** Read-only on a resource, in the shape `setRolePermissions` expects. */
const read = (...resources: string[]): Permission[] =>
  resources.map((resource) => ({ resource, action: "read" }))

/** Full CRUD on a resource. */
const crud = (...resources: string[]): Permission[] =>
  resources.flatMap((resource) =>
    ["read", "create", "update", "delete"].map((action) => ({ resource, action }))
  )

interface Persona {
  email: string
  roleName: string
  description: string
  approvalLimit: number
  seniority: string
  permissions: Permission[]
  /** Location codes this user is scoped to; empty means unrestricted. */
  locationCodes: string[]
}

const PERSONAS: Persona[] = [
  {
    email: "store.north@hitomile.demo",
    roleName: "Store Manager",
    description:
      "Raises indents for their own store. Sees their own stock, never vendor cost.",
    approvalLimit: 0,
    seniority: "executive",
    permissions: [
      // Indents for their own locations — `read`, not `read_all`, is what
      // makes the location scoping visible.
      ...crud("indent"),
      ...read("grn", "stock_movement", "item_profile", "location_profile"),
      // Ladders yes, prices no. A store manager orders in cases and has no
      // business seeing what the warehouse paid.
      ...read("product_packaging", "packaging_unit"),
    ],
    locationCodes: ["SEED-ST-01"],
  },
  {
    email: "warehouse@hitomile.demo",
    roleName: "Warehouse Officer",
    description:
      "Dispatches against indents, posts receipts, corrects stock. Pack sizes yes, money no.",
    approvalLimit: 0,
    seniority: "manager",
    permissions: [
      ...crud("grn", "stock_movement"),
      ...read("indent", "purchase_order", "location_profile", "item_profile"),
      { resource: "indent", action: "read_all" },
      // The demonstration: full sight of packaging, none of pricing.
      ...read("product_packaging", "packaging_unit"),
      ...read("vendor_item"),
    ],
    locationCodes: [],
  },
  {
    email: "buyer@hitomile.demo",
    roleName: "Buyer",
    description:
      "Raises purchase orders and manages sourcing. Sees cost; cannot approve their own orders.",
    approvalLimit: 50000,
    seniority: "manager",
    permissions: [
      ...crud("purchase_order", "vendor_item"),
      { resource: "purchase_order", action: "submit" },
      { resource: "vendor_item", action: "view_financials" },
      ...read("vendor", "contract", "reorder_rule", "item_profile", "grn"),
      { resource: "reorder_rule", action: "evaluate" },
      ...read("product_packaging", "packaging_unit", "product_packaging_price"),
      { resource: "product_packaging_price", action: "view_financials" },
    ],
    locationCodes: [],
  },
  {
    email: "approver@hitomile.demo",
    roleName: "Procurement Head",
    description:
      "Approves purchase orders above the buyer's limit. Full commercial visibility.",
    approvalLimit: 5000000,
    seniority: "director",
    permissions: [
      ...crud("purchase_order", "vendor", "contract"),
      { resource: "purchase_order", action: "approve" },
      { resource: "purchase_order", action: "reject" },
      { resource: "purchase_order", action: "submit" },
      ...read("vendor_item", "reorder_rule", "grn", "indent", "item_profile"),
      { resource: "vendor_item", action: "view_financials" },
      ...crud("product_packaging", "product_packaging_price", "packaging_unit"),
      { resource: "product_packaging_price", action: "view_financials" },
    ],
    locationCodes: [],
  },
]

export default async function seedDemoPersonas({
  container,
}: ExecArgs): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const uam = container.resolve(UAM_MODULE)
  const users = container.resolve(Modules.USER)
  const auth = container.resolve(Modules.AUTH)
  const pom = container.resolve(POM_MODULE)

  const locations = await pom.listLocationProfiles({})
  const locationByCode = new Map(
    locations.map((location) => [
      location.code as string,
      location.stock_location_id as string,
    ])
  )

  logger.info("── Demo personas ──────────────────────────────────────────")

  for (const persona of PERSONAS) {
    // ── Role ────────────────────────────────────────────────────────────────
    const [existingRole] = await uam.listRoles({ name: persona.roleName })
    const role =
      existingRole ??
      (await uam.createRoles({
        name: persona.roleName,
        description: persona.description,
        is_system_role: false,
        is_active: true,
        approval_limit: persona.approvalLimit,
        seniority_level: persona.seniority,
        can_approve_cross_department: persona.approvalLimit > 0,
        can_approve_high_risk: persona.approvalLimit >= 5000000,
      }))

    // Replace rather than merge: a role re-seeded after a permission change
    // should end up with what the script says, not the union of both runs.
    await uam.setRolePermissions(role.id, persona.permissions)

    // ── User ────────────────────────────────────────────────────────────────
    const [existingUser] = await users.listUsers({ email: persona.email })
    let userId = existingUser?.id

    if (!userId) {
      const created = await users.createUsers({ email: persona.email })
      userId = created.id
      const { error } = await auth.register("emailpass", {
        body: { email: persona.email, password: DEMO_PASSWORD },
      })
      if (error) {
        logger.error(`  auth registration failed for ${persona.email}: ${error}`)
      }
    }

    // Guarantees the password works on the stock emailpass route regardless of
    // which hasher wrote it — the same normalisation the super-admin seed uses.
    await normalizeBetterAuthCredential(
      container,
      // The stock auth service type does not expose better-auth's handle; the
      // super-admin seed casts identically.
      auth as AuthModuleMaybeBetterAuth,
      userId,
      persona.email,
      DEMO_PASSWORD
    )

    const assigned = await uam.listUserRoles({ user_id: userId, role_id: role.id })
    if (assigned.length === 0) {
      await uam.createUserRoles({
        user_id: userId,
        role_id: role.id,
        assigned_by: "demo-seed",
      })
    }

    // ── Location scoping ────────────────────────────────────────────────────
    //
    // A store user with no assignment resolves to an empty location list, which
    // denies everything location-scoped. That is the safe default, and it means
    // seeding the assignment is part of making the persona work at all.
    for (const code of persona.locationCodes) {
      const locationId = locationByCode.get(code)
      if (!locationId) {
        logger.warn(`  ${code} not found — run the distribution seed first`)
        continue
      }
      const [existing] = await pom.listUserLocations({
        user_id: userId,
        stock_location_id: locationId,
      })
      if (!existing) {
        await pom.createUserLocations({
          user_id: userId,
          stock_location_id: locationId,
          is_default: true,
        })
      }
    }

    logger.info(
      `  ${persona.roleName.padEnd(18)} ${persona.email.padEnd(30)} ` +
        `${persona.permissions.length} permissions` +
        (persona.locationCodes.length
          ? ` · scoped to ${persona.locationCodes.join(", ")}`
          : "")
    )
  }

  logger.info("")
  logger.info(`  All four sign in with password: ${DEMO_PASSWORD}`)
  logger.info("")
}
