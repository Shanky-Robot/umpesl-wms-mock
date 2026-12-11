[← Back to Index](./INDEX.md)

# Sidebar Configuration Guide

This document explains how to use the customizable sidebar feature in the Medusa admin dashboard.

## Configuration Files

- `sidebar-config.ts` - Contains the sidebar configuration for this project

## Testing the Configuration

### Method 1: Browser Console (Quick Testing)

1. Start the Medusa development server:
   ```bash
   pnpm dev
   ```

2. Open the admin dashboard in your browser (usually http://localhost:9000/app)

3. Open the browser's Developer Tools (F12)

4. In the Console tab, paste the following configuration:
   ```javascript
   // Main sidebar config - hide Price Lists
   window.__MEDUSA_SIDEBAR_CONFIG__ = {
     modules: [
       { id: "price-lists", visible: false },
       { id: "campaigns", visible: false },
       { id: "customers", order: 20 },
       { id: "products", order: 30 },
     ],
   };

   // Settings sidebar config - hide developer tools
   window.__MEDUSA_SETTINGS_SIDEBAR_CONFIG__ = {
     modules: [
       { id: "workflows", visible: false },
       { id: "product-types", visible: false },
       { id: "product-tags", visible: false },
     ],
     settings: {
       hideEmptyCategories: true,
     },
   };
   ```

5. Refresh the page (F5) to see the changes

### Method 2: Using the Exported Functions

If you can import from the dashboard package:

```typescript
import {
  setRuntimeSidebarConfig,
  clearRuntimeSidebarConfig,
} from "@medusajs/dashboard";

// Apply configuration
setRuntimeSidebarConfig(
  {
    modules: [{ id: "inventory", visible: false }],
  },
  "main"
);

// Clear configuration
clearRuntimeSidebarConfig("all");
```

### Method 3: Auto-Apply on Import

Import the sidebar-config module to automatically apply the configuration:

```typescript
// This will apply the config when imported
import "./admin/sidebar-config";
```

## Configuration Reference

### SidebarConfig Interface

```typescript
interface SidebarConfig {
  modules?: SidebarModuleConfig[];
  categories?: SidebarCategoryConfig[];
  settings?: SidebarSettings;
}
```

### Module Configuration

```typescript
interface SidebarModuleConfig {
  id: string; // Required: Module identifier
  label?: string; // Optional: Override display label
  visible?: boolean; // Optional: Show/hide (default: true)
  order?: number; // Optional: Sort order (lower = first)
  category?: string; // Optional: Category grouping
}
```

### Available Module IDs

#### Main Sidebar

| ID               | Default Label    | Nested Items                 |
| ---------------- | ---------------- | ---------------------------- |
| `orders`         | Orders           | -                            |
| `products`       | Products         | `collections`, `categories`  |
| `collections`    | Collections      | -                            |
| `categories`     | Categories       | -                            |
| `inventory`      | Inventory        | `reservations`               |
| `reservations`   | Reservations     | -                            |
| `customers`      | Customers        | `customer-groups`            |
| `customer-groups`| Customer Groups  | -                            |
| `promotions`     | Promotions       | `campaigns`                  |
| `campaigns`      | Campaigns        | -                            |
| `price-lists`    | Price Lists      | -                            |

#### Settings Sidebar

| ID                     | Default Label          | Category   |
| ---------------------- | ---------------------- | ---------- |
| `store`                | Store                  | General    |
| `users`                | Users                  | General    |
| `regions`              | Regions                | General    |
| `tax-regions`          | Tax Regions            | General    |
| `return-reasons`       | Return Reasons         | General    |
| `refund-reasons`       | Refund Reasons         | General    |
| `sales-channels`       | Sales Channels         | General    |
| `product-types`        | Product Types          | General    |
| `product-tags`         | Product Tags           | General    |
| `locations`            | Stock Locations        | General    |
| `translations`         | Translations           | General    |
| `publishable-api-keys` | Publishable API Keys   | Developer  |
| `secret-api-keys`      | Secret API Keys        | Developer  |
| `workflows`            | Workflow Executions    | Developer  |
| `profile`              | Profile                | My Account |

## Examples

### Hide a Module

```javascript
window.__MEDUSA_SIDEBAR_CONFIG__ = {
  modules: [{ id: "inventory", visible: false }],
};
```

### Reorder Modules

```javascript
window.__MEDUSA_SIDEBAR_CONFIG__ = {
  modules: [
    { id: "customers", order: 10 }, // First
    { id: "orders", order: 20 }, // Second
    { id: "products", order: 30 }, // Third
  ],
};
```

### Rename a Module

```javascript
window.__MEDUSA_SIDEBAR_CONFIG__ = {
  modules: [{ id: "products", label: "Catalog" }],
};
```

### Hide Developer Settings Section

```javascript
window.__MEDUSA_SETTINGS_SIDEBAR_CONFIG__ = {
  modules: [
    { id: "publishable-api-keys", visible: false },
    { id: "secret-api-keys", visible: false },
    { id: "workflows", visible: false },
  ],
  settings: {
    hideEmptyCategories: true, // Hides empty Developer section
  },
};
```

## Troubleshooting

### Configuration Not Applied

1. Make sure you refresh the page after setting the window config
2. Check browser console for any errors
3. Verify the configuration syntax is correct JSON/JavaScript

### Module Still Visible

1. Check that the module ID is correct (case-sensitive)
2. Ensure `visible: false` is set (not `hidden: true`)
3. For nested items, hide them by their own ID

### Changes Not Persisting

The window configuration is cleared on page reload. For persistent configuration:

1. Set the config in a script that runs before the dashboard loads
2. Store config in localStorage and apply on page load
3. Use the proper integration method (see production deployment)

## Permission-Based Sidebar Filtering

In addition to static visibility configuration, the sidebar automatically **hides modules the current user cannot access**. This is implemented in `src/admin/sidebar-config.ts` as a global side-effect.

### How It Works

1. On page load (after a 500ms delay for auth cookies), the system fetches `/admin/me/permissions`
2. For each sidebar route, it checks whether the user has **any** permission on the corresponding Cerbos resource
3. Routes with no access are hidden via injected CSS (`display: none !important`)
4. Super admins (`super_admin` role) bypass all hiding — they see everything
5. The check re-runs on SPA navigation (`popstate`) and every 60 seconds

### Route-to-Resource Mapping

| Sidebar Route | Cerbos Resource | Notes |
|---|---|---|
| `/purchase-orders` | `purchase_order` | |
| `/vendors` | `vendor` | |
| `/contracts` | `contract` | |
| `/documents` | `role` | System resource |
| `/roles` | `role` | System resource |
| `/user-roles` | `role` | System resource |
| `/invitations` | `role` | System resource |
| `/audit` | `role` | System resource |
| `/field-definitions` | `role` | System resource |
| `/field-access-log` | `role` | System resource |
| `/approval-requests` | *(none)* | Visible to all authenticated users |

### Adding a New Module to the Filter

When adding a new module, update `SIDEBAR_ROUTE_RESOURCES` in `src/admin/sidebar-config.ts`:

```typescript
const SIDEBAR_ROUTE_RESOURCES: Record<string, string | null> = {
  // ... existing entries ...
  "/your-module": "your_cerbos_resource",
};
```

Also add the route to `extensionCategories` in the same file so it appears in the correct sidebar category.

### Three Layers of Authorization

The sidebar filter is the **first** of three authorization layers:

1. **Sidebar visibility** — hides links (CSS injection, `sidebar-config.ts`)
2. **Page-level gate** — shows "Access Denied" if user navigates directly (`ModuleGate` component)
3. **API-level enforcement** — Cerbos denies the request (`authorizationMiddleware`)

See [Authorization Architecture](permissions/AUTHORIZATION-ARCHITECTURE.md) for the full picture.

---

## Production Deployment

For production use, the configuration is applied automatically via `src/admin/sidebar-config.ts`, which sets `window.__MEDUSA_SIDEBAR_CONFIG__` and starts the permission filter as a side-effect when imported.

No additional configuration is needed beyond ensuring the sidebar-config file is imported (this happens automatically via the admin extension system).
