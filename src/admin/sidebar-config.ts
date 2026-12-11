/**
 * Sidebar Configuration for Cortex
 *
 * This configuration removes all default Medusa e-commerce modules
 * and sets up the sidebar for the Cortex procurement system.
 *
 * Custom modules (Purchase Orders, Contracts, Vendors, etc.) are
 * registered via the admin-sdk's defineRouteConfig. Instead of
 * appearing under the default "Extensions" section, they are grouped
 * into custom categories using the `extensionCategories` mapping:
 *
 *   Procurement        → Purchase Orders
 *   Vendor Management  → Vendors, Contracts
 *   Documents          → Documents (DMS)
 */
import type { SidebarConfig } from "@medusajs/dashboard";

/**
 * Main sidebar configuration.
 *
 * - `modules`: Hides all default Medusa e-commerce modules (except orders)
 * - `categories`: Defines custom collapsible sections for the sidebar
 * - `extensionCategories`: Maps extension route paths to category IDs
 * - `settings`: Controls sidebar behavior (hide empty categories, etc.)
 */
export const mainSidebarConfig: SidebarConfig = {
  modules: [
    // Hide ALL default Medusa commerce modules
    { id: "orders", visible: true },
    // Hidden again (F7.0): packaging re-keyed to `inventory_item`, so Items is
    // the single place an item is registered and configured. Two screens
    // answering "where do I add a thing" is the duplication this removed.
    { id: "products", visible: false },
    { id: "collections", visible: false },
    { id: "categories", visible: false },
    { id: "inventory", visible: false },
    { id: "reservations", visible: false },
    { id: "customers", visible: false },
    { id: "customer-groups", visible: false },
    { id: "promotions", visible: false },
    { id: "campaigns", visible: false },
    { id: "price-lists", visible: false },
  ],
  // Ordered by the sequence work actually happens in: you define what a thing
  // is, buy it, move it, and plan the next round. Nine flat entries under
  // "Distribution" was an alphabet, not a workflow (F7.0 step 6).
  categories: [
    // What we stock, how it is packed, what it costs. Everything item-shaped.
    { id: "catalogue", label: "Catalogue", order: 1, defaultExpanded: true },
    { id: "procurement", label: "Procurement", order: 2, defaultExpanded: true },
    // F4.2 — warehouse → store. Its own category rather than nested under
    // Procurement: procurement buys from vendors, distribution moves stock
    // between our own locations, and the people doing each are different.
    { id: "distribution", label: "Distribution", order: 3, defaultExpanded: true },
    // The inputs and outputs of the replenishment engine, together. Rules,
    // what they produced, and which items no vendor can supply.
    { id: "planning", label: "Planning", order: 4, defaultExpanded: true },
    { id: "vendor-management", label: "Vendor Management", order: 5, defaultExpanded: true },
    { id: "mimir", label: "Mimir", order: 6, defaultExpanded: false },
    { id: "documents", label: "Documents", order: 7, defaultExpanded: true },
    { id: "system", label: "System", order: 8, defaultExpanded: false },
  ],
  extensionCategories: {
    // ── Catalogue ────────────────────────────────────────────────────────────
    "/items": "catalogue",
    "/packaging-units": "catalogue",
    // Sell-side pricing of a packed item — it belongs with the ladder and the
    // rates it reads, not with the documents it does not yet write to.
    "/packaging-lines": "catalogue",

    // ── Procurement ──────────────────────────────────────────────────────────
    "/purchase-orders": "procurement",
    "/purchase-receipts": "procurement",
    // Approvals are gated by `role` and are not POM-only in principle, but in
    // practice every request here is a purchase order. Buried in a collapsed
    // System section it was unfindable at the moment it is needed.
    "/approval-requests": "procurement",

    // ── Distribution ─────────────────────────────────────────────────────────
    "/indents": "distribution",
    "/grns": "distribution",
    "/stock": "distribution",
    "/stock-movements": "distribution",
    "/locations": "distribution",

    // ── Planning ─────────────────────────────────────────────────────────────
    "/reorder-suggestions": "planning",
    "/reorder-rules": "planning",
    // The sourcing matrix answers "what is unsourced?" — a replenishment
    // question. Per-item vendor terms now live on the item's Sourcing tab.
    "/vendor-items": "planning",

    // ── Vendor Management ────────────────────────────────────────────────────
    "/vendors": "vendor-management",
    "/contracts": "vendor-management",

    "/mimir/frd": "mimir",
    "/mimir/developers": "mimir",
    "/mimir/tech-stacks": "mimir",
    "/documents": "documents",

    // ── System ───────────────────────────────────────────────────────────────
    // Roles, user-roles, invitations, audit, field-definitions and
    // field-access-log used to sit here. They now live under `/settings/...`
    // (Epic F/G consolidation) and have no top-level route, so categorising
    // them was mapping paths the main sidebar never renders.
    // A destructive tool belongs with the other system tooling, not beside the
    // screens people use every day.
    "/demo-data": "system",
    // A second purchase-order list sitting beside the first is the duplication
    // this pass exists to remove. Kept reachable as tooling rather than shown
    // as an alternative nobody can choose between.
    "/purchase-orders-ag": "system",
  },
  settings: {
    hideEmptyCategories: true,
    showModuleIcons: true,
    compactMode: false,
  },
};

/**
 * Settings sidebar configuration.
 *
 * This configuration hides most default settings modules,
 * keeping only essential system settings.
 */
export const settingsSidebarConfig: SidebarConfig = {
  modules: [
    // Hide e-commerce specific settings
    { id: "regions", visible: false },
    { id: "tax-regions", visible: false },
    { id: "return-reasons", visible: false },
    { id: "refund-reasons", visible: false },
    { id: "sales-channels", visible: false },
    { id: "product-types", visible: false },
    { id: "product-tags", visible: false },
    { id: "locations", visible: false },
    { id: "translations", visible: false },

    // Hide developer tools (optional - uncomment to show)
    { id: "workflows", visible: false },
    // { id: "publishable-api-keys", visible: false },
    // { id: "secret-api-keys", visible: false },

    // Hide the STOCK Medusa "Users" settings page (under General) — user/team
    // management is consolidated into the Auth & Identity console. Removing this
    // avoids a third "Users" list alongside the better-auth + UAM ones.
    { id: "users", visible: false },

    // Keep these settings visible:
    // - store (for basic store/organization info)
    // - profile (for user profile)
  ],
  settings: {
    hideEmptyCategories: true,
    showModuleIcons: true,
  },
};

/**
 * Hide the built-in "Invite" button on the Settings → Users page.
 *
 * The button is rendered by the DataTable component as:
 *   <button ...><a href="…/invite">Invite</a></button>
 *
 * We hide it via CSS so admins use the custom Cortex invitation system
 * (System → Invitations) instead of the built-in one.
 */
function hideBuiltinInviteButton(): void {
  if (typeof document === "undefined") return;

  const STYLE_ID = "mo-hide-builtin-invites";
  if (document.getElementById(STYLE_ID)) return;

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    /* Hide the built-in "Invite" button in Settings > Users table toolbar */
    a[href$="/invite"],
    a[href="invite"] {
      display: none !important;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Apply the sidebar configuration to the window globals.
 * This function should be called before the dashboard initializes.
 */
export function applySidebarConfig(): void {
  if (typeof window === "undefined") {
    return;
  }

  // Apply main sidebar config
  (
    window as Window & { __MEDUSA_SIDEBAR_CONFIG__?: SidebarConfig }
  ).__MEDUSA_SIDEBAR_CONFIG__ = mainSidebarConfig;

  // Apply settings sidebar config
  (
    window as Window & { __MEDUSA_SETTINGS_SIDEBAR_CONFIG__?: SidebarConfig }
  ).__MEDUSA_SETTINGS_SIDEBAR_CONFIG__ = settingsSidebarConfig;

  // Hide built-in invite UI elements
  hideBuiltinInviteButton();

  // Derived from the config rather than restated. The previous version was a
  // hand-copied duplicate and had drifted several categories out of date, which
  // is the only outcome a second copy of a mapping ever has.
  console.info(
    "[Cortex] Sidebar configuration applied. Built-in invite button hidden.",
    {
      categories: mainSidebarConfig.categories?.map((c) => c.label),
      routes: Object.keys(mainSidebarConfig.extensionCategories ?? {}).length,
    },
  );
}

// ── Permission-based sidebar filtering ──────────────────────────────────────
// Runs as a global side-effect: fetches the current user's permissions and
// injects CSS to hide sidebar links for modules they cannot access.
// Super admins (role name "super_admin") see everything.

/**
 * Maps sidebar extension route paths to Cerbos resource names.
 * Routes mapped to `null` are visible to all authenticated users.
 */
const SIDEBAR_ROUTE_RESOURCES: Record<string, string | null> = {
  // ── Main sidebar (top-level modules) — hidden via injected CSS ──
  "/purchase-orders": "purchase_order",
  // F4.2 — hidden from principals without the resource. A store user with only
  // `indent` sees Indents and nothing else under Distribution.
  "/indents": "indent",
  "/grns": "grn",
  // Both gate on reorder_rule; the suggestions route additionally needs the
  // `evaluate` action, which the API enforces.
  "/reorder-suggestions": "reorder_rule",
  "/reorder-rules": "reorder_rule",
  "/demo-data": "reorder_rule",
  "/vendor-items": "vendor_item",
  "/items": "item_profile",
  // F6.1/F7.0 — the packaging surfaces. Without entries here they stay visible
  // to principals who cannot use them, and the route then refuses at the API,
  // which is a worse experience than never offering it.
  "/packaging-units": "packaging_unit",
  // The line builder reads rates, so it gates on the price resource rather
  // than on the ladder — seeing what a case costs is the sensitive part.
  "/packaging-lines": "product_packaging_price",
  "/purchase-orders-ag": "purchase_order",
  "/locations": "location_profile",
  // Seeing what a location holds and posting a correction are both
  // `stock_movement` — the ledger is what the screen reads and writes.
  "/stock": "stock_movement",
  // The ledger reads the same resource the Stock screen writes to.
  "/stock-movements": "stock_movement",
  "/purchase-receipts": "purchase_order",
  "/vendors": "vendor",
  "/contracts": "contract",
  "/mimir/frd": "mimir_frd_draft",
  "/mimir/developers": "mimir_developer",
  "/mimir/tech-stacks": "mimir_tech_stack",
  "/documents": "role",
  "/approval-requests": null, // visible to all
  // UMPESL WMS — also needs a Project membership (see TENANT_ROUTES).
  "/wms": "wms_dma",
};

/**
 * Routes that only make sense inside a Project: hidden from anyone with no
 * Project membership, the platform administrator included — they see no
 * Project data without a membership of their own (SRS DL-19), so the API
 * would refuse them anyway.
 */
const TENANT_ROUTES = ["/wms"];

/** Settings entries only the platform administrator (`super_admin`) may use. */
const SUPER_ADMIN_SETTINGS_ROUTES: string[] = [];

/**
 * Settings-nav entries (post-consolidation, Epic F/G) → the UAM `role`
 * resource that gates them. These are hidden through the dashboard fork's
 * `settings-nav-visibility` store (keyed on each entry's `to` path) rather
 * than CSS: the store filters entries at the DATA level before the settings
 * sidebar partitions them into sections, so an empty "Auth & Identity" /
 * "Monitoring & Logging" section — and its divider — collapses natively
 * instead of leaving a floating separator behind.
 *
 * `/settings/auth` is the section's Overview (root) page. All gate on `role`
 * so a user who can't manage access loses the whole section.
 */
const SETTINGS_ROUTE_RESOURCES: Record<string, string | null> = {
  "/settings/auth": "role", // Auth & Identity — Overview
  "/settings/auth/users": "role",
  "/settings/auth/sessions": "role",
  "/settings/auth/organizations": "role",
  "/settings/auth/email-templates": "role",
  "/settings/auth/jwt-keys": "role",
  "/settings/auth/plugins": "role",
  "/settings/access/roles": "role",
  "/settings/access/field-definitions": "role",
  "/settings/monitoring/audit": "role",
  "/settings/monitoring/field-access-log": "role",
  // WMS: who works where (ULB / DMA / Sub-DMA). The page itself tells narrowed
  // users it is for whole-ULB admins; the API enforces it.
  "/settings/access-scope": "wms_team",
};

/**
 * Cross-bundle handle to the dashboard fork's nav-visibility store
 * (`extensions/settings-nav-visibility/store.ts`), which anchors its state on
 * `globalThis` precisely so consumers in a separately-compiled bundle can
 * drive it. Mirrors the fork's `setPathHidden` (mutate a fresh Set + notify
 * listeners) without importing the internal module.
 *
 * The store is path-keyed and generic: BOTH sidebars filter their extension
 * routes against it, so the same setter drives settings entries and main-nav
 * links. Hiding every route in a main-nav category collapses that category
 * too, because the fork builds category sections only from those that still
 * have items.
 */
const NAV_VISIBILITY_STORE_KEY = "__MEDUSA_SETTINGS_NAV_VISIBILITY_STORE__";
function setNavPathHidden(path: string, hidden: boolean): void {
  const g = globalThis as Record<string, unknown>;
  if (!g[NAV_VISIBILITY_STORE_KEY]) {
    g[NAV_VISIBILITY_STORE_KEY] = {
      hiddenPaths: new Set<string>(),
      listeners: new Set<() => void>(),
    };
  }
  const store = g[NAV_VISIBILITY_STORE_KEY] as {
    hiddenPaths: Set<string>;
    listeners: Set<() => void>;
  };
  if (hidden === store.hiddenPaths.has(path)) return; // value-equality guard
  const next = new Set(store.hiddenPaths);
  if (hidden) next.add(path);
  else next.delete(path);
  store.hiddenPaths = next;
  for (const listener of store.listeners) listener();
}

interface PermResponse {
  roles: Array<{ name: string }>;
  permissions: Record<string, Record<string, boolean>>;
}

/**
 * Drive the fork's nav-visibility store for the MAIN sidebar's extension
 * routes, from the user's permissions.
 *
 * Hides each route whose gating resource the user cannot access. The main
 * sidebar filters its extension routes against the same store the settings
 * sidebar reads, and builds category sections only from categories that still
 * have items — so hiding every route in a category collapses the category
 * without this needing to know categories exist at all.
 *
 * A `null` resource means "visible to all" and is always left showing;
 * `superAdmin` reveals everything.
 *
 * @param permissions - Effective permissions from `/admin/me/permissions`.
 * @param superAdmin - When true, reveal every route regardless of permissions.
 */
function applyMainNavVisibility(
  permissions: PermResponse["permissions"] | undefined,
  superAdmin: boolean,
): void {
  for (const [path, resource] of Object.entries(SIDEBAR_ROUTE_RESOURCES)) {
    let hasAccess = true;
    if (!superAdmin && resource !== null) {
      const perms = permissions?.[resource];
      hasAccess = !!(perms && Object.values(perms).some((v) => v === true));
    }
    setNavPathHidden(path, !hasAccess);
  }
}

/**
 * Drive the fork's settings-nav-visibility store from the user's permissions.
 * Hides each settings entry whose gating resource the user can't access; the
 * settings sidebar reacts and drops the now-empty sections (and their
 * dividers) at render time — no CSS, no DOM walking. `superAdmin` reveals
 * everything.
 */
function applySettingsNavVisibility(
  permissions: PermResponse["permissions"] | undefined,
  superAdmin: boolean,
): void {
  for (const [path, resource] of Object.entries(SETTINGS_ROUTE_RESOURCES)) {
    let hasAccess = true;
    if (!superAdmin && resource !== null) {
      const perms = permissions?.[resource];
      hasAccess = !!(perms && Object.values(perms).some((v) => v === true));
    }
    setNavPathHidden(path, !hasAccess);
  }
}

/**
 * Hide the Project-only routes from a user with no Project membership. Runs after the permission
 * pass, so it only ever hides more; a failed lookup leaves the nav as the
 * permission pass set it (the page and the API still refuse).
 */
async function applyTenantNavVisibility(): Promise<void> {
  const resp = await fetch("/admin/me/tenant", { credentials: "include" });
  if (!resp.ok) return;
  const { kind } = (await resp.json()) as { kind: "tenant" | "none" };
  if (kind === "none") {
    for (const path of TENANT_ROUTES) setNavPathHidden(path, true);
  }
}

async function applySidebarPermissions(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  try {
    const resp = await fetch("/admin/me/permissions", { credentials: "include" });
    if (!resp.ok) return; // not logged in or error — don't hide anything yet

    const data: PermResponse = await resp.json();

    // Super admins see everything.
    const isSuperAdmin = data.roles?.some((r) => r.name === "super_admin");

    // Both navs are driven the same way: write each route's visibility into
    // the fork's store and let the sidebars filter at render time.
    //
    // The MAIN nav previously hid links with an injected stylesheet and then
    // walked the DOM to hide categories whose links had all gone. That left a
    // header above nothing whenever React re-rendered the sidebar: an inline
    // `display: none` on a React-owned node does not survive a re-render,
    // while the stylesheet kept the links hidden — and the only recovery was
    // the 60s sweep. Filtering at the data layer removes the mismatch,
    // because the fork builds category sections only from categories that
    // still have items, so an emptied category collapses natively.
    applyMainNavVisibility(data.permissions, !!isSuperAdmin);
    applySettingsNavVisibility(data.permissions, !!isSuperAdmin);
    for (const path of SUPER_ADMIN_SETTINGS_ROUTES) {
      setNavPathHidden(path, !isSuperAdmin);
    }
    await applyTenantNavVisibility();
  } catch {
    // Silently fail — permissions will be enforced by ModuleGate on page load
  }
}

/**
 * Start the permission-based sidebar filter.
 * Re-checks on navigation (popstate) and periodically (every 60s).
 */
function startSidebarPermissionFilter(): void {
  if (typeof window === "undefined") return;

  // Initial check after a short delay (wait for auth cookies to be set)
  setTimeout(applySidebarPermissions, 500);

  // Re-check when the user navigates (back/forward). Settings-nav hiding is
  // reactive via the visibility store, so this is only needed to refresh the
  // main-sidebar category collapse; the periodic sweep below covers the rest.
  window.addEventListener("popstate", () => {
    setTimeout(applySidebarPermissions, 300);
  });

  // Periodic re-check (picks up permission changes without page reload)
  setInterval(applySidebarPermissions, 60_000);
}

// Auto-apply if this module is imported
applySidebarConfig();
startSidebarPermissionFilter();
