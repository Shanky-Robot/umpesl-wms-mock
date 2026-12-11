import { InferTypeOf } from "@medusajs/framework/types"
import PurchaseOrder from "./models/purchase-order"
import PurchaseOrderLineItem from "./models/purchase-order-line-item"
import PurchaseOrderDelivery, {
  QualityCheckStatus,
} from "./models/purchase-order-delivery"
import PurchaseOrderApproval from "./models/purchase-order-approval"
import Contract from "./models/contract"
import StockMovement from "./models/stock-movement"
import Indent from "./models/indent"
import IndentLine from "./models/indent-line"
import Grn from "./models/grn"
import GrnLine from "./models/grn-line"
import ReorderRule from "./models/reorder-rule"

// Inferred types from models
export type PurchaseOrderType = InferTypeOf<typeof PurchaseOrder>
export type PurchaseOrderLineItemType = InferTypeOf<
  typeof PurchaseOrderLineItem
>
export type PurchaseOrderDeliveryType = InferTypeOf<
  typeof PurchaseOrderDelivery
>
export type PurchaseOrderApprovalType = InferTypeOf<
  typeof PurchaseOrderApproval
>
export type ContractType = InferTypeOf<typeof Contract>

// Input types for creating entities
export interface CreatePurchaseOrderInput {
  vendor_id: string
  order_date?: Date
  expected_delivery_date: Date
  currency?: string
  payment_terms?: string
  shipping_address?: Record<string, unknown>
  billing_address?: Record<string, unknown>
  notes?: string
  created_by: string
  contract_id?: string
  /** Where the goods are delivered; receiving books stock into it. */
  location_id?: string
  metadata?: Record<string, unknown>
}

export interface CreateLineItemInput {
  purchase_order_id: string
  part_id?: string
  /** The stock item this line is for; receiving moves quantities of it. */
  inventory_item_id?: string
  description: string
  quantity_ordered: number
  unit_of_measure?: string
  unit_price: number
  expected_delivery_date?: Date
  notes?: string
  metadata?: Record<string, unknown>
}

export interface CreateDeliveryInput {
  purchase_order_id: string
  line_item_id: string
  delivery_date: Date
  quantity_delivered: number
  /** Received but not sellable; never posts to the ledger (F5.1 §3.1). */
  quantity_rejected?: number
  rejection_reason?: string
  batch_no?: string
  expiry_date?: Date
  /** Confidential (SC-2). */
  unit_cost?: number
  received_by: string
  delivery_note_number?: string
  quality_check_status?: (typeof QualityCheckStatus)[keyof typeof QualityCheckStatus]
  quality_check_notes?: string
  notes?: string
  metadata?: Record<string, unknown>
}

export interface CreateContractInput {
  vendor_id: string
  title: string
  description?: string
  start_date: Date
  end_date: Date
  total_value?: number
  currency?: string
  terms_and_conditions?: string
  metadata?: Record<string, unknown>
}

export interface AmendmentInput {
  expected_delivery_date?: Date
  payment_terms?: string
  shipping_address?: Record<string, unknown>
  notes?: string
  line_items?: {
    id?: string
    action: "add" | "update" | "remove"
    data?: Partial<CreateLineItemInput>
  }[]
}

// PO with all related data
export interface PurchaseOrderWithDetails extends PurchaseOrderType {
  line_items?: PurchaseOrderLineItemType[]
  deliveries?: PurchaseOrderDeliveryType[]
  approvals?: PurchaseOrderApprovalType[]
  contract?: ContractType
}

// Event names
export const POM_EVENTS = {
  PO_CREATED: "pom.purchase_order.created",
  PO_SUBMITTED: "pom.purchase_order.submitted",
  PO_APPROVED: "pom.purchase_order.approved",
  PO_REJECTED: "pom.purchase_order.rejected",
  PO_CANCELLED: "pom.purchase_order.cancelled",
  PO_AMENDED: "pom.purchase_order.amended",
  PO_DELIVERED: "pom.purchase_order.delivered",
  PO_PARTIALLY_DELIVERED: "pom.purchase_order.partially_delivered",
  PO_CLOSED: "pom.purchase_order.closed",
  DELIVERY_RECORDED: "pom.delivery.recorded",
  CONTRACT_CREATED: "pom.contract.created",
  CONTRACT_ACTIVATED: "pom.contract.activated",
  CONTRACT_EXPIRED: "pom.contract.expired",
  CONTRACT_TERMINATED: "pom.contract.terminated",
} as const

export type POMEventName = (typeof POM_EVENTS)[keyof typeof POM_EVENTS]

export const POM_EVENTS_QUEUE = "pom-events"

// ── Distribution (F4.1) ──────────────────────────────────────────────────────
// Surfaced here so consumers import the module's vocabulary from one entry
// point; the definitions stay on the models that constrain the columns.

export {
  MovementType,
  type MovementTypeValue,
} from "./models/stock-movement"
export { IndentStatus, type IndentStatusValue } from "./models/indent"
export { IndentLineStatus } from "./models/indent-line"
export { GrnStatus } from "./models/grn"
export { LocationType } from "./models/location-profile"

export type StockMovementType = InferTypeOf<typeof StockMovement>
export type ReorderRuleType = InferTypeOf<typeof ReorderRule>
export type IndentType = InferTypeOf<typeof Indent>
export type IndentLineType = InferTypeOf<typeof IndentLine>
export type GrnType = InferTypeOf<typeof Grn>
export type GrnLineType = InferTypeOf<typeof GrnLine>

// ── Reorder engine (F4.1 §4.1) ───────────────────────────────────────────────
//
// The engine is a pure function, so its input and output are the whole contract
// between it and the rest of the system. Kept here rather than in the engine so
// that routes, tests and a future forecasting model share one definition.

/** The ledger fields consumption averaging needs. */
export interface ConsumingMovement {
  movement_type: string
  quantity: number
  occurred_at: Date | string
}

export interface ConsumptionSummary {
  consumption_rate_per_day: number
  /** How much history actually exists, capped at the window. 0 means none. */
  history_days: number
}

/** Sourcing terms, already resolved to ONE vendor before the engine runs. */
export interface ReorderVendor {
  vendor_id: string
  lead_time_days: number
  min_order_quantity: number
  order_multiple: number
  /** Item-level override; wins over `lead_time_days` when present (FR-6). */
  item_lead_time_days: number | null
}

export interface ReorderRuleTerms {
  min_quantity: number
  max_quantity: number
  /** A quantity withheld from cover, not a duration (§4.1 C-1). */
  safety_stock: number
  /** When set, overrides the cover calculation entirely (§4.1 C-3). */
  reorder_point: number | null
  review_period_days: number
  consumption_window_days: number
}

export interface ReorderInput {
  inventory_item_id: string
  location_id: string
  stocked_quantity: number
  reserved_quantity: number
  incoming_quantity: number
  consumption_rate_per_day: number
  history_days: number
  rule: ReorderRuleTerms
  /** Null when nothing can be sourced — reported, not skipped (EC-4). */
  vendor: ReorderVendor | null
}

export type ReorderStatus =
  | "ok"
  | "insufficient_history"
  | "no_demand"
  | "no_vendor"

export interface ReorderSuggestion {
  inventory_item_id: string
  location_id: string

  // Every term behind the decision — a buyer will not act on a number they
  // cannot interrogate (FR-28).
  available: number
  on_order: number
  safety_stock: number
  effective_stock: number
  consumption_rate_per_day: number
  history_days: number
  max_quantity: number
  days_of_cover: number | null
  lead_time_days: number | null
  lead_time_source: "vendor_item" | "vendor_default" | null

  vendor_id: string | null
  decision_basis: "reorder_point" | "days_of_cover"
  status: ReorderStatus
  should_order: boolean
  /** Null only when nothing can be sourced. */
  suggested_quantity: number | null
  quantity_raised_to_minimum: boolean
}
