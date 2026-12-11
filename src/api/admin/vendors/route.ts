import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { sendError, ApiErrorCode } from "../../../lib/api-errors"
import { getActorId } from "../../../lib/actor"
import type { InferTypeOf } from "@medusajs/framework/types"
import type Vendor from "../../../modules/pom/models/vendor"

/**
 * GET /admin/vendors
 * List all vendors with optional filtering
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const {
    status,
    vendor_type,
    msme_registered,
    q,
    limit = 20,
    offset = 0,
  } = req.query as {
    status?: string
    vendor_type?: string
    msme_registered?: string
    q?: string
    limit?: number
    offset?: number
  }

  const filters: Record<string, unknown> = {}

  if (status) {
    filters.status = status
  }

  if (vendor_type) {
    filters.vendor_type = vendor_type
  }

  if (msme_registered !== undefined) {
    filters.msme_registered = msme_registered === "true"
  }

  if (q) {
    filters.$or = [
      { name: { $ilike: `%${q}%` } },
      { vendor_code: { $ilike: `%${q}%` } },
      { legal_name: { $ilike: `%${q}%` } },
      { city: { $ilike: `%${q}%` } },
    ]
  }

  const { data: rawVendors, metadata } = await query.graph({
    entity: "vendor",
    fields: [
      "id",
      "vendor_code",
      "name",
      "legal_name",
      "vendor_type",
      "status",
      "gst_number",
      "msme_registered",
      "msme_category",
      "primary_contact_name",
      "primary_contact_email",
      "primary_contact_phone",
      "city",
      "state",
      "rating",
      "total_orders",
      // Lead-time statistics. `query.graph` returns ONLY what is listed here,
      // so omitting these did not yield nulls to notice — it yielded absent
      // keys, which the sourcing screen read as `0` days and a null spread.
      // Every item then displayed "0d" and "unproven" regardless of history.
      "lead_time_days",
      "lead_time_stddev_days",
      "lead_time_observation_count",
      "created_at",
    ],
    filters,
    pagination: {
      skip: Number(offset),
      take: Number(limit),
      order: {
        name: "ASC",
      },
    },
  })

  const vendors = (rawVendors || []).filter(Boolean)

  res.json({
    vendors,
    count: metadata?.count ?? vendors.length,
    limit: Number(limit),
    offset: Number(offset),
  })
}

/**
 * POST /admin/vendors
 * Create a new vendor
 */
export const POST = async (req: MedusaRequest, res: MedusaResponse) => {
  try {
    const pomService = req.scope.resolve("pom")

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
      notes,
      metadata,
    } = req.body as Partial<InferTypeOf<typeof Vendor>>

    // Validate required fields
    if (!name || !(name as string).trim()) {
      return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Vendor name is required", 400)
    }

    // Validate GST number if provided
    if (gst_number && !pomService.validateGSTNumber(gst_number as string)) {
      return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Invalid GST number format. Expected format: 22AAAAA0000A1Z5", 400)
    }

    // Validate PAN number if provided
    if (pan_number && !pomService.validatePANNumber(pan_number as string)) {
      return sendError(res, ApiErrorCode.VALIDATION_ERROR, "Invalid PAN number format. Expected format: AAAAA0000A", 400)
    }

    // Generate vendor code
    const vendor_code = await pomService.generateVendorCode()

    const vendor = await pomService.createVendors({
      vendor_code,
      name,
      legal_name: legal_name || name,
      vendor_type: vendor_type || "distributor",
      gst_number: gst_number || null,
      pan_number: pan_number || null,
      msme_registered: msme_registered || false,
      msme_number: msme_number || null,
      msme_category: msme_category || null,
      primary_contact_name,
      primary_contact_email,
      primary_contact_phone,
      website: website || null,
      address_line_1,
      address_line_2: address_line_2 || null,
      city,
      state,
      postal_code,
      country: country || "IN",
      bank_name: bank_name || null,
      bank_account_number: bank_account_number || null,
      bank_ifsc_code: bank_ifsc_code || null,
      bank_branch: bank_branch || null,
      payment_terms_default: payment_terms_default || "Net 30",
      credit_limit: credit_limit || null,
      credit_days: credit_days || 30,
      notes: notes || null,
      metadata: metadata || null,
      // Server-side, never from the body: activation is denied to the
      // creator (segregation of duties). `risk_level` is not accepted
      // here either — it starts `low` and changes only via /risk.
      created_by: getActorId(req),
    })

    res.status(201).json({ vendor })
  } catch (error) {
    console.error("Vendor creation error:", error)
    const message =
      error instanceof Error ? error.message : "Failed to create vendor"
    sendError(res, ApiErrorCode.INTERNAL_ERROR, message, 500)
  }
}
