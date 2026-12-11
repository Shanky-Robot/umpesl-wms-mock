import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"
import { UAM_MODULE } from "@cortex/uam"
import { sendError, sendZodError, ApiErrorCode } from "../../../lib/api-errors"
import { createInvitationFlow } from "../../../lib/invitations/create-invitation"
import { resolveInviteTenancy } from "../../../lib/invitations/invite-tenancy"
import type { UAMService } from "@cortex/uam"

export const RESEND_LIMIT = 3

const CreateInviteRolesSchema = z.object({
  email: z.string().email("Valid email is required"),
  role_ids: z.array(z.string().min(1)).min(1, "At least one role is required"),
  department: z.string().optional(),
  reporting_manager: z.string().optional(),
  // Login-method restriction (018). Loosely validated here; sanitised by
  // normalizeLoginPolicy inside createInvitationFlow.
  login_policy: z
    .object({
      allowed: z.array(z.string()).optional(),
      forced: z.string().optional(),
      // Reserved, NOT enforced — see the matching note in
      // `api/admin/invitations/route.ts`. Rejected rather than silently
      // ignored.
      require2fa: z
        .boolean()
        .optional()
        .refine((value) => value !== true, {
          message:
            "require2fa is not enforced yet; omit it rather than storing a restriction that is not applied.",
        }),
    })
    .optional(),
  /**
   * WMS: the invitee's Project, role there and (optionally) Circle / ULB /
   * DMA / Sub-DMA nodes. Bounded by the inviter — see resolveInviteTenancy.
   * Without a role the invitee gets a sign-in only.
   */
  tenancy: z
    .object({
      tenant_id: z.string().min(1).optional(),
      role: z.string().min(1).optional(),
      node_ids: z.array(z.string().min(1)).max(50).optional(),
    })
    .optional(),
})

/**
 * GET /admin/invite-roles - List all pending invite-role mappings grouped by email
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)

  const allMappings = await uamService.listInviteRoleMappings(
    {},
    { order: { created_at: "DESC" } },
  )

  // Group by email
  const grouped: Record<
    string,
    {
      email: string
      roles: Array<{ role_id: string; role_name?: string }>
      department?: string
      reporting_manager?: string
      invited_by: string
      created_at: string
      resend_count: number
      resend_limit: number
    }
  > = {}

  for (const mapping of allMappings) {
    if (!grouped[mapping.email]) {
      const meta = (mapping.metadata ?? {}) as Record<string, unknown>
      grouped[mapping.email] = {
        email: mapping.email,
        roles: [],
        department: mapping.department || undefined,
        reporting_manager: mapping.reporting_manager || undefined,
        invited_by: mapping.invited_by,
        created_at: new Date(mapping.created_at).toISOString(),
        resend_count: Number(meta.resend_count ?? 0),
        resend_limit: RESEND_LIMIT,
      }
    }

    // Try to get role name
    let roleName: string | undefined
    try {
      const role = await uamService.retrieveRole(mapping.role_id)
      roleName = role.name
    } catch {
      // Role may have been deleted
    }

    grouped[mapping.email].roles.push({
      role_id: mapping.role_id,
      role_name: roleName,
    })
  }

  res.json({ invitations: Object.values(grouped) })
}

/**
 * POST /admin/invite-roles - Create invite with role pre-assignments
 *
 * 1. Validates roles
 * 2. Stores role mappings in UAM (consumed by user.created subscriber)
 * 3. Creates Medusa's native invite (generates the accept token)
 * 4. Sends a custom invitation email via the email service
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const body = CreateInviteRolesSchema.parse(req.body)
    const invitedBy =
      (req as MedusaRequest & { auth_context?: { actor_id?: string } })
        .auth_context?.actor_id || "system"

    // B.4 — delegate to the canonical orchestration so invite-roles and
    // /admin/invitations share ONE create path. The response is reshaped to the
    // legacy invite-roles contract so existing consumers keep working.
    const tenancy = await resolveInviteTenancy(req, body.tenancy)
    const result = await createInvitationFlow(req.scope, {
      email: body.email,
      role_ids: body.role_ids,
      department: body.department,
      reporting_manager: body.reporting_manager,
      login_policy: body.login_policy,
      tenancy,
      invited_by: invitedBy,
    })

    if (result.roles_assigned) {
      res.status(201).json({
        email: result.email,
        roles: result.role_ids,
        department: result.department,
        reporting_manager: result.reporting_manager,
        roles_assigned: true,
        assigned_count: result.assigned_count,
        email_sent: false,
      })
      return
    }

    res.status(201).json({
      email: result.email,
      roles: result.role_ids,
      department: result.department,
      reporting_manager: result.reporting_manager,
      invite: result.medusa_invite,
      mappings_count: result.role_ids.length,
      email_sent: result.email_sent,
      email_error: result.email_error,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendZodError(res, error)
      return
    }
    if (error instanceof MedusaError) {
      switch (error.type) {
        case MedusaError.Types.CONFLICT:
          sendError(res, ApiErrorCode.CONFLICT, error.message, 409)
          return
        case MedusaError.Types.NOT_FOUND:
          sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, error.message, 404)
          return
        default:
          sendError(res, ApiErrorCode.INVALID_STATE, error.message, 400)
          return
      }
    }
    throw error
  }
}

/**
 * DELETE /admin/invite-roles?email=<email>
 *
 * Revoke all role pre-assignments for the given email address.
 * Using a query param avoids URL-segment encoding issues with @ in email addresses.
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const rawEmail = (req.query as Record<string, string>).email || ""
  const email = rawEmail.trim().toLowerCase()

  if (!email) {
    sendError(res, ApiErrorCode.VALIDATION_ERROR, "email query parameter is required", 400)
    return
  }

  const uamService = req.scope.resolve<UAMService>(UAM_MODULE)
  const mappings = await uamService.getInviteRoleMappings(email)
  // B.4 — also revoke the canonical invitation(s) so the record + mappings stay
  // consistent regardless of which surface created the invite.
  const invitations = await uamService.getInvitationsByEmail(email)
  const pending = invitations.filter(
    (i: { status: string }) => i.status === "pending"
  )

  if (mappings.length === 0 && pending.length === 0) {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "No role pre-assignments found for this email", 404)
    return
  }

  for (const mapping of mappings) {
    await uamService.deleteInviteRoleMappings(mapping.id)
  }
  for (const inv of pending) {
    await uamService.revokeInvitation(inv.id)
  }

  res.status(204).send()
}
