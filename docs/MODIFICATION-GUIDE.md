# Cortex Modification Guide

This guide explains how different parts of the system work together and what to modify for common changes.

## Architecture Overview

```
cortex-base/
├── src/
│   ├── admin/                    # Admin UI (React)
│   │   ├── routes/               # Page components
│   │   ├── sidebar-config.ts     # Sidebar visibility config
│   │   └── i18n/                 # Translations
│   ├── api/                      # REST API routes
│   │   └── admin/                # Admin API endpoints
│   ├── modules/                  # Business logic modules
│   │   └── pom/                  # POM module
│   │       ├── models/           # Data models
│   │       ├── migrations/       # Database migrations
│   │       └── service.ts        # Business logic
│   ├── workflows/                # Long-running workflows
│   └── links/                    # Module relationships
└── docs/                         # Documentation
```

## Modification Scenarios

### 1. Adding a New Field to an Existing Model

**Example:** Add `tax_rate` to Purchase Order Line Item

**Files to modify:**
1. `src/modules/pom/models/purchase-order-line-item.ts` - Add field definition
2. Create new migration in `src/modules/pom/migrations/` - Add column
3. `src/modules/pom/service.ts` - Update any methods that use the field
4. `src/api/admin/purchase-orders/[id]/line-items/route.ts` - Update API
5. `src/admin/routes/purchase-orders/create/page.tsx` - Update UI form

**Steps:**
```typescript
// 1. In model file, add:
tax_rate: model.number().default(0),

// 2. Create migration:
this.addSql(`ALTER TABLE "purchase_order_line_item" ADD COLUMN "tax_rate" numeric DEFAULT 0;`)

// 3. Run migration:
// npx medusa db:migrate

// 4. Update API to accept/return the field

// 5. Update UI forms and display
```

### 2. Adding a New Status to a Workflow

**Example:** Add "On Hold" status to Purchase Orders

**Files to modify:**
1. `src/modules/pom/models/purchase-order.ts` - Add to status enum
2. Create migration - Update check constraint
3. `src/modules/pom/service.ts` - Add transition logic
4. `src/api/admin/purchase-orders/[id]/hold/route.ts` - Create new endpoint
5. `src/admin/routes/purchase-orders/page.tsx` - Add status color
6. `src/admin/routes/purchase-orders/[id]/page.tsx` - Add action button

**Status flow considerations:**
- Define which statuses can transition TO the new status
- Define which statuses the new status can transition TO
- Update any status-dependent business logic

### 3. Adding a New Module

**Example:** Add Goods Receipt Notes (GRN) as a separate module

**Steps:**

1. **Create model structure:**
```
src/modules/grn/
├── index.ts
├── models/
│   ├── index.ts
│   └── goods-receipt.ts
├── migrations/
│   └── Migration[TIMESTAMP]_create_grn.ts
├── service.ts
└── types.ts
```

2. **Register module in medusa-config.ts:**
```typescript
modules: [
  {
    resolve: "./src/modules/grn",
  },
]
```

3. **Create API routes:**
```
src/api/admin/grn/
├── route.ts
└── [id]/
    └── route.ts
```

4. **Create Admin UI:**
```
src/admin/routes/grn/
├── page.tsx
├── create/
│   └── page.tsx
└── [id]/
    └── page.tsx
```

### 4. Modifying Sidebar Configuration

**Files to modify:**
- `src/admin/sidebar-config.ts`

**To hide a default module:**
```typescript
{ id: "module-id", visible: false }
```

**To reorder modules:**
```typescript
{ id: "module-id", order: 10 } // Lower number = higher position
```

**Available module IDs (main sidebar):**
- orders, products, collections, categories
- inventory, reservations
- customers, customer-groups
- promotions, campaigns
- price-lists

**Available module IDs (settings):**
- store, users, profile
- regions, tax-regions
- return-reasons, refund-reasons
- sales-channels, product-types, product-tags
- locations, translations
- publishable-api-keys, secret-api-keys, workflows

### 5. Adding API Validation

**Files to modify:**
- `src/api/admin/[resource]/route.ts`

**Example - Adding Zod validation:**
```typescript
import { z } from "zod"

const CreateVendorSchema = z.object({
  name: z.string().min(1, "Name is required"),
  vendor_type: z.enum(["manufacturer", "distributor", "service_provider", "oem"]),
  gst_number: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/).optional(),
})

export const POST = async (req, res) => {
  const validation = CreateVendorSchema.safeParse(req.body)
  if (!validation.success) {
    return res.status(400).json({ errors: validation.error.errors })
  }
  // ... rest of handler
}
```

### 6. Adding Custom UI Components

**Location:** `src/admin/components/`

**Example - Creating a status badge component:**
```typescript
// src/admin/components/POStatusBadge.tsx
import { Badge } from "@medusajs/ui"

const statusColors = {
  draft: "grey",
  submitted: "blue",
  approved: "green",
  // ...
}

export const POStatusBadge = ({ status }) => (
  <Badge color={statusColors[status]}>
    {status.replace(/_/g, " ")}
  </Badge>
)
```

## Impact Analysis

### Changes to Models
| Change | Requires Migration | API Update | UI Update |
|--------|-------------------|------------|-----------|
| Add field | Yes | Yes | Yes |
| Remove field | Yes | Yes | Yes |
| Change field type | Yes | Yes | Yes |
| Add index | Yes | No | No |
| Add enum value | Yes | Maybe | Yes |

### Changes to Service Methods
| Change | API Update | UI Update | Test Update |
|--------|------------|-----------|-------------|
| New method | Yes | Maybe | Yes |
| Modify return type | Yes | Yes | Yes |
| Add validation | No | Maybe | Yes |

### Changes to API Routes
| Change | UI Update | Documentation |
|--------|-----------|---------------|
| New endpoint | Maybe | Yes |
| Change request body | Yes | Yes |
| Change response | Yes | Yes |

## Testing After Changes

1. **Database:**
   ```bash
   pnpm test:integration:modules
   ```

2. **API:**
   ```bash
   pnpm test:integration:http
   ```

3. **Manual Testing:**
   - Run dev server: `pnpm dev`
   - Test affected UI pages
   - Verify API responses in Network tab

## Common Issues

### Migration Failures
- Check if table already exists
- Verify column types match model
- Use `IF NOT EXISTS` / `IF EXISTS` clauses

### UI Not Updating
- Clear `.medusa` cache: `rm -rf .medusa`
- Restart dev server
- Hard refresh browser

### API 404 Errors
- Check route file naming matches URL pattern
- Verify HTTP method matches (GET, POST, etc.)
- Check module is registered in medusa-config.ts

## Version Compatibility

When upgrading MedusaJS:
1. Check CHANGELOG for breaking changes
2. Update `@medusajs/dashboard` in medusa repo
3. Rebuild: `yarn build`
4. Publish to private registry: `npm publish`
5. Test all custom functionality
