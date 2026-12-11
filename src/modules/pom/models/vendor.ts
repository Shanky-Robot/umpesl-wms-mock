import { model } from "@medusajs/framework/utils"

export const VendorStatus = {
  PENDING_APPROVAL: "pending_approval",
  ACTIVE: "active",
  INACTIVE: "inactive",
  BLACKLISTED: "blacklisted",
} as const

export const VendorType = {
  MANUFACTURER: "manufacturer",
  DISTRIBUTOR: "distributor",
  SERVICE_PROVIDER: "service_provider",
  OEM: "oem",
} as const

/**
 * How risky it is to do business with a vendor, set by a risk assessment.
 *
 * Gates activation: a role may activate vendors only up to its
 * `max_risk_level` action limit, and a `high` vendor needs the principal's
 * `can_approve_high_risk` attribute (vendor policy `dynamic_activate`).
 */
export const VendorRiskLevel = {
  LOW: "low",
  MEDIUM: "medium",
  HIGH: "high",
} as const

export const MSMECategory = {
  MICRO: "micro",
  SMALL: "small",
  MEDIUM: "medium",
} as const

const Vendor = model.define("vendor", {
  id: model.id().primaryKey(),
  vendor_code: model.text().unique(),
  name: model.text().searchable(),
  legal_name: model.text().searchable(),
  vendor_type: model
    .enum(Object.values(VendorType))
    .default(VendorType.DISTRIBUTOR),
  status: model
    .enum(Object.values(VendorStatus))
    .default(VendorStatus.PENDING_APPROVAL),

  // Compliance Information (India-specific)
  gst_number: model.text().nullable(),
  pan_number: model.text().nullable(),
  msme_registered: model.boolean().default(false),
  msme_number: model.text().nullable(),
  msme_category: model.enum(Object.values(MSMECategory)).nullable(),

  // Contact Information
  primary_contact_name: model.text(),
  primary_contact_email: model.text(),
  primary_contact_phone: model.text(),
  website: model.text().nullable(),

  // Address
  address_line_1: model.text(),
  address_line_2: model.text().nullable(),
  city: model.text(),
  state: model.text(),
  postal_code: model.text(),
  country: model.text().default("IN"),

  // Banking Details
  bank_name: model.text().nullable(),
  bank_account_number: model.text().nullable(),
  bank_ifsc_code: model.text().nullable(),
  bank_branch: model.text().nullable(),

  // Commercial Terms
  payment_terms_default: model.text().default("Net 30"),
  credit_limit: model.bigNumber().nullable(),
  credit_days: model.number().default(30),

  // Replenishment (F4.1 §3.3) — additive, no existing column altered.
  //
  // Distinct from `on_time_delivery_rate` below: that measures ADHERENCE (did
  // they hit the promised date), this is DURATION (how long they take). The
  // reorder engine needs duration to decide when to order; a vendor can be
  // perfectly punctual and still take three weeks.
  //
  // Per-item overrides live on `vendor_item.lead_time_days` (FR-6); this is the
  // fallback used when the item mapping has none.
  lead_time_days: model.number().default(7),
  /**
   * σ_L — the STANDARD DEVIATION of delivery duration, in DAYS.
   *
   * Named explicitly because the previous name (`lead_time_variance_days`) said
   * variance, which is days². Safety stock multiplies this term directly, so
   * storing a variance and using it as a standard deviation would inflate the
   * buffer by a square root — a vendor with σ = 3 would buffer as if σ = 9 —
   * and nothing would look wrong (F5.1 spec G-2).
   *
   * Derived from `vendor_lead_time_observation`; null until enough have
   * accumulated, at which point the engine falls back to a pessimistic default
   * and flags `lead_time_unproven`.
   */
  lead_time_stddev_days: model.number().nullable(),

  /** How many observations back the figure above (F5.1 PA-10, minimum 5). */
  lead_time_observation_count: model.number().default(0),

  /**
   * Days this vendor accepts orders, e.g. `["mon","thu"]`. Null means no known
   * calendar, in which case the review period falls back to the run frequency
   * and the suggestion records that the calendar was assumed rather than known.
   */
  order_calendar: model.json().nullable(),

  /** Minimum order VALUE, assessed per basket rather than per line (PA-18). */
  min_order_value: model.bigNumber().nullable(),

  /**
   * 0 suggest · 1 auto-draft · 2 auto-submit (PA-19).
   *
   * Defaults to 0 for every vendor, always. Level 2 is earned from a measured
   * trial (PA-20), never granted at configuration time — an automation that can
   * be switched on by typing a number is one nobody can defend afterwards.
   */
  autonomy_level: model.number().default(0),

  // Performance & Rating
  rating: model.number().nullable(), // 1-5 scale
  total_orders: model.number().default(0),
  total_order_value: model.bigNumber().default(0),
  on_time_delivery_rate: model.number().nullable(), // percentage
  quality_rating: model.number().nullable(), // percentage

  // Risk assessment. Changed only through `POST /admin/vendors/:id/risk`
  // (permission `vendor.set_risk`), never through the general edit — whoever
  // may edit a vendor must not be able to downgrade it past the activation
  // check. Starts `low` until assessed.
  risk_level: model
    .enum(Object.values(VendorRiskLevel))
    .default(VendorRiskLevel.LOW),
  risk_reason: model.text().nullable(),
  risk_assessed_by: model.text().nullable(),
  risk_assessed_at: model.dateTime().nullable(),

  // Audit Fields
  /**
   * Who created the vendor, recorded server-side from the authenticated actor
   * (never the request body). Segregation of duties: the creator may not
   * activate their own vendor. Null for vendors created before this column.
   */
  created_by: model.text().nullable(),
  notes: model.text().nullable(),
  blacklist_reason: model.text().nullable(),
  blacklisted_at: model.dateTime().nullable(),
  metadata: model.json().nullable(),
})

export default Vendor
