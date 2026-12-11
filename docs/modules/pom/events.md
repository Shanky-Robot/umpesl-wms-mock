# POM Events

This document describes all events emitted by the Purchase Order Management (POM) module.

## Overview

Events are emitted for significant state changes in the POM module. Other modules can subscribe to these events to react to changes, maintain consistency, or trigger workflows.

## Event Constants

All event names are defined in `src/modules/pom/types.ts`:

```typescript
export const POM_EVENTS = {
  // Purchase Order Events
  PO_CREATED: "pom.purchase_order.created",
  PO_SUBMITTED: "pom.purchase_order.submitted",
  PO_APPROVED: "pom.purchase_order.approved",
  PO_REJECTED: "pom.purchase_order.rejected",
  PO_CANCELLED: "pom.purchase_order.cancelled",
  PO_AMENDED: "pom.purchase_order.amended",
  PO_DELIVERED: "pom.purchase_order.delivered",
  PO_PARTIALLY_DELIVERED: "pom.purchase_order.partially_delivered",
  PO_CLOSED: "pom.purchase_order.closed",

  // Delivery Events
  DELIVERY_RECORDED: "pom.delivery.recorded",

  // Contract Events
  CONTRACT_CREATED: "pom.contract.created",
  CONTRACT_ACTIVATED: "pom.contract.activated",
  CONTRACT_EXPIRED: "pom.contract.expired",
  CONTRACT_TERMINATED: "pom.contract.terminated",
}
```

---

## Purchase Order Events

### pom.purchase_order.created

Emitted when a new purchase order is created.

**Trigger:** `createPurchaseOrderWorkflow`

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number (e.g., "PO-2025-0001")
  vendor_id: string       // Vendor ID
  created_by: string      // User ID who created
  total_amount: number    // Total PO amount
}
```

**Potential Subscribers:**

- D&R Module: Update dashboard metrics
- Notification Service: Notify relevant stakeholders

---

### pom.purchase_order.submitted

Emitted when a PO is submitted for approval.

**Trigger:** `submitPOForApprovalWorkflow`

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
  created_by: string      // User ID who created
  total_amount: number    // Total PO amount
}
```

**Potential Subscribers:**

- Notification Service: Notify approvers
- Email Integration: Send approval request emails

---

### pom.purchase_order.approved

Emitted when a PO is approved.

**Trigger:** `approvePOWorkflow` with decision = "approved"

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
  approver_id: string     // User ID who approved
  decision: "approved"    // Decision
  total_amount: number    // Total PO amount
}
```

**Potential Subscribers:**

- SCM Module: Initiate procurement process
- SRM Module: Update vendor order history
- Notification Service: Notify requester and vendor
- D&R Module: Update approval metrics

---

### pom.purchase_order.rejected

Emitted when a PO is rejected.

**Trigger:** `approvePOWorkflow` with decision = "rejected"

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
  approver_id: string     // User ID who rejected
  decision: "rejected"    // Decision
  total_amount: number    // Total PO amount
}
```

**Potential Subscribers:**

- Notification Service: Notify requester with rejection reason
- D&R Module: Update rejection metrics

---

### pom.purchase_order.cancelled

Emitted when a PO is cancelled.

**Trigger:** `cancelPOWorkflow`

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
  reason: string          // Cancellation reason
  cancelled_by: string    // User ID who cancelled
  cancelled_at: Date      // Cancellation timestamp
}
```

**Potential Subscribers:**

- SRM Module: Update vendor records
- SCM Module: Cancel related logistics
- Notification Service: Notify all stakeholders
- D&R Module: Update cancellation metrics

---

### pom.purchase_order.delivered

Emitted when a PO is fully delivered.

**Trigger:** `recordDeliveryWorkflow` when all items are received

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
}
```

**Potential Subscribers:**

- IR Module: Initiate invoice reconciliation
- SRM Module: Update vendor delivery performance
- QA/QC Module: Finalize quality checks
- ACC Module: Prepare for payment processing

---

### pom.purchase_order.partially_delivered

Emitted when some items in a PO are delivered.

**Trigger:** `recordDeliveryWorkflow` when some (not all) items are received

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
}
```

**Potential Subscribers:**

- D&R Module: Update delivery progress
- SCM Module: Track partial fulfillment

---

### pom.purchase_order.closed

Emitted when a PO is closed after completion.

**Trigger:** Manual close action (not yet implemented)

**Payload:**

```typescript
{
  id: string              // PO ID
  po_number: string       // PO number
  vendor_id: string       // Vendor ID
  closed_by: string       // User ID who closed
  closed_at: Date         // Close timestamp
}
```

**Potential Subscribers:**

- D&R Module: Archive completed PO data
- ACC Module: Finalize accounting entries

---

## Delivery Events

### pom.delivery.recorded

Emitted when a delivery is recorded.

**Trigger:** `recordDeliveryWorkflow`

**Payload:**

```typescript
{
  delivery_id: string         // Delivery record ID
  purchase_order_id: string   // Parent PO ID
  po_number: string           // PO number
  quantity_delivered: number  // Quantity in this delivery
  received_by: string         // User ID who received
}
```

**Potential Subscribers:**

- QA/QC Module: Initiate quality check
- Inventory Module: Update stock levels
- D&R Module: Update delivery metrics

---

## Contract Events

### pom.contract.created

Emitted when a new contract is created.

**Trigger:** POST `/admin/contracts`

**Payload:**

```typescript
{
  id: string              // Contract ID
  contract_number: string // Contract number (e.g., "CON-2025-0001")
  vendor_id: string       // Vendor ID
  title: string           // Contract title
}
```

**Potential Subscribers:**

- SRM Module: Link contract to vendor profile
- D&R Module: Update contract metrics

---

### pom.contract.activated

Emitted when a contract is activated.

**Trigger:** PUT `/admin/contracts/:id` with status = "active"

**Payload:**

```typescript
{
  id: string              // Contract ID
  contract_number: string // Contract number
  vendor_id: string       // Vendor ID
}
```

**Potential Subscribers:**

- SRM Module: Update vendor contract status
- Notification Service: Notify stakeholders

---

### pom.contract.expired

Emitted when a contract expires.

**Trigger:** Scheduled job (not yet implemented)

**Payload:**

```typescript
{
  id: string              // Contract ID
  contract_number: string // Contract number
  vendor_id: string       // Vendor ID
  expired_at: Date        // Expiration date
}
```

**Potential Subscribers:**

- Notification Service: Alert for renewal
- SRM Module: Update vendor status

---

### pom.contract.terminated

Emitted when a contract is terminated early.

**Trigger:** PUT `/admin/contracts/:id` with status = "terminated"

**Payload:**

```typescript
{
  id: string              // Contract ID
  contract_number: string // Contract number
  vendor_id: string       // Vendor ID
}
```

**Potential Subscribers:**

- SRM Module: Update vendor records
- Notification Service: Notify all parties
- D&R Module: Update contract metrics

---

## Subscribing to Events

### Creating a Subscriber

```typescript
// src/subscribers/pom-purchase-order.ts
import { SubscriberConfig, SubscriberArgs } from "@medusajs/framework"
import { POM_EVENTS } from "../modules/pom/types"

export default async function pomEventHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const { data } = event

  // Handle the event
  console.log(`PO ${data.id} was created`)

  // Access other services
  const notificationService = container.resolve("notificationService")
  await notificationService.send({
    to: "approvers",
    template: "po_created",
    data: data,
  })
}

export const config: SubscriberConfig = {
  event: POM_EVENTS.PO_CREATED,
}
```

### Registering Subscriber

Place the file in `src/subscribers/` and MedusaJS will automatically register it.

---

## Best Practices

1. **Event Naming**: All POM events follow the pattern `pom.<entity>.<action>`
2. **Payload Consistency**: Include IDs and key identifiers in all payloads
3. **Idempotency**: Subscribers should be idempotent to handle potential replays
4. **Error Handling**: Subscribers should not throw errors that block the main workflow
5. **Async Processing**: Use async processing for long-running subscriber tasks
