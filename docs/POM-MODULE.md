# POM (Purchase Order Management) Module

## Overview

The POM module provides comprehensive purchase order management capabilities for Cortex. It extends MedusaJS with procurement-specific functionality tailored for naval/defense procurement operations.

## Features

### 1. Purchase Order Management
- Create, edit, and track purchase orders
- Multi-level approval workflow
- Amendment tracking with version history
- Status lifecycle management (Draft → Submitted → Approved → In Progress → Delivered → Closed)

### 2. Vendor Management
- Vendor registration and onboarding
- Compliance tracking (GST, PAN, MSME)
- Performance metrics and ratings
- Blacklist management
- Status management (Pending Approval, Active, Inactive, Blacklisted)

### 3. Contract Management
- Vendor contract tracking
- Contract lifecycle management
- Contract utilization tracking

### 4. Delivery Management
- Goods Receipt Note (GRN) creation
- Quality check status tracking
- Partial delivery handling

## Data Models

### Vendor
| Field | Type | Description |
|-------|------|-------------|
| id | string | Primary key |
| vendor_code | string | Unique code (VEN-0001) |
| name | string | Display name |
| legal_name | string | Registered legal name |
| vendor_type | enum | manufacturer, distributor, service_provider, oem |
| status | enum | pending_approval, active, inactive, blacklisted |
| gst_number | string | GST registration number |
| pan_number | string | PAN card number |
| msme_registered | boolean | MSME registration status |
| msme_number | string | MSME/Udyam number |
| msme_category | enum | micro, small, medium |
| primary_contact_* | string | Contact details |
| address_* | string | Address fields |
| bank_* | string | Banking details |
| payment_terms_default | string | Default payment terms |
| credit_limit | decimal | Credit limit in INR |
| rating | number | Performance rating (1-5) |
| total_orders | number | Total PO count |
| total_order_value | decimal | Cumulative order value |

### Purchase Order
| Field | Type | Description |
|-------|------|-------------|
| id | string | Primary key |
| po_number | string | Unique PO number (PO-YYYY-NNNN) |
| vendor_id | string | Reference to vendor |
| status | enum | draft, submitted, approved, in_progress, partially_delivered, delivered, closed, cancelled |
| order_date | datetime | Order creation date |
| expected_delivery_date | datetime | Expected delivery |
| total_amount | decimal | Total PO value |
| currency | string | Currency code (default: INR) |
| payment_terms | string | Payment terms |
| contract_id | string | Optional contract reference |
| version | number | Amendment version |
| parent_po_id | string | Parent PO for amendments |

### Purchase Order Line Item
| Field | Type | Description |
|-------|------|-------------|
| id | string | Primary key |
| purchase_order_id | string | Parent PO reference |
| part_id | string | Part/item reference |
| description | string | Item description |
| quantity_ordered | number | Ordered quantity |
| quantity_received | number | Received quantity |
| unit_of_measure | string | UOM (EA, KG, MTR, etc.) |
| unit_price | decimal | Price per unit |
| total_price | decimal | Line total |
| status | enum | pending, partially_received, received, cancelled |

### Contract
| Field | Type | Description |
|-------|------|-------------|
| id | string | Primary key |
| contract_number | string | Unique number (CON-YYYY-NNNN) |
| vendor_id | string | Vendor reference |
| title | string | Contract title |
| status | enum | draft, active, expired, terminated |
| start_date | date | Contract start |
| end_date | date | Contract end |
| total_value | decimal | Contract value |

## API Endpoints

### Vendors

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /admin/vendors | List all vendors |
| POST | /admin/vendors | Create vendor |
| GET | /admin/vendors/:id | Get vendor details |
| PUT | /admin/vendors/:id | Update vendor |
| DELETE | /admin/vendors/:id | Delete vendor |
| POST | /admin/vendors/:id/activate | Activate vendor |
| POST | /admin/vendors/:id/deactivate | Deactivate vendor |
| POST | /admin/vendors/:id/blacklist | Blacklist vendor |
| DELETE | /admin/vendors/:id/blacklist | Remove from blacklist |
| GET | /admin/vendors/:id/purchase-orders | Get vendor PO history |

### Purchase Orders

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /admin/purchase-orders | List all POs |
| POST | /admin/purchase-orders | Create PO |
| GET | /admin/purchase-orders/:id | Get PO details |
| PUT | /admin/purchase-orders/:id | Update PO |
| DELETE | /admin/purchase-orders/:id | Delete PO |
| POST | /admin/purchase-orders/:id/submit | Submit for approval |
| POST | /admin/purchase-orders/:id/approve | Approve PO |
| POST | /admin/purchase-orders/:id/reject | Reject PO |
| POST | /admin/purchase-orders/:id/cancel | Cancel PO |
| POST | /admin/purchase-orders/:id/line-items | Add line item |
| PUT | /admin/purchase-orders/:id/line-items/:itemId | Update line item |
| DELETE | /admin/purchase-orders/:id/line-items/:itemId | Remove line item |
| POST | /admin/purchase-orders/:id/deliveries | Record delivery |
| GET | /admin/purchase-orders/:id/deliveries | Get deliveries |

### Contracts

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /admin/contracts | List all contracts |
| POST | /admin/contracts | Create contract |
| GET | /admin/contracts/:id | Get contract details |
| PUT | /admin/contracts/:id | Update contract |

## Admin UI Routes

| Route | Description |
|-------|-------------|
| /purchase-orders | Purchase orders list |
| /purchase-orders/create | Create new PO |
| /purchase-orders/:id | PO detail view |
| /vendors | Vendors list |
| /vendors/create | Add new vendor |
| /vendors/:id | Vendor detail view |
| /contracts | Contracts list |
| /contracts/create | Create new contract |
| /contracts/:id | Contract detail view |

## Sidebar Configuration

The Cortex sidebar hides all default Medusa e-commerce modules and shows only:

### Main Sidebar
- Extensions section with:
  - Purchase Orders
  - Contracts
  - Vendors

### Settings Sidebar
- Store settings
- Users
- Profile
- API Keys (optional)

## Database Migrations

1. `Migration20260128050849.ts` - Initial POM tables
2. `Migration20260128090450.ts` - Additional fields
3. `Migration20260209120000.ts` - Vendor table

## Compliance Features (India-specific)

### GST Validation
- Format: 22AAAAA0000A1Z5
- Automatic uppercase conversion
- Frontend and backend validation

### PAN Validation
- Format: AAAAA0000A
- Automatic uppercase conversion

### MSME Registration
- Categories: Micro, Small, Medium
- Udyam registration number tracking

## Future Enhancements

1. **Approval Workflow** - Multi-level approval with role-based routing
2. **Invoice Reconciliation** - Match invoices with GRNs and POs
3. **Vendor Portal** - Self-service portal for vendors
4. **Document Management** - Attach and manage PO documents
5. **Reporting & Analytics** - Procurement dashboards

## Development Notes

### Adding New Vendors
1. Navigate to /vendors/create
2. Fill required fields (marked with *)
3. Compliance fields are optional but recommended
4. Vendor starts in "Pending Approval" status
5. Admin must approve before vendor becomes "Active"

### Creating Purchase Orders
1. Navigate to /purchase-orders/create
2. Select an active vendor
3. Add line items with quantities and prices
4. Submit for approval
5. After approval, PO can be sent to vendor

### Recording Deliveries
1. Navigate to PO detail page
2. Go to Deliveries tab
3. Record quantity received against each line item
4. System automatically updates PO status based on received quantities
