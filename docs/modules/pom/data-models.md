# POM Data Models

This document describes all data models in the Purchase Order Management (POM) module.

## PurchaseOrder

The main purchase order entity containing header information.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Auto | Primary key (UUID) |
| `po_number` | string | Auto | Unique PO number (format: PO-YYYY-NNNN) |
| `vendor_id` | string | Yes | Reference to vendor (SRM module) |
| `status` | enum | Yes | Current status of the PO |
| `order_date` | datetime | Yes | Date the PO was created |
| `expected_delivery_date` | datetime | Yes | Expected delivery date |
| `actual_delivery_date` | datetime | No | Actual delivery date (set when fully delivered) |
| `total_amount` | decimal | Yes | Total amount (calculated from line items) |
| `currency` | string | Yes | Currency code (default: INR) |
| `payment_terms` | string | No | Payment terms (e.g., NET30, NET60) |
| `shipping_address` | json | No | Shipping address details |
| `billing_address` | json | No | Billing address details |
| `notes` | text | No | Additional notes |
| `created_by` | string | Yes | User ID who created the PO |
| `approved_by` | string | No | User ID who approved the PO |
| `approved_at` | datetime | No | Approval timestamp |
| `cancelled_at` | datetime | No | Cancellation timestamp |
| `cancellation_reason` | text | No | Reason for cancellation |
| `version` | integer | Yes | Version number (for amendments) |
| `parent_po_id` | string | No | Reference to parent PO (for amendments) |
| `contract_id` | string | No | Reference to linked contract |
| `metadata` | json | No | Custom metadata |
| `created_at` | datetime | Auto | Creation timestamp |
| `updated_at` | datetime | Auto | Last update timestamp |
| `deleted_at` | datetime | No | Soft delete timestamp |

### Status Values

| Status | Description |
|--------|-------------|
| `draft` | Initial state, PO can be edited |
| `submitted` | PO submitted for approval |
| `approved` | PO approved, ready for fulfillment |
| `in_progress` | Deliveries have started |
| `partially_delivered` | Some items delivered |
| `delivered` | All items delivered |
| `closed` | PO closed and completed |
| `cancelled` | PO cancelled |

### Relationships

- Has many `PurchaseOrderLineItem`
- Has many `PurchaseOrderDelivery`
- Has many `PurchaseOrderApproval`
- Belongs to `Contract` (optional)

---

## PurchaseOrderLineItem

Individual line items within a purchase order.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Auto | Primary key (UUID) |
| `purchase_order_id` | string | Yes | Reference to parent PO |
| `part_id` | string | No | Reference to part (PIM module) |
| `description` | string | Yes | Item description |
| `quantity_ordered` | integer | Yes | Quantity ordered |
| `quantity_received` | integer | Yes | Quantity received so far |
| `unit_of_measure` | string | Yes | Unit of measure (default: EA) |
| `unit_price` | decimal | Yes | Price per unit |
| `total_price` | decimal | Yes | Total price (quantity × unit price) |
| `expected_delivery_date` | datetime | No | Expected delivery for this item |
| `actual_delivery_date` | datetime | No | Actual delivery date |
| `status` | enum | Yes | Line item status |
| `notes` | text | No | Additional notes |
| `metadata` | json | No | Custom metadata |
| `created_at` | datetime | Auto | Creation timestamp |
| `updated_at` | datetime | Auto | Last update timestamp |
| `deleted_at` | datetime | No | Soft delete timestamp |

### Status Values

| Status | Description |
|--------|-------------|
| `pending` | Awaiting delivery |
| `partially_received` | Some quantity received |
| `received` | Full quantity received |
| `cancelled` | Line item cancelled |

### Relationships

- Belongs to `PurchaseOrder`
- Has many `PurchaseOrderDelivery`

---

## PurchaseOrderDelivery

Delivery records for tracking item receipts.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Auto | Primary key (UUID) |
| `purchase_order_id` | string | Yes | Reference to parent PO |
| `line_item_id` | string | Yes | Reference to line item |
| `delivery_date` | datetime | Yes | Date of delivery |
| `quantity_delivered` | integer | Yes | Quantity delivered |
| `received_by` | string | Yes | User ID who received |
| `delivery_note_number` | string | No | Delivery note reference |
| `quality_check_status` | enum | Yes | QC status |
| `quality_check_notes` | text | No | QC notes |
| `notes` | text | No | Additional notes |
| `metadata` | json | No | Custom metadata |
| `created_at` | datetime | Auto | Creation timestamp |
| `updated_at` | datetime | Auto | Last update timestamp |

### Quality Check Status Values

| Status | Description |
|--------|-------------|
| `pending` | QC not yet performed |
| `passed` | QC passed |
| `failed` | QC failed |
| `waived` | QC waived |

### Relationships

- Belongs to `PurchaseOrder`
- Belongs to `PurchaseOrderLineItem`

---

## PurchaseOrderApproval

Approval workflow records.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Auto | Primary key (UUID) |
| `purchase_order_id` | string | Yes | Reference to parent PO |
| `approver_id` | string | Yes | User ID of approver |
| `approval_level` | integer | Yes | Level in approval hierarchy |
| `status` | enum | Yes | Approval status |
| `comments` | text | No | Approval/rejection comments |
| `approved_at` | datetime | No | Approval timestamp |
| `created_at` | datetime | Auto | Creation timestamp |
| `updated_at` | datetime | Auto | Last update timestamp |

### Status Values

| Status | Description |
|--------|-------------|
| `pending` | Awaiting decision |
| `approved` | Approved |
| `rejected` | Rejected |

### Relationships

- Belongs to `PurchaseOrder`

---

## Contract

Vendor contracts that can be linked to purchase orders.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Auto | Primary key (UUID) |
| `contract_number` | string | Auto | Unique contract number (format: CON-YYYY-NNNN) |
| `vendor_id` | string | Yes | Reference to vendor (SRM module) |
| `title` | string | Yes | Contract title |
| `description` | text | No | Contract description |
| `start_date` | datetime | Yes | Contract start date |
| `end_date` | datetime | Yes | Contract end date |
| `total_value` | decimal | Yes | Total contract value |
| `currency` | string | Yes | Currency code (default: INR) |
| `status` | enum | Yes | Contract status |
| `terms_and_conditions` | text | No | Contract T&C |
| `metadata` | json | No | Custom metadata |
| `created_at` | datetime | Auto | Creation timestamp |
| `updated_at` | datetime | Auto | Last update timestamp |
| `deleted_at` | datetime | No | Soft delete timestamp |

### Status Values

| Status | Description |
|--------|-------------|
| `draft` | Contract being prepared |
| `active` | Contract is active |
| `expired` | Contract has expired |
| `terminated` | Contract terminated early |

### Relationships

- Has many `PurchaseOrder` (via contract_id)

---

## Entity Relationship Diagram

```
┌─────────────────────┐
│      Contract       │
├─────────────────────┤
│ id                  │
│ contract_number     │
│ vendor_id           │
│ title               │
│ status              │
│ start_date          │
│ end_date            │
│ total_value         │
└─────────┬───────────┘
          │
          │ 1:N
          ▼
┌─────────────────────┐       ┌─────────────────────┐
│   PurchaseOrder     │       │ PurchaseOrderApproval│
├─────────────────────┤       ├─────────────────────┤
│ id                  │ 1:N   │ id                  │
│ po_number           │◄─────►│ purchase_order_id   │
│ vendor_id           │       │ approver_id         │
│ contract_id         │       │ approval_level      │
│ status              │       │ status              │
│ total_amount        │       │ comments            │
│ order_date          │       └─────────────────────┘
│ expected_delivery   │
│ created_by          │
└─────────┬───────────┘
          │
          │ 1:N
          ▼
┌─────────────────────┐       ┌─────────────────────┐
│PurchaseOrderLineItem│       │PurchaseOrderDelivery │
├─────────────────────┤       ├─────────────────────┤
│ id                  │ 1:N   │ id                  │
│ purchase_order_id   │◄─────►│ purchase_order_id   │
│ part_id             │       │ line_item_id        │
│ description         │       │ delivery_date       │
│ quantity_ordered    │       │ quantity_delivered  │
│ quantity_received   │       │ received_by         │
│ unit_price          │       │ quality_check_status│
│ total_price         │       └─────────────────────┘
│ status              │
└─────────────────────┘
```
