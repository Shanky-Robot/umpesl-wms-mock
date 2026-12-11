# POM Workflows

This document describes all workflows in the Purchase Order Management (POM) module with detailed flow diagrams.

## 1. Create Purchase Order Workflow

Creates a new purchase order with line items.

### Flow Diagram

```mermaid
flowchart TD
    A[Start: Create PO Request] --> B[Validate Input Data]
    B --> C{Input Valid?}
    C -->|No| D[Return Validation Error]
    C -->|Yes| E[Generate PO Number]
    E --> F[Create PO Header]
    F --> G[Create Line Items]
    G --> H[Calculate Totals]
    H --> I[Emit PO Created Event]
    I --> J[Return Success]

    D --> K[End]
    J --> K

    subgraph Compensation
        F -.->|Rollback| F1[Delete PO Header]
        G -.->|Rollback| G1[Delete Line Items]
    end
```

### Steps Detail

| Step | Name | Description | Compensation |
|------|------|-------------|--------------|
| 1 | Validate Input | Check required fields and data types | None |
| 2 | Generate PO Number | Create unique PO number (PO-YYYY-NNNN) | None |
| 3 | Create PO Header | Insert purchase order record | Delete PO |
| 4 | Create Line Items | Insert all line items | Delete line items |
| 5 | Calculate Totals | Sum line item totals | None |
| 6 | Emit Event | Emit `pom.purchase_order.created` | None |

### Input

```typescript
interface CreatePurchaseOrderInput {
  purchase_order: {
    vendor_id: string
    expected_delivery_date: Date
    order_date?: Date
    currency?: string
    payment_terms?: string
    shipping_address?: object
    billing_address?: object
    notes?: string
    created_by: string
    contract_id?: string
    metadata?: object
  }
  line_items: {
    part_id?: string
    description: string
    quantity_ordered: number
    unit_of_measure?: string
    unit_price: number
    expected_delivery_date?: Date
    notes?: string
    metadata?: object
  }[]
}
```

### Output

```typescript
interface CreatePurchaseOrderOutput {
  purchase_order: PurchaseOrder
  line_items: PurchaseOrderLineItem[]
}
```

---

## 2. Submit PO for Approval Workflow

Submits a draft purchase order for approval.

### Flow Diagram

```mermaid
flowchart TD
    A[Start: Submit PO] --> B[Validate PO Exists]
    B --> C{PO Status = Draft?}
    C -->|No| D[Return Status Error]
    C -->|Yes| E{Is Submitter Owner?}
    E -->|No| F[Return Auth Error]
    E -->|Yes| G[Check Line Items Exist]
    G --> H{Has Line Items?}
    H -->|No| I[Return Validation Error]
    H -->|Yes| J[Check Total Amount > 0]
    J --> K{Valid Amount?}
    K -->|No| L[Return Amount Error]
    K -->|Yes| M[Create Approval Request]
    M --> N[Update PO Status to Submitted]
    N --> O[Emit PO Submitted Event]
    O --> P[Return Success]

    D --> Q[End]
    F --> Q
    I --> Q
    L --> Q
    P --> Q

    subgraph Compensation
        M -.->|Rollback| M1[Delete Approval Request]
        N -.->|Rollback| N1[Revert PO Status]
    end
```

### Steps Detail

| Step | Name | Description | Compensation |
|------|------|-------------|--------------|
| 1 | Validate PO | Check PO exists and is in draft status | None |
| 2 | Check Submitter | Verify submitter is the PO owner | None |
| 3 | Check Line Items | Verify PO has at least one line item | None |
| 4 | Check Amount | Verify total amount is greater than zero | None |
| 5 | Create Approval | Create pending approval request | Delete approval |
| 6 | Update Status | Change PO status to 'submitted' | Revert to 'draft' |
| 7 | Emit Event | Emit `pom.purchase_order.submitted` | None |

---

## 3. Approve PO Workflow

Processes approval or rejection of a submitted purchase order.

### Flow Diagram

```mermaid
flowchart TD
    A[Start: Approve/Reject PO] --> B[Validate PO Exists]
    B --> C{PO Status = Submitted?}
    C -->|No| D[Return Status Error]
    C -->|Yes| E[Find Pending Approval]
    E --> F{Approval Found?}
    F -->|No| G[Return No Approval Error]
    F -->|Yes| H[Update Approval Record]
    H --> I{Decision = Approved?}
    I -->|Yes| J[Update PO Status to Approved]
    I -->|No| K[Update PO Status to Draft]
    J --> L[Set approved_by and approved_at]
    K --> M[Continue]
    L --> M
    M --> N[Emit Approval Event]
    N --> O[Return Success]

    D --> P[End]
    G --> P
    O --> P

    subgraph Compensation
        H -.->|Rollback| H1[Revert Approval Record]
        J -.->|Rollback| J1[Revert PO Status]
        K -.->|Rollback| K1[Revert PO Status]
    end
```

### Steps Detail

| Step | Name | Description | Compensation |
|------|------|-------------|--------------|
| 1 | Validate PO | Check PO exists and is submitted | None |
| 2 | Find Approval | Find pending approval for PO | None |
| 3 | Update Approval | Record approval decision | Revert approval |
| 4 | Update PO Status | Change to 'approved' or 'draft' | Revert status |
| 5 | Emit Event | Emit `pom.purchase_order.approved` or `rejected` | None |

---

## 4. Record Delivery Workflow

Records a delivery for a purchase order line item.

### Flow Diagram

```mermaid
flowchart TD
    A[Start: Record Delivery] --> B[Validate PO Exists]
    B --> C{PO Status Valid?}
    C -->|No| D[Return Status Error]
    C -->|Yes| E[Validate Line Item]
    E --> F{Line Item Exists?}
    F -->|No| G[Return Not Found Error]
    F -->|Yes| H{Item Not Cancelled?}
    H -->|No| I[Return Cancelled Error]
    H -->|Yes| J[Validate Quantity]
    J --> K{Quantity Valid?}
    K -->|No| L[Return Quantity Error]
    K -->|Yes| M[Create Delivery Record]
    M --> N[Update Line Item Quantity]
    N --> O[Check All Items Status]
    O --> P[Update PO Delivery Status]
    P --> Q[Emit Delivery Event]
    Q --> R{All Delivered?}
    R -->|Yes| S[Emit PO Delivered Event]
    R -->|No| T{Some Delivered?}
    T -->|Yes| U[Emit Partially Delivered Event]
    S --> V[Return Success]
    U --> V
    T -->|No| V

    D --> W[End]
    G --> W
    I --> W
    L --> W
    V --> W

    subgraph Compensation
        M -.->|Rollback| M1[Delete Delivery Record]
        N -.->|Rollback| N1[Revert Line Item]
        P -.->|Rollback| P1[Revert PO Status]
    end
```

### Steps Detail

| Step | Name | Description | Compensation |
|------|------|-------------|--------------|
| 1 | Validate PO | Check PO is approved/in_progress/partially_delivered | None |
| 2 | Validate Item | Check line item exists and belongs to PO | None |
| 3 | Validate Qty | Check delivery qty doesn't exceed remaining | None |
| 4 | Create Delivery | Insert delivery record | Delete delivery |
| 5 | Update Item | Update quantity_received and status | Revert item |
| 6 | Update PO | Update PO status based on all items | Revert PO |
| 7 | Emit Events | Emit delivery and status events | None |

---

## 5. Cancel PO Workflow

Cancels a purchase order.

### Flow Diagram

```mermaid
flowchart TD
    A[Start: Cancel PO] --> B[Validate PO Exists]
    B --> C{Status Cancellable?}
    C -->|No| D[Return Status Error]
    C -->|Yes| E{Reason Provided?}
    E -->|No| F[Return Validation Error]
    E -->|Yes| G[Cancel Pending Line Items]
    G --> H[Update PO Status to Cancelled]
    H --> I[Set cancellation details]
    I --> J[Emit PO Cancelled Event]
    J --> K[Return Success]

    D --> L[End]
    F --> L
    K --> L

    subgraph Compensation
        G -.->|Rollback| G1[Restore Line Item Status]
        H -.->|Rollback| H1[Revert PO Status]
    end
```

### Steps Detail

| Step | Name | Description | Compensation |
|------|------|-------------|--------------|
| 1 | Validate PO | Check PO exists and is not delivered/closed/cancelled | None |
| 2 | Validate Reason | Check cancellation reason is provided | None |
| 3 | Cancel Items | Cancel pending and partially received items | Restore status |
| 4 | Update PO | Set status to cancelled with details | Revert status |
| 5 | Emit Event | Emit `pom.purchase_order.cancelled` | None |

### Non-Cancellable Statuses

- `delivered`
- `closed`
- `cancelled`

---

## Workflow Execution

### Using Workflows in API Routes

```typescript
import { createPurchaseOrderWorkflow } from "../workflows/pom"

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { result } = await createPurchaseOrderWorkflow(req.scope).run({
    input: {
      purchase_order: req.body,
      line_items: req.body.line_items,
    },
  })

  res.json({ purchase_order: result.purchase_order })
}
```

### Error Handling

Workflows automatically handle errors and run compensation functions:

```typescript
try {
  const { result } = await workflow.run({ input })
} catch (error) {
  // Compensation functions have already been executed
  // Error message available in error.message
  res.status(400).json({ message: error.message })
}
```

### Transaction Behavior

- Each workflow runs as a transaction
- If any step fails, all previous steps are compensated
- Compensation runs in reverse order
- Events are only emitted after successful completion

---

## Workflow Registry

| Workflow | Location | Export Name |
|----------|----------|-------------|
| Create PO | `src/workflows/pom/create-purchase-order.ts` | `createPurchaseOrderWorkflow` |
| Submit for Approval | `src/workflows/pom/submit-po-for-approval.ts` | `submitPOForApprovalWorkflow` |
| Approve PO | `src/workflows/pom/approve-po.ts` | `approvePOWorkflow` |
| Record Delivery | `src/workflows/pom/record-delivery.ts` | `recordDeliveryWorkflow` |
| Cancel PO | `src/workflows/pom/cancel-po.ts` | `cancelPOWorkflow` |

All workflows are exported from `src/workflows/pom/index.ts`.
