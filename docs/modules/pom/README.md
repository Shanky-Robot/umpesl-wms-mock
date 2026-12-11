# Purchase Order Management (POM) Module

## Overview

The POM module handles the complete lifecycle of purchase orders in Cortex. It provides comprehensive functionality for creating, approving, tracking, and managing purchase orders for naval/defense procurement operations.

## Key Features

- **Purchase Order Creation & Management** - Create POs with line items, quantities, and pricing
- **Multi-level Approval Workflow** - Submit POs for approval with configurable approval levels
- **Delivery Tracking** - Track deliveries with partial delivery support
- **Contract Management** - Link POs to vendor contracts
- **Amendment & Version Tracking** - Create PO amendments with full version history
- **Quality Check Integration** - Track quality check status on deliveries

## Quick Start

### Creating a Purchase Order

```typescript
// POST /admin/purchase-orders
const response = await fetch("/admin/purchase-orders", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    vendor_id: "vendor_123",
    expected_delivery_date: "2025-03-01T00:00:00Z",
    payment_terms: "NET30",
    line_items: [
      {
        description: "Spare Part A",
        quantity_ordered: 10,
        unit_price: 100.0,
      },
    ],
  }),
});

const { purchase_order } = await response.json();
// purchase_order.po_number => "PO-2025-0001"
```

### Submitting for Approval

```typescript
// POST /admin/purchase-orders/:id/submit
await fetch(`/admin/purchase-orders/${po.id}/submit`, {
  method: "POST",
});
```

### Approving a PO

```typescript
// POST /admin/purchase-orders/:id/approve
await fetch(`/admin/purchase-orders/${po.id}/approve`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    comments: "Approved for procurement",
  }),
});
```

### Recording Delivery

```typescript
// POST /admin/purchase-orders/:id/deliveries
await fetch(`/admin/purchase-orders/${po.id}/deliveries`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    line_item_id: "line_item_123",
    delivery_date: "2025-02-15T00:00:00Z",
    quantity_delivered: 5,
    delivery_note_number: "DN-001",
  }),
});
```

## Data Models

| Model | Description |
|-------|-------------|
| [PurchaseOrder](./data-models.md#purchaseorder) | Main PO record with header information |
| [PurchaseOrderLineItem](./data-models.md#purchaseorderlineitem) | Individual items in a PO |
| [PurchaseOrderDelivery](./data-models.md#purchaseorderdelivery) | Delivery records for tracking receipts |
| [PurchaseOrderApproval](./data-models.md#purchaseorderapproval) | Approval workflow tracking |
| [Contract](./data-models.md#contract) | Vendor contracts linked to POs |

## API Endpoints Summary

| Endpoint | Description |
|----------|-------------|
| `GET /admin/purchase-orders` | List all POs |
| `POST /admin/purchase-orders` | Create new PO |
| `GET /admin/purchase-orders/:id` | Get PO details |
| `POST /admin/purchase-orders/:id/submit` | Submit for approval |
| `POST /admin/purchase-orders/:id/approve` | Approve PO |
| `POST /admin/purchase-orders/:id/reject` | Reject PO |
| `POST /admin/purchase-orders/:id/cancel` | Cancel PO |

See [API Reference](./api-reference.md) for complete documentation.

## Workflows Summary

| Workflow | Description |
|----------|-------------|
| [createPurchaseOrderWorkflow](./workflows.md#1-create-purchase-order-workflow) | Create PO with line items |
| [submitPOForApprovalWorkflow](./workflows.md#2-submit-po-for-approval-workflow) | Submit for approval |
| [approvePOWorkflow](./workflows.md#3-approve-po-workflow) | Approve/reject PO |
| [recordDeliveryWorkflow](./workflows.md#4-record-delivery-workflow) | Record delivery |
| [cancelPOWorkflow](./workflows.md#5-cancel-po-workflow) | Cancel PO |

See [Workflows](./workflows.md) for detailed diagrams and step descriptions.

## Dependencies

### Depends On (Future)
- **SRM Module**: Vendor information and vendor master data
- **PIM Module**: Parts/Items catalog and specifications

### Used By (Future)
- **IR Module**: Invoice reconciliation with 3-way matching
- **QA/QC Module**: Quality checks on deliveries
- **ACC Module**: Accounting and payment processing
- **D&R Module**: Dashboard and reporting metrics

## Events

The POM module emits events for significant state changes:

- `pom.purchase_order.created`
- `pom.purchase_order.submitted`
- `pom.purchase_order.approved`
- `pom.purchase_order.rejected`
- `pom.purchase_order.cancelled`
- `pom.delivery.recorded`
- `pom.contract.created`
- `pom.contract.activated`

See [Events](./events.md) for complete event documentation.

## Authorization

Authorization is handled via Cerbos policies. See [Authorization](./authorization.md) for:
- Resource policies for purchase_order and contract
- Derived roles (po_owner, po_approver, etc.)
- Permission matrix by role

## Directory Structure

```
src/modules/pom/
├── models/
│   ├── purchase-order.ts
│   ├── purchase-order-line-item.ts
│   ├── purchase-order-delivery.ts
│   ├── purchase-order-approval.ts
│   ├── contract.ts
│   └── index.ts
├── service.ts
├── types.ts
└── index.ts

src/workflows/pom/
├── create-purchase-order.ts
├── submit-po-for-approval.ts
├── approve-po.ts
├── record-delivery.ts
├── cancel-po.ts
└── index.ts

src/api/admin/purchase-orders/
├── route.ts
├── [id]/
│   ├── route.ts
│   ├── submit/route.ts
│   ├── approve/route.ts
│   ├── reject/route.ts
│   ├── cancel/route.ts
│   ├── line-items/route.ts
│   ├── line-items/[itemId]/route.ts
│   ├── deliveries/route.ts
│   └── approvals/route.ts

src/api/admin/contracts/
├── route.ts
├── [id]/
│   ├── route.ts
│   └── purchase-orders/route.ts

cerbos/policies/
├── resource_policies/
│   ├── purchase_order.yaml
│   └── contract.yaml
└── derived_roles/
    └── pom_roles.yaml
```

## Configuration

The POM module is registered in `medusa-config.ts`:

```typescript
module.exports = defineConfig({
  // ... other config
  modules: [
    {
      resolve: "./src/modules/pom",
    },
  ],
})
```

## Getting Started

1. **Run migrations** to create database tables:
   ```bash
   npx medusa db:generate pom
   npx medusa db:migrate
   ```

2. **Start the development server**:
   ```bash
   npm run dev
   ```

3. **Test the API** using the purchase orders endpoint:
   ```bash
   curl http://localhost:9000/admin/purchase-orders
   ```

## Related Documentation

- [Data Models](./data-models.md)
- [API Reference](./api-reference.md)
- [Workflows](./workflows.md)
- [Authorization](./authorization.md)
- [Events](./events.md)
- [Integration](./integration.md)
- [Examples](./examples.md)
