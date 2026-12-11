# POM Examples

This document provides common usage examples for the Purchase Order Management (POM) module.

## Basic Operations

### Create a Purchase Order

```typescript
// Using fetch
const response = await fetch("http://localhost:9000/admin/purchase-orders", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "Authorization": "Bearer <token>",
  },
  body: JSON.stringify({
    vendor_id: "vendor_123",
    expected_delivery_date: "2025-03-15T00:00:00Z",
    payment_terms: "NET30",
    shipping_address: {
      street: "123 Naval Base Road",
      city: "Mumbai",
      state: "Maharashtra",
      postal_code: "400001",
    },
    notes: "Urgent requirement for maintenance",
    line_items: [
      {
        part_id: "part_001",
        description: "Hydraulic Pump Assembly",
        quantity_ordered: 5,
        unit_of_measure: "EA",
        unit_price: 15000,
      },
      {
        description: "Gasket Kit",
        quantity_ordered: 20,
        unit_of_measure: "SET",
        unit_price: 500,
      },
    ],
  }),
});

const { purchase_order, line_items } = await response.json();
console.log(`Created PO: ${purchase_order.po_number}`);
// Output: Created PO: PO-2025-0001
```

---

### Full Purchase Order Lifecycle

```typescript
async function completePOLifecycle() {
  const baseUrl = "http://localhost:9000/admin";
  const headers = {
    "Content-Type": "application/json",
    "Authorization": "Bearer <token>",
  };

  // 1. Create Contract
  const contractRes = await fetch(`${baseUrl}/contracts`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      vendor_id: "vendor_123",
      title: "Annual Spare Parts Supply Agreement",
      start_date: "2025-01-01T00:00:00Z",
      end_date: "2025-12-31T00:00:00Z",
      total_value: 1000000,
    }),
  });
  const { contract } = await contractRes.json();
  console.log(`Created contract: ${contract.contract_number}`);

  // 2. Activate Contract
  await fetch(`${baseUrl}/contracts/${contract.id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ status: "active" }),
  });
  console.log("Contract activated");

  // 3. Create Purchase Order linked to contract
  const poRes = await fetch(`${baseUrl}/purchase-orders`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      vendor_id: "vendor_123",
      contract_id: contract.id,
      expected_delivery_date: "2025-03-01T00:00:00Z",
      payment_terms: "NET30",
      line_items: [
        {
          description: "Engine Component A",
          quantity_ordered: 10,
          unit_price: 5000,
        },
      ],
    }),
  });
  const { purchase_order } = await poRes.json();
  console.log(`Created PO: ${purchase_order.po_number}`);

  // 4. Submit for Approval
  await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}/submit`, {
    method: "POST",
    headers,
  });
  console.log("PO submitted for approval");

  // 5. Approve PO
  await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}/approve`, {
    method: "POST",
    headers,
    body: JSON.stringify({ comments: "Approved for procurement" }),
  });
  console.log("PO approved");

  // 6. Record Partial Delivery
  const poDetails = await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}`).then(r => r.json());
  const lineItemId = poDetails.purchase_order.line_items[0].id;

  await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}/deliveries`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      line_item_id: lineItemId,
      delivery_date: "2025-02-15T00:00:00Z",
      quantity_delivered: 6,
      delivery_note_number: "DN-001",
      quality_check_status: "passed",
    }),
  });
  console.log("Partial delivery recorded (6 of 10)");

  // 7. Record Final Delivery
  await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}/deliveries`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      line_item_id: lineItemId,
      delivery_date: "2025-02-20T00:00:00Z",
      quantity_delivered: 4,
      delivery_note_number: "DN-002",
      quality_check_status: "passed",
    }),
  });
  console.log("Final delivery recorded - PO fully delivered");

  // 8. Check Final Status
  const finalPO = await fetch(`${baseUrl}/purchase-orders/${purchase_order.id}`).then(r => r.json());
  console.log(`Final PO status: ${finalPO.purchase_order.status}`);
  // Output: Final PO status: delivered
}
```

---

### Query Purchase Orders with Filters

```typescript
// Get all approved POs for a vendor
const approvedPOs = await fetch(
  "http://localhost:9000/admin/purchase-orders?" +
  new URLSearchParams({
    status: "approved",
    vendor_id: "vendor_123",
    limit: "50",
  })
);

// Get POs created in date range
const datePOs = await fetch(
  "http://localhost:9000/admin/purchase-orders?" +
  new URLSearchParams({
    from_date: "2025-01-01T00:00:00Z",
    to_date: "2025-01-31T23:59:59Z",
  })
);

// Paginate through results
async function getAllPOs() {
  let allPOs = [];
  let offset = 0;
  const limit = 20;

  while (true) {
    const res = await fetch(
      `http://localhost:9000/admin/purchase-orders?limit=${limit}&offset=${offset}`
    ).then(r => r.json());

    allPOs = [...allPOs, ...res.purchase_orders];

    if (res.purchase_orders.length < limit) break;
    offset += limit;
  }

  return allPOs;
}
```

---

### Cancel a Purchase Order

```typescript
// Cancel with reason
const cancelRes = await fetch(
  `http://localhost:9000/admin/purchase-orders/${poId}/cancel`,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer <token>",
    },
    body: JSON.stringify({
      reason: "Vendor unable to meet delivery timeline. Finding alternative supplier.",
    }),
  }
);

const { purchase_order, message } = await cancelRes.json();
console.log(`${message}: ${purchase_order.status}`);
// Output: Purchase order cancelled: cancelled
```

---

### Reject a Purchase Order

```typescript
// Reject with feedback
const rejectRes = await fetch(
  `http://localhost:9000/admin/purchase-orders/${poId}/reject`,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer <token>",
    },
    body: JSON.stringify({
      comments: "Unit prices exceed approved budget. Please renegotiate with vendor.",
    }),
  }
);

// PO status reverts to "draft" for revision
```

---

## Working with Line Items

### Add Line Items to Draft PO

```typescript
// Add a new line item
const addRes = await fetch(
  `http://localhost:9000/admin/purchase-orders/${poId}/line-items`,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer <token>",
    },
    body: JSON.stringify({
      part_id: "part_002",
      description: "Bearing Assembly",
      quantity_ordered: 15,
      unit_of_measure: "EA",
      unit_price: 2500,
    }),
  }
);

// PO total is automatically recalculated
```

### Update Line Item Quantity

```typescript
// Modify quantity before submission
await fetch(
  `http://localhost:9000/admin/purchase-orders/${poId}/line-items/${itemId}`,
  {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Authorization": "Bearer <token>",
    },
    body: JSON.stringify({
      quantity_ordered: 25,
      notes: "Increased quantity per revised requirement",
    }),
  }
);
```

### Remove Line Item

```typescript
// Delete before submission
await fetch(
  `http://localhost:9000/admin/purchase-orders/${poId}/line-items/${itemId}`,
  {
    method: "DELETE",
    headers: {
      "Authorization": "Bearer <token>",
    },
  }
);
```

---

## Working with Contracts

### Create and Link Contract

```typescript
// 1. Create contract
const contract = await fetch("http://localhost:9000/admin/contracts", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    vendor_id: "vendor_123",
    title: "3-Year Maintenance Parts Supply",
    start_date: "2025-01-01T00:00:00Z",
    end_date: "2027-12-31T00:00:00Z",
    total_value: 5000000,
    terms_and_conditions: "Delivery within 30 days of PO. FOB Destination.",
  }),
}).then(r => r.json());

// 2. Activate contract
await fetch(`http://localhost:9000/admin/contracts/${contract.contract.id}`, {
  method: "PUT",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ status: "active" }),
});

// 3. Create POs against contract
const po = await fetch("http://localhost:9000/admin/purchase-orders", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    vendor_id: "vendor_123",
    contract_id: contract.contract.id,
    expected_delivery_date: "2025-02-01T00:00:00Z",
    line_items: [
      { description: "Item A", quantity_ordered: 10, unit_price: 1000 },
    ],
  }),
}).then(r => r.json());

// 4. View all POs under contract
const contractPOs = await fetch(
  `http://localhost:9000/admin/contracts/${contract.contract.id}/purchase-orders`
).then(r => r.json());

console.log(`Contract has ${contractPOs.count} purchase orders`);
```

---

## Delivery Tracking

### Track Delivery Progress

```typescript
async function getDeliveryProgress(poId: string) {
  const res = await fetch(
    `http://localhost:9000/admin/purchase-orders/${poId}`
  ).then(r => r.json());

  const po = res.purchase_order;

  console.log(`PO: ${po.po_number}`);
  console.log(`Status: ${po.status}`);
  console.log(`Expected Delivery: ${po.expected_delivery_date}`);
  console.log("\nLine Items:");

  for (const item of po.line_items) {
    const progress = (item.quantity_received / item.quantity_ordered) * 100;
    console.log(
      `  - ${item.description}: ${item.quantity_received}/${item.quantity_ordered} (${progress.toFixed(0)}%)`
    );
  }

  console.log("\nDeliveries:");
  for (const delivery of po.deliveries) {
    console.log(
      `  - ${delivery.delivery_date}: ${delivery.quantity_delivered} units (QC: ${delivery.quality_check_status})`
    );
  }
}
```

### Record Delivery with Quality Check

```typescript
// Record delivery with immediate QC pass
await fetch(`http://localhost:9000/admin/purchase-orders/${poId}/deliveries`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    line_item_id: lineItemId,
    delivery_date: new Date().toISOString(),
    quantity_delivered: 10,
    delivery_note_number: "DN-2025-0042",
    quality_check_status: "passed",
    quality_check_notes: "Visual inspection completed. All items meet specifications.",
    notes: "Delivered by ABC Logistics",
  }),
});
```

---

## Error Handling

### Handle API Errors

```typescript
async function safeApiCall(url: string, options: RequestInit) {
  const response = await fetch(url, options);

  if (!response.ok) {
    const error = await response.json();

    if (response.status === 400) {
      if (error.errors) {
        // Validation errors
        console.error("Validation failed:", error.errors);
      } else {
        // Business logic error
        console.error("Error:", error.message);
      }
    } else if (response.status === 404) {
      console.error("Resource not found:", error.message);
    } else if (response.status === 403) {
      console.error("Not authorized:", error.message);
    }

    throw new Error(error.message || "API request failed");
  }

  return response.json();
}

// Usage
try {
  const result = await safeApiCall(
    `http://localhost:9000/admin/purchase-orders/${poId}/approve`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comments: "Approved" }),
    }
  );
  console.log("Success:", result);
} catch (error) {
  console.error("Failed:", error.message);
}
```

---

## Using with MedusaJS SDK

```typescript
import Medusa from "@medusajs/js-sdk"

const sdk = new Medusa({
  baseUrl: "http://localhost:9000",
  debug: true,
})

// Note: Custom module routes may need direct fetch calls
// SDK provides helpers for authentication and common operations

// Login
await sdk.auth.login("email", "password")

// Then use custom endpoints with auth header
const authHeaders = sdk.client.fetch.headers
```

---

## Dashboard Queries

### Get PO Summary Statistics

```typescript
async function getPOStats() {
  const baseUrl = "http://localhost:9000/admin/purchase-orders";

  const [draft, submitted, approved, delivered] = await Promise.all([
    fetch(`${baseUrl}?status=draft&limit=1`).then(r => r.json()),
    fetch(`${baseUrl}?status=submitted&limit=1`).then(r => r.json()),
    fetch(`${baseUrl}?status=approved&limit=1`).then(r => r.json()),
    fetch(`${baseUrl}?status=delivered&limit=1`).then(r => r.json()),
  ]);

  return {
    draft: draft.count,
    submitted: submitted.count,
    approved: approved.count,
    delivered: delivered.count,
  };
}
```

### Get Vendor Order Summary

```typescript
async function getVendorSummary(vendorId: string) {
  const baseUrl = "http://localhost:9000/admin/purchase-orders";

  const res = await fetch(
    `${baseUrl}?vendor_id=${vendorId}&limit=100`
  ).then(r => r.json());

  const total = res.purchase_orders.reduce(
    (sum, po) => sum + Number(po.total_amount),
    0
  );

  const byStatus = res.purchase_orders.reduce((acc, po) => {
    acc[po.status] = (acc[po.status] || 0) + 1;
    return acc;
  }, {});

  return {
    vendor_id: vendorId,
    total_orders: res.count,
    total_value: total,
    by_status: byStatus,
  };
}
```
