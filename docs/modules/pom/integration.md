# POM Integration

This document describes how the Purchase Order Management (POM) module integrates with other modules in Cortex.

## Module Dependency Diagram

```
                    ┌─────────────────┐
                    │   UAM Module    │
                    │ (Authorization) │
                    └────────┬────────┘
                             │
                             ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   SRM Module    │───►│   POM Module    │◄───│   PIM Module    │
│    (Vendors)    │    │ (Purchase Orders)│    │    (Parts)      │
└─────────────────┘    └────────┬────────┘    └─────────────────┘
                                │
              ┌─────────────────┼─────────────────┐
              │                 │                 │
              ▼                 ▼                 ▼
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   IR Module     │    │  QA/QC Module   │    │   SCM Module    │
│   (Invoices)    │    │    (Quality)    │    │  (Supply Chain) │
└────────┬────────┘    └─────────────────┘    └─────────────────┘
         │
         ▼
┌─────────────────┐
│   ACC Module    │
│  (Accounting)   │
└─────────────────┘
```

---

## Upstream Dependencies

### SRM Module (Supplier Relationship Management)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **Vendor Reference**
   - PO `vendor_id` references vendor from SRM
   - Contract `vendor_id` references vendor from SRM

2. **Module Link**
   ```typescript
   // Future link definition
   defineLink(
     { linkable: POM_MODULE, field: "purchase_order" },
     { linkable: SRM_MODULE, field: "vendor" }
   )
   ```

3. **Queries**
   ```typescript
   // Query PO with vendor details
   const { data } = await query.graph({
     entity: "purchase_order",
     fields: ["*", "vendor.name", "vendor.contact_email"],
   })
   ```

4. **Validations**
   - Verify vendor exists before creating PO
   - Check vendor is active/approved
   - Validate vendor has required certifications

---

### PIM Module (Parts Information Management)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **Part Reference**
   - LineItem `part_id` references part from PIM

2. **Module Link**
   ```typescript
   // Future link definition
   defineLink(
     { linkable: POM_MODULE, field: "purchase_order_line_item" },
     { linkable: PIM_MODULE, field: "part" }
   )
   ```

3. **Queries**
   ```typescript
   // Query line items with part details
   const { data } = await query.graph({
     entity: "purchase_order_line_item",
     fields: ["*", "part.name", "part.specifications", "part.nsn"],
   })
   ```

4. **Validations**
   - Verify part exists and is active
   - Get part specifications for PO
   - Check part availability

---

### UAM Module (User Access Management)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **User References**
   - `created_by` - User who created PO
   - `approved_by` - User who approved PO
   - `approver_id` - Assigned approvers
   - `received_by` - User who received delivery

2. **Authorization**
   - Cerbos policies check user roles and attributes
   - UAM provides user context for authorization

3. **Approval Workflow**
   - Determine approvers based on amount thresholds
   - Route approvals to appropriate users

---

## Downstream Consumers

### IR Module (Invoice Reconciliation)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **3-Way Matching**
   - Match invoice against PO and delivery records
   - Verify quantities and prices

2. **Module Link**
   ```typescript
   // Future link definition
   defineLink(
     { linkable: POM_MODULE, field: "purchase_order" },
     { linkable: IR_MODULE, field: "invoice" }
   )
   ```

3. **Events Consumed**
   - `pom.purchase_order.approved` - PO ready for invoicing
   - `pom.purchase_order.delivered` - Deliveries complete
   - `pom.delivery.recorded` - Delivery for matching

4. **Data Access**
   ```typescript
   // IR module querying PO data
   const po = await pomService.getPOWithDetails(poId)
   // Compare with invoice data
   ```

---

### QA/QC Module (Quality Assurance & Control)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **Quality Checks on Delivery**
   - PO delivery includes `quality_check_status`
   - QA/QC module updates quality status

2. **Events Consumed**
   - `pom.delivery.recorded` - Trigger quality inspection

3. **Events Emitted (by QA/QC)**
   - `qaqc.inspection.completed` - Update delivery status
   - `qaqc.inspection.failed` - Handle rejection

4. **Data Flow**
   ```typescript
   // QA/QC subscriber
   async function handleDelivery({ data }) {
     // Create inspection record
     await qaqcService.createInspection({
       delivery_id: data.delivery_id,
       purchase_order_id: data.purchase_order_id,
     })
   }
   ```

---

### SCM Module (Supply Chain & Logistics)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **Procurement Trigger**
   - Approved POs trigger procurement process

2. **Delivery Coordination**
   - Track shipments against PO deliveries

3. **Events Consumed**
   - `pom.purchase_order.approved` - Start procurement
   - `pom.purchase_order.cancelled` - Cancel orders

---

### ACC Module (Accounting)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **Payment Processing**
   - Approved and delivered POs trigger payment

2. **Cost Allocation**
   - PO amounts allocated to cost centers

3. **Events Consumed**
   - `pom.purchase_order.delivered` - Create payable
   - `pom.purchase_order.closed` - Finalize accounting

---

### D&R Module (Dashboard & Reporting)

**Status:** Planned (not yet implemented)

**Integration Points:**

1. **KPI Metrics**
   - PO cycle time
   - Approval duration
   - Delivery performance
   - Vendor performance

2. **Events Consumed**
   - All POM events for real-time dashboards

3. **Data Aggregation**
   ```typescript
   // D&R querying POM data
   const metrics = await pomService.listPurchaseOrders({
     filters: { status: "delivered" },
   })
   // Calculate metrics
   ```

---

## Integration Patterns

### Event-Driven Integration

Most module integrations use events for loose coupling:

```typescript
// Subscriber in consuming module
export default async function handlePOApproved({
  event,
  container,
}: SubscriberArgs<POApprovedPayload>) {
  const { data } = event

  // React to PO approval
  const myService = container.resolve("myModule")
  await myService.handleNewPO(data.id)
}

export const config: SubscriberConfig = {
  event: POM_EVENTS.PO_APPROVED,
}
```

### Module Links (Query-Based)

For data retrieval across modules:

```typescript
// Query across linked modules
const { data } = await query.graph({
  entity: "purchase_order",
  fields: [
    "*",
    "vendor.*",          // From SRM
    "line_items.part.*", // From PIM
    "invoices.*",        // From IR
  ],
})
```

### Direct Service Calls

For synchronous operations:

```typescript
// Another module calling POM service
const pomService = container.resolve(POM_MODULE)
const po = await pomService.retrievePurchaseOrder(poId)
```

---

## Integration Checklist

### When SRM Module is Implemented

- [ ] Enable `purchaseOrderVendorLink` in `src/links/pom-links.ts`
- [ ] Enable `contractVendorLink` in `src/links/pom-links.ts`
- [ ] Add vendor validation in `createPurchaseOrderWorkflow`
- [ ] Update API routes to validate vendor existence

### When PIM Module is Implemented

- [ ] Enable `lineItemPartLink` in `src/links/pom-links.ts`
- [ ] Add part validation in `createPurchaseOrderWorkflow`
- [ ] Update API routes to validate part existence

### When IR Module is Implemented

- [ ] Enable `purchaseOrderInvoiceLink` in `src/links/pom-links.ts`
- [ ] Create subscriber for invoice matching events
- [ ] Add invoice reference to PO response

### When QA/QC Module is Implemented

- [ ] Create subscriber for quality check completion
- [ ] Update delivery status based on QC results
- [ ] Add quality requirements to PO

### When UAM Module is Implemented

- [ ] Enable Cerbos authorization in API routes
- [ ] Add user context to all requests
- [ ] Implement approval routing based on user roles

---

## API Integration Examples

### Webhook Pattern (External Systems)

```typescript
// Notify external ERP
export async function notifyERP({ event }) {
  const { data } = event

  await fetch("https://erp.example.com/api/purchase-orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      po_number: data.po_number,
      vendor_id: data.vendor_id,
      amount: data.total_amount,
    }),
  })
}
```

### Batch Processing

```typescript
// Nightly job to sync with external system
export async function syncPurchaseOrders({ container }) {
  const pomService = container.resolve(POM_MODULE)

  const pos = await pomService.listPurchaseOrders({
    filters: {
      status: "approved",
      synced: false,
    },
  })

  for (const po of pos) {
    await externalSync(po)
    await pomService.updatePurchaseOrders({
      selector: { id: po.id },
      data: { metadata: { synced: true } },
    })
  }
}
```
