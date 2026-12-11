import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { z } from "zod"

import { sendZodError } from "../../../lib/api-errors"
import { POM_MODULE } from "../../../modules/pom"

/**
 * User ↔ location assignment (F4.1 §3.7). Backs store scoping (SC-1).
 *
 * **This is the switch that makes location scoping usable.** The access
 * declarations (modules/pom/policy/access.ts) match a record's location fields
 * against `P.attr.scopes.location`, which comes from these rows via the
 * authorization middleware's `getUserScopes`. A
 * user with no assignment matches nothing and is denied everything
 * location-scoped — the safe default, but it also means the feature does nothing
 * at all until someone writes here.
 *
 * F4.1 shipped the model, the index, the service methods and the policy, but not
 * this route, so assignments could only be made by direct database insert. That
 * made SC-1 enforceable but not operable.
 *
 * Gated by `location_profile`: deciding who may act at a location is the same
 * entitlement as administering the location itself.
 */

const CreateAssignmentSchema = z.object({
  user_id: z.string().min(1, "User is required"),
  stock_location_id: z.string().min(1, "Location is required"),
  /** Pre-selected location in the UI when a user has several. */
  is_default: z.boolean().optional().default(false),
})

const ListQuerySchema = z.object({
  user_id: z.string().optional(),
  stock_location_id: z.string().optional(),
  limit: z.coerce.number().positive().optional().default(100),
  offset: z.coerce.number().nonnegative().optional().default(0),
})

/**
 * @route GET /admin/user-locations
 * @description List assignments, filterable by user or by location.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const parsed = ListQuerySchema.safeParse(req.query)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { user_id, stock_location_id, limit, offset } = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  const filters: Record<string, unknown> = {}
  if (user_id) filters.user_id = user_id
  if (stock_location_id) filters.stock_location_id = stock_location_id

  const [userLocations, count] = await pom.listAndCountUserLocations(filters, {
    take: limit,
    skip: offset,
  })

  res.json({
    user_locations: userLocations,
    count,
    limit,
    offset,
  })
}

/**
 * @route POST /admin/user-locations
 * @description Assign a user to a location.
 *
 * Assigning the same pair twice is treated as an update rather than a conflict:
 * the caller's intent is "this user works here", and the only thing a repeat can
 * change is which location is their default.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const parsed = CreateAssignmentSchema.safeParse(req.body)
  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const body = parsed.data

  const pom = req.scope.resolve(POM_MODULE)

  // The location must exist as a distribution location, not merely as a Medusa
  // stock location — assigning someone to a location with no profile would grant
  // access that no policy can ever match.
  const [profile] = await pom.listLocationProfiles({
    stock_location_id: body.stock_location_id,
  })
  if (!profile) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `${body.stock_location_id} is not a distribution location`
    )
  }

  const [existing] = await pom.listUserLocations({
    user_id: body.user_id,
    stock_location_id: body.stock_location_id,
  })

  // Only one default per user, or the UI has no single answer to "where am I?".
  if (body.is_default) {
    await clearOtherDefaults(pom, body.user_id, existing?.id as string | undefined)
  }

  const saved = existing
    ? await pom.updateUserLocations({
        id: existing.id,
        is_default: body.is_default,
      })
    : await pom.createUserLocations(body)

  res.status(existing ? 200 : 201).json({
    user_location: Array.isArray(saved) ? saved[0] : saved,
  })
}

/**
 * @route DELETE /admin/user-locations
 * @description Remove an assignment, by id or by the user/location pair.
 *
 * Accepts the pair as well as the id because the caller that wants to revoke
 * access knows who and where, not the row id — and looking it up first only to
 * pass it back is a round trip that buys nothing.
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const parsed = z
    .object({
      id: z.string().optional(),
      user_id: z.string().optional(),
      stock_location_id: z.string().optional(),
    })
    .safeParse(req.query)

  if (!parsed.success) {
    return sendZodError(res, parsed.error)
  }
  const { id, user_id, stock_location_id } = parsed.data

  if (!id && !(user_id && stock_location_id)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Provide either id, or both user_id and stock_location_id"
    )
  }

  const pom = req.scope.resolve(POM_MODULE)

  const targetId =
    id ??
    (
      await pom.listUserLocations({
        user_id,
        stock_location_id,
      })
    )[0]?.id

  if (!targetId) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Assignment not found"
    )
  }

  await pom.deleteUserLocations(targetId as string)

  res.json({ id: targetId, object: "user_location", deleted: true })
}

/**
 * Unset `is_default` on a user's other assignments.
 *
 * @param keepId Row about to be updated as the new default, left untouched.
 */
async function clearOtherDefaults(
  pom: {
    listUserLocations(
      filters: Record<string, unknown>
    ): Promise<Record<string, unknown>[]>
    updateUserLocations(data: unknown): Promise<unknown>
  },
  userId: string,
  keepId?: string
): Promise<void> {
  const others = (await pom.listUserLocations({ user_id: userId })).filter(
    (row) => row.is_default && row.id !== keepId
  )

  if (others.length) {
    await pom.updateUserLocations(
      others.map((row) => ({ id: row.id as string, is_default: false }))
    )
  }
}
