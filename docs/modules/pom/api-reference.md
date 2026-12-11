# POM API Reference

This document provides complete API documentation for the Purchase Order Management (POM) module.

## Purchase Orders

### List Purchase Orders

```
GET /admin/purchase-orders
```

**Query Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `status` | string | Filter by status |
| `vendor_id` | string | Filter by vendor |
| `from_date` | datetime | Filter by order date from |
| `to_date` | datetime | Filter by order date to |
| `limit` | number | Pagination limit (default: 20) |
| `offset` | number | Pagination offset (default: 0) |

**Response:**

```json
{
  "purchase_orders": [
    {
      "id": "po_123",
      "po_number": "PO-2025-0001",
      "vendor_id": "vendor_456",
      "status": "draft",
      "order_date": "2025-01-15T00:00:00Z",
      "expected_delivery_date": "2025-03-01T00:00:00Z",
      "total_amount": 10000,
      "currency": "INR",
      "created_by": "user_789",
      "created_at": "2025-01-15T10:30:00Z"
    }
  ],
  "count": 100,
  "limit": 20,
  "offset": 0
}
```

---

### Create Purchase Order

```
POST /admin/purchase-orders
```

**Request Body:**

```json
{
  "vendor_id": "vendor_456",
  "expected_delivery_date": "2025-03-01T00:00:00Z",
  "order_date": "2025-01-15T00:00:00Z",
  "currency": "INR",
  "payment_terms": "NET30",
  "shipping_address": {
    "street": "123 Naval Base Road",
    "city": "Mumbai",
    "state": "Maharashtra",
    "postal_code": "400001"
  },
  "notes": "Urgent requirement",
  "contract_id": "contract_789",
  "line_items": [
    {
      "part_id": "part_001",
      "description": "Hydraulic Pump",
      "quantity_ordered": 5,
      "unit_of_measure": "EA",
      "unit_price": 2000
    },
    {
      "description": "Gasket Set",
      "quantity_ordered": 10,
      "unit_price": 500
    }
  ]
}
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "po_number": "PO-2025-0001",
    "vendor_id": "vendor_456",
    "status": "draft",
    "total_amount": 15000,
    "created_at": "2025-01-15T10:30:00Z"
  },
  "line_items": [
    {
      "id": "li_001",
      "description": "Hydraulic Pump",
      "quantity_ordered": 5,
      "total_price": 10000
    },
    {
      "id": "li_002",
      "description": "Gasket Set",
      "quantity_ordered": 10,
      "total_price": 5000
    }
  ]
}
```

---

### Get Purchase Order

```
GET /admin/purchase-orders/:id
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "po_number": "PO-2025-0001",
    "vendor_id": "vendor_456",
    "status": "approved",
    "order_date": "2025-01-15T00:00:00Z",
    "expected_delivery_date": "2025-03-01T00:00:00Z",
    "total_amount": 15000,
    "currency": "INR",
    "payment_terms": "NET30",
    "created_by": "user_789",
    "approved_by": "user_012",
    "approved_at": "2025-01-16T14:00:00Z",
    "line_items": [
      {
        "id": "li_001",
        "description": "Hydraulic Pump",
        "quantity_ordered": 5,
        "quantity_received": 3,
        "status": "partially_received"
      }
    ],
    "deliveries": [
      {
        "id": "del_001",
        "delivery_date": "2025-02-15T00:00:00Z",
        "quantity_delivered": 3,
        "quality_check_status": "passed"
      }
    ],
    "approvals": [
      {
        "id": "appr_001",
        "approver_id": "user_012",
        "status": "approved",
        "approved_at": "2025-01-16T14:00:00Z"
      }
    ],
    "contract": {
      "id": "contract_789",
      "contract_number": "CON-2025-0001",
      "title": "Annual Spare Parts Supply"
    }
  }
}
```

---

### Update Purchase Order

```
PUT /admin/purchase-orders/:id
```

**Note:** Only draft POs can be updated.

**Request Body:**

```json
{
  "expected_delivery_date": "2025-03-15T00:00:00Z",
  "payment_terms": "NET45",
  "notes": "Updated delivery schedule"
}
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "expected_delivery_date": "2025-03-15T00:00:00Z",
    "payment_terms": "NET45",
    "notes": "Updated delivery schedule"
  }
}
```

---

### Delete Purchase Order

```
DELETE /admin/purchase-orders/:id
```

**Note:** Only draft POs can be deleted.

**Response:**

```json
{
  "id": "po_123",
  "deleted": true
}
```

---

### Submit for Approval

```
POST /admin/purchase-orders/:id/submit
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "status": "submitted"
  },
  "message": "Purchase order submitted for approval"
}
```

---

### Approve Purchase Order

```
POST /admin/purchase-orders/:id/approve
```

**Request Body:**

```json
{
  "comments": "Approved for procurement"
}
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "status": "approved",
    "approved_by": "user_012",
    "approved_at": "2025-01-16T14:00:00Z"
  },
  "decision": "approved",
  "message": "Purchase order approved"
}
```

---

### Reject Purchase Order

```
POST /admin/purchase-orders/:id/reject
```

**Request Body:**

```json
{
  "comments": "Price exceeds budget allocation"
}
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "status": "draft"
  },
  "decision": "rejected",
  "message": "Purchase order rejected"
}
```

---

### Cancel Purchase Order

```
POST /admin/purchase-orders/:id/cancel
```

**Request Body:**

```json
{
  "reason": "Vendor unable to fulfill order"
}
```

**Response:**

```json
{
  "purchase_order": {
    "id": "po_123",
    "status": "cancelled",
    "cancelled_at": "2025-01-20T10:00:00Z",
    "cancellation_reason": "Vendor unable to fulfill order"
  },
  "message": "Purchase order cancelled"
}
```

---

## Line Items

### List Line Items

```
GET /admin/purchase-orders/:id/line-items
```

**Response:**

```json
{
  "line_items": [
    {
      "id": "li_001",
      "part_id": "part_001",
      "description": "Hydraulic Pump",
      "quantity_ordered": 5,
      "quantity_received": 0,
      "unit_of_measure": "EA",
      "unit_price": 2000,
      "total_price": 10000,
      "status": "pending"
    }
  ]
}
```

---

### Add Line Item

```
POST /admin/purchase-orders/:id/line-items
```

**Note:** Only draft POs can have line items added.

**Request Body:**

```json
{
  "part_id": "part_002",
  "description": "Filter Assembly",
  "quantity_ordered": 20,
  "unit_price": 150
}
```

**Response:**

```json
{
  "line_item": {
    "id": "li_003",
    "description": "Filter Assembly",
    "quantity_ordered": 20,
    "total_price": 3000
  }
}
```

---

### Update Line Item

```
PUT /admin/purchase-orders/:id/line-items/:itemId
```

**Request Body:**

```json
{
  "quantity_ordered": 25,
  "unit_price": 140
}
```

**Response:**

```json
{
  "line_item": {
    "id": "li_003",
    "quantity_ordered": 25,
    "unit_price": 140,
    "total_price": 3500
  }
}
```

---

### Delete Line Item

```
DELETE /admin/purchase-orders/:id/line-items/:itemId
```

**Response:**

```json
{
  "id": "li_003",
  "deleted": true
}
```

---

## Deliveries

### List Deliveries

```
GET /admin/purchase-orders/:id/deliveries
```

**Response:**

```json
{
  "deliveries": [
    {
      "id": "del_001",
      "line_item_id": "li_001",
      "delivery_date": "2025-02-15T00:00:00Z",
      "quantity_delivered": 3,
      "received_by": "user_456",
      "delivery_note_number": "DN-001",
      "quality_check_status": "passed"
    }
  ]
}
```

---

### Record Delivery

```
POST /admin/purchase-orders/:id/deliveries
```

**Request Body:**

```json
{
  "line_item_id": "li_001",
  "delivery_date": "2025-02-20T00:00:00Z",
  "quantity_delivered": 2,
  "delivery_note_number": "DN-002",
  "quality_check_status": "pending",
  "notes": "Final delivery for this item"
}
```

**Response:**

```json
{
  "delivery": {
    "id": "del_002",
    "quantity_delivered": 2,
    "quality_check_status": "pending"
  },
  "purchase_order": {
    "id": "po_123",
    "status": "delivered"
  },
  "message": "Delivery recorded successfully"
}
```

---

## Approvals

### List Approvals

```
GET /admin/purchase-orders/:id/approvals
```

**Response:**

```json
{
  "approvals": [
    {
      "id": "appr_001",
      "approver_id": "user_012",
      "approval_level": 1,
      "status": "approved",
      "comments": "Approved for procurement",
      "approved_at": "2025-01-16T14:00:00Z",
      "created_at": "2025-01-15T11:00:00Z"
    }
  ]
}
```

---

## Contracts

### List Contracts

```
GET /admin/contracts
```

**Query Parameters:**

| Parameter | Type | Description |
|-----------|------|-------------|
| `status` | string | Filter by status |
| `vendor_id` | string | Filter by vendor |
| `limit` | number | Pagination limit (default: 20) |
| `offset` | number | Pagination offset (default: 0) |

**Response:**

```json
{
  "contracts": [
    {
      "id": "contract_789",
      "contract_number": "CON-2025-0001",
      "vendor_id": "vendor_456",
      "title": "Annual Spare Parts Supply",
      "status": "active",
      "start_date": "2025-01-01T00:00:00Z",
      "end_date": "2025-12-31T00:00:00Z",
      "total_value": 500000
    }
  ],
  "count": 10,
  "limit": 20,
  "offset": 0
}
```

---

### Create Contract

```
POST /admin/contracts
```

**Request Body:**

```json
{
  "vendor_id": "vendor_456",
  "title": "Annual Spare Parts Supply",
  "description": "Contract for supply of spare parts",
  "start_date": "2025-01-01T00:00:00Z",
  "end_date": "2025-12-31T00:00:00Z",
  "total_value": 500000,
  "currency": "INR",
  "terms_and_conditions": "Standard T&C apply"
}
```

**Response:**

```json
{
  "contract": {
    "id": "contract_789",
    "contract_number": "CON-2025-0001",
    "status": "draft"
  }
}
```

---

### Get Contract

```
GET /admin/contracts/:id
```

**Response:**

```json
{
  "contract": {
    "id": "contract_789",
    "contract_number": "CON-2025-0001",
    "vendor_id": "vendor_456",
    "title": "Annual Spare Parts Supply",
    "status": "active",
    "start_date": "2025-01-01T00:00:00Z",
    "end_date": "2025-12-31T00:00:00Z",
    "total_value": 500000,
    "terms_and_conditions": "Standard T&C apply"
  }
}
```

---

### Update Contract

```
PUT /admin/contracts/:id
```

**Request Body:**

```json
{
  "status": "active",
  "description": "Updated description"
}
```

**Response:**

```json
{
  "contract": {
    "id": "contract_789",
    "status": "active",
    "description": "Updated description"
  }
}
```

---

### Delete Contract

```
DELETE /admin/contracts/:id
```

**Note:** Only draft contracts without linked POs can be deleted.

**Response:**

```json
{
  "id": "contract_789",
  "deleted": true
}
```

---

### List Contract Purchase Orders

```
GET /admin/contracts/:id/purchase-orders
```

**Response:**

```json
{
  "purchase_orders": [
    {
      "id": "po_123",
      "po_number": "PO-2025-0001",
      "status": "approved",
      "total_amount": 15000
    }
  ],
  "count": 5,
  "limit": 20,
  "offset": 0
}
```

---

## Error Responses

All endpoints may return the following error responses:

### Validation Error (400)

```json
{
  "errors": [
    {
      "code": "invalid_type",
      "path": ["vendor_id"],
      "message": "Required"
    }
  ]
}
```

### Not Found (404)

```json
{
  "message": "Purchase order po_123 not found"
}
```

### Business Logic Error (400)

```json
{
  "message": "Cannot submit PO with status approved. Only draft POs can be submitted."
}
```
