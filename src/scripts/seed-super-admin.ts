import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { UAM_MODULE } from "@cortex/uam"

import {
  normalizeBetterAuthCredential,
  type AuthModuleMaybeBetterAuth,
} from "../lib/auth/normalize-credential"
import type { UAMService } from "@cortex/uam"

const DEFAULT_ADMIN_PASSWORD = "ChangeMe123!"

/**
 * Guarantees the super admin can sign in via the stock `/auth/user/emailpass`
 * route on EVERY deploy. Thin alias over the shared
 * {@link normalizeBetterAuthCredential} (also used by the B.6 invitation-accept
 * flow) so the seed and accept path provision credentials identically.
 */
const ensureLoginableCredential = normalizeBetterAuthCredential

/**
 * All resources and their actions that exist in the system.
 * The super admin role gets every permission.
 */
const ALL_PERMISSIONS: Array<{ resource: string; action: string }> = [
  // Purchase Orders
  { resource: "purchase_order", action: "read" },
  { resource: "purchase_order", action: "create" },
  { resource: "purchase_order", action: "update" },
  { resource: "purchase_order", action: "delete" },
  { resource: "purchase_order", action: "submit" },
  { resource: "purchase_order", action: "approve" },
  { resource: "purchase_order", action: "reject" },
  { resource: "purchase_order", action: "cancel" },
  { resource: "purchase_order", action: "export" },
  // Vendors
  { resource: "vendor", action: "read" },
  { resource: "vendor", action: "create" },
  { resource: "vendor", action: "update" },
  { resource: "vendor", action: "delete" },
  { resource: "vendor", action: "approve" },
  { resource: "vendor", action: "activate" },
  { resource: "vendor", action: "deactivate" },
  { resource: "vendor", action: "blacklist" },
  { resource: "vendor", action: "export" },
  // Contracts
  { resource: "contract", action: "read" },
  { resource: "contract", action: "create" },
  { resource: "contract", action: "update" },
  { resource: "contract", action: "delete" },
  { resource: "contract", action: "approve" },
  { resource: "contract", action: "activate" },
  { resource: "contract", action: "terminate" },
  { resource: "contract", action: "renew" },
  { resource: "contract", action: "export" },
  // Packaging & tier pricing (F6.1)
  { resource: "packaging_unit", action: "read" },
  { resource: "packaging_unit", action: "create" },
  { resource: "packaging_unit", action: "update" },
  { resource: "packaging_unit", action: "delete" },
  { resource: "product_packaging", action: "read" },
  { resource: "product_packaging", action: "create" },
  { resource: "product_packaging", action: "update" },
  { resource: "product_packaging", action: "delete" },
  { resource: "product_packaging_price", action: "read" },
  { resource: "product_packaging_price", action: "create" },
  { resource: "product_packaging_price", action: "update" },
  { resource: "product_packaging_price", action: "delete" },
  { resource: "product_packaging_price", action: "view_financials" },

  // Roles / System
  { resource: "role", action: "read" },
  { resource: "role", action: "create" },
  { resource: "role", action: "update" },
  { resource: "role", action: "delete" },
]

const SUPER_ADMIN_ROLE_NAME = "super_admin"

/**
 * Emails that should be assigned the super admin role.
 * Set via SUPER_ADMIN_EMAILS env var (comma-separated) or fall back to defaults.
 *
 * Example: SUPER_ADMIN_EMAILS=mark@cidroy.com,admin@cidtek.com
 */
const SUPER_ADMIN_EMAILS = (process.env.SUPER_ADMIN_EMAILS || "mark@cidroy.com")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean)

export default async function seedSuperAdmin({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const uamService = container.resolve<UAMService>(UAM_MODULE)
  const userService = container.resolve(Modules.USER)
  const authService = container.resolve(Modules.AUTH)

  const adminPassword = process.env.SUPER_ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD

  logger.info("=== Seeding Super Admin Role ===")

  // 1. Create or find the super_admin role
  let role: { id: string }
  const existingRoles = await uamService.listRoles({ name: SUPER_ADMIN_ROLE_NAME })

  if (existingRoles.length > 0) {
    role = existingRoles[0]
    logger.info(`Super Admin role already exists (${role.id}), updating permissions...`)
  } else {
    role = await uamService.createRoles({
      name: SUPER_ADMIN_ROLE_NAME,
      description: "Full system access — all modules, all actions, no restrictions",
      is_system_role: true,
      is_active: true,
      approval_limit: 999999999,
      seniority_level: "director",
      can_approve_cross_department: true,
      can_approve_high_risk: true,
    })
    logger.info(`Created Super Admin role (${role.id})`)
  }

  // 2. Set all permissions on the role (replace strategy)
  await uamService.setRolePermissions(role.id, ALL_PERMISSIONS)
  logger.info(`Set ${ALL_PERMISSIONS.length} permissions on Super Admin role`)

  // 3. Ensure each super admin user exists and has the role
  for (const email of SUPER_ADMIN_EMAILS) {
    let userId: string

    const existingUsers = await userService.listUsers({ email })

    if (existingUsers.length > 0) {
      userId = existingUsers[0].id
      logger.info(`User ${email} already exists (${userId})`)

      // The Medusa user row can outlive the auth_identity table — e.g.
      // when the auth schema is dropped and re-migrated for a
      // better-auth column change while the public/user table is left
      // intact. Without this guard the seed leaves the super admin
      // unable to log in. Idempotently re-provision the auth_identity
      // when it is missing OR when its app_metadata is not bound to
      // this user_id.
      const existingIdentities = await authService.listAuthIdentities({
        app_metadata: { user_id: userId },
      })

      if (existingIdentities.length === 0) {
        logger.info(
          `auth_identity missing for ${email} (${userId}); re-provisioning emailpass credential`
        )
        const { authIdentity, error } = await authService.register(
          "emailpass",
          { body: { email, password: adminPassword } }
        )
        if (error) {
          logger.error(
            `Failed to re-provision auth for existing user ${email}: ${error}`
          )
          continue
        }
        await authService.updateAuthIdentities({
          id: authIdentity!.id,
          app_metadata: { user_id: userId },
        })
        logger.info(
          `Re-provisioned auth_identity for ${email} (${userId}) with password from SUPER_ADMIN_PASSWORD env`
        )
      }
    } else {
      // Create the Medusa user
      const newUser = await userService.createUsers({ email })
      userId = newUser.id

      // Register auth identity so they can log in with email + password
      const { authIdentity, error } = await authService.register("emailpass", {
        body: { email, password: adminPassword },
      })

      if (error) {
        logger.error(`Failed to register auth for ${email}: ${error}`)
        await userService.deleteUsers([userId])
        continue
      }

      // Link auth identity to the user
      await authService.updateAuthIdentities({
        id: authIdentity!.id,
        app_metadata: { user_id: userId },
      })

      logger.info(`Created user ${email} (${userId}) with password from SUPER_ADMIN_PASSWORD env`)
    }

    // Normalize the credential so stock email/password login works on every
    // deploy (better-auth stores entity_id=<auth id> + a hash the stock
    // authenticate can't find/verify — see ensureLoginableCredential).
    try {
      const normalized = await ensureLoginableCredential(
        container,
        authService as AuthModuleMaybeBetterAuth,
        userId,
        email,
        adminPassword
      )
      if (normalized > 0) {
        logger.info(
          `Normalized login credential for ${email} (entity_id=email, better-auth hash)`
        )
      }
    } catch (error) {
      logger.error(
        `Failed to normalize login credential for ${email}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    // Check if role already assigned
    const existingAssignments = await uamService.listUserRoles({
      user_id: userId,
      role_id: role.id,
    })

    if (existingAssignments.length > 0) {
      logger.info(`User ${email} already has Super Admin role`)
      continue
    }

    await uamService.createUserRoles({
      user_id: userId,
      role_id: role.id,
      assigned_by: "system-seed",
    })
    logger.info(`Assigned Super Admin role to ${email} (${userId})`)
  }

  logger.info("=== Super Admin seeding complete ===")
}
