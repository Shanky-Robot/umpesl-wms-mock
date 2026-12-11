import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { sendError, ApiErrorCode } from "../../../../lib/api-errors"

/**
 * GET /admin/vendors/:id
 * Get a single vendor by ID
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  try {
    const vendor = await pomService.retrieveVendor(id)
    res.json({ vendor })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Vendor not found", 404)
  }
}

/**
 * PUT /admin/vendors/:id
 * Update a vendor
 */
export const PUT = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  const {
    name,
    legal_name,
    vendor_type,
    gst_number,
    pan_number,
    msme_registered,
    msme_number,
    msme_category,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    website,
    address_line_1,
    address_line_2,
    city,
    state,
    postal_code,
    country,
    bank_name,
    bank_account_number,
    bank_ifsc_code,
    bank_branch,
    payment_terms_default,
    credit_limit,
    credit_days,
    // Replenishment terms (F5.1). Absent here until now, so the form could
    // send a lead time and the route would quietly discard it — the same
    // silent-drop the delivery route had.
    lead_time_days,
    order_calendar,
    min_order_value,
    autonomy_level,
    notes,
    metadata,
  } = req.body as Record<string, unknown>

  // Validate GST number if provided
  if (gst_number && !pomService.validateGSTNumber(gst_number as string)) {
    return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Invalid GST number format. Expected format: 22AAAAA0000A1Z5", 400)
  }

  // Validate PAN number if provided
  if (pan_number && !pomService.validatePANNumber(pan_number as string)) {
    return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Invalid PAN number format. Expected format: AAAAA0000A", 400)
  }

  try {
    const data: Record<string, unknown> = {}
    if (name) data.name = name
    if (legal_name) data.legal_name = legal_name
    if (vendor_type) data.vendor_type = vendor_type
    if (gst_number !== undefined) data.gst_number = gst_number
    if (pan_number !== undefined) data.pan_number = pan_number
    if (msme_registered !== undefined) data.msme_registered = msme_registered
    if (msme_number !== undefined) data.msme_number = msme_number
    if (msme_category !== undefined) data.msme_category = msme_category
    if (primary_contact_name) data.primary_contact_name = primary_contact_name
    if (primary_contact_email) data.primary_contact_email = primary_contact_email
    if (primary_contact_phone) data.primary_contact_phone = primary_contact_phone
    if (website !== undefined) data.website = website
    if (address_line_1) data.address_line_1 = address_line_1
    if (address_line_2 !== undefined) data.address_line_2 = address_line_2
    if (city) data.city = city
    if (state) data.state = state
    if (postal_code) data.postal_code = postal_code
    if (country) data.country = country
    if (bank_name !== undefined) data.bank_name = bank_name
    if (bank_account_number !== undefined) data.bank_account_number = bank_account_number
    if (bank_ifsc_code !== undefined) data.bank_ifsc_code = bank_ifsc_code
    if (bank_branch !== undefined) data.bank_branch = bank_branch
    if (payment_terms_default) data.payment_terms_default = payment_terms_default
    if (credit_limit !== undefined) data.credit_limit = credit_limit
    if (credit_days !== undefined) data.credit_days = credit_days

    // A lead time of 0 is meaningful — same-day supply — so this checks for
    // presence, not truthiness. `if (lead_time_days)` would drop it.
    if (lead_time_days !== undefined) {
      const days = Number(lead_time_days)
      if (!Number.isFinite(days) || days < 0) {
        return sendError(
          res,
          ApiErrorCode.VALIDATION_ERROR,
          "Lead time must be zero or more days",
          400
        )
      }
      data.lead_time_days = days
    }

    if (order_calendar !== undefined) {
      // Null means "no calendar", which the engine labels as an assumption
      // rather than treating as daily ordering. An empty array would mean the
      // same thing and is normalised to null so there is one representation.
      const days = Array.isArray(order_calendar) ? order_calendar : null
      const valid = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
      if (days && days.some((day) => !valid.includes(String(day)))) {
        return sendError(
          res,
          ApiErrorCode.VALIDATION_ERROR,
          `Order days must be from: ${valid.join(", ")}`,
          400
        )
      }
      data.order_calendar = days && days.length > 0 ? days : null
    }

    if (min_order_value !== undefined) data.min_order_value = min_order_value

    if (autonomy_level !== undefined) {
      const level = Number(autonomy_level)
      if (![0, 1, 2].includes(level)) {
        return sendError(
          res,
          ApiErrorCode.VALIDATION_ERROR,
          "Automation level must be 0 (suggest), 1 (auto-draft) or 2 (auto-submit)",
          400
        )
      }
      data.autonomy_level = level
    }

    // `lead_time_stddev_days` and `lead_time_observation_count` are DELIBERATELY
    // not accepted. They are measured from deliveries; letting them be typed
    // would overwrite a measurement with a guess and leave no way to tell which
    // is which — and the engine trusts the spread to size safety stock.

    if (notes !== undefined) data.notes = notes
    if (metadata !== undefined) data.metadata = metadata

    const updated = await pomService.updateVendors({
      selector: { id },
      data,
    })

    res.json({ vendor: updated[0] })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Vendor not found", 404)
  }
}

/**
 * DELETE /admin/vendors/:id
 * Soft delete a vendor
 */
export const DELETE = async (req: MedusaRequest, res: MedusaResponse) => {
  const pomService = req.scope.resolve("pom")
  const { id } = req.params

  try {
    await pomService.deleteVendors([id])
    res.status(200).json({ id, deleted: true })
  } catch {
    sendError(res, ApiErrorCode.RESOURCE_NOT_FOUND, "Vendor not found", 404)
  }
}
