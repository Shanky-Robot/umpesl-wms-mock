import type { ModuleDef, ConditionFieldDef } from "../../types/permissions"

/**
 * All available condition field definitions with metadata for UI rendering.
 */
export const CONDITION_FIELDS: ConditionFieldDef[] = [
  // --- Amount ---
  {
    key: "max_amount",
    label: "Max Amount",
    description: "Maximum monetary value for this action",
    type: "number",
    unit: "INR",
    group: "amount",
  },
  {
    key: "min_amount",
    label: "Min Amount",
    description: "Minimum monetary value required",
    type: "number",
    unit: "INR",
    group: "amount",
  },

  // --- Ownership ---
  {
    key: "only_own",
    label: "Only Own Items",
    description: "Can only act on items you created",
    type: "boolean",
    group: "ownership",
  },
  {
    key: "exclude_own",
    label: "Exclude Own Items",
    description: "Cannot act on items you created (prevents self-approval)",
    type: "boolean",
    group: "ownership",
  },
  {
    key: "exclude_direct_reports",
    label: "Exclude Direct Reports",
    description: "Cannot act on items from your direct reports",
    type: "boolean",
    group: "ownership",
  },

  // --- Department ---
  {
    key: "same_department",
    label: "Same Department Only",
    description: "Must be in same department as resource",
    type: "boolean",
    group: "department",
  },
  {
    key: "allowed_departments",
    label: "Allowed Departments",
    description: "Specific departments allowed (comma-separated)",
    type: "string-array",
    placeholder: "e.g., procurement, finance",
    group: "department",
  },
  {
    key: "cross_department_override",
    label: "Cross-Department Override",
    description: "Override department restriction",
    type: "boolean",
    group: "department",
  },

  // --- Status ---
  {
    key: "allowed_statuses",
    label: "Allowed Statuses",
    description: "Only act on items in these statuses",
    type: "multi-select",
    options: [
      { value: "draft", label: "Draft" },
      { value: "submitted", label: "Submitted" },
      { value: "pending_approval", label: "Pending Approval" },
      { value: "approved", label: "Approved" },
      { value: "rejected", label: "Rejected" },
      { value: "in_progress", label: "In Progress" },
      { value: "active", label: "Active" },
      { value: "expired", label: "Expired" },
    ],
    group: "status",
  },

  // --- Risk ---
  {
    key: "max_risk_level",
    label: "Max Risk Level",
    description: "Highest vendor risk level this role may activate",
    type: "select",
    options: [
      { value: "low", label: "Low" },
      { value: "medium", label: "Medium" },
      { value: "high", label: "High" },
    ],
    group: "risk",
  },

  // --- Documents ---
  {
    key: "require_attachment",
    label: "Require Attachment",
    description: "An attachment must be present",
    type: "boolean",
    group: "documents",
  },
  {
    key: "min_attachments",
    label: "Min Attachments",
    description: "Minimum number of attachments required",
    type: "number",
    group: "documents",
  },

  // --- Notes ---
  {
    key: "require_notes",
    label: "Require Notes",
    description: "Notes/comments must be provided",
    type: "boolean",
    group: "notes",
  },
  {
    key: "min_notes_length",
    label: "Min Notes Length",
    description: "Minimum character length for notes",
    type: "number",
    group: "notes",
  },

  // --- Time ---
  {
    key: "business_hours_only",
    label: "Business Hours Only",
    description: "Action restricted to business hours (9am-6pm)",
    type: "boolean",
    group: "time",
  },
  {
    key: "no_weekends",
    label: "No Weekends",
    description: "Action not allowed on weekends",
    type: "boolean",
    group: "time",
  },
  {
    key: "max_approvals_per_day",
    label: "Max Approvals/Day",
    description: "Maximum number of approvals per day",
    type: "number",
    group: "approval_chain",
  },

  // --- Vendor-specific ---
  {
    key: "allowed_vendor_categories",
    label: "Vendor Categories",
    description: "Allowed vendor categories (comma-separated)",
    type: "string-array",
    placeholder: "e.g., raw_materials, services",
    group: "vendor",
  },
  {
    key: "require_approved_vendor",
    label: "Require Approved Vendor",
    description: "Vendor must be in approved status",
    type: "boolean",
    group: "vendor",
  },
  {
    key: "require_active_contract",
    label: "Require Active Contract",
    description: "Must have an active contract with vendor",
    type: "boolean",
    group: "vendor",
  },

  // --- Contract-specific ---
  {
    key: "max_contract_value",
    label: "Max Contract Value",
    description: "Maximum total contract value",
    type: "number",
    unit: "INR",
    group: "contract",
  },
  {
    key: "max_contract_duration",
    label: "Max Duration (months)",
    description: "Maximum contract duration in months",
    type: "number",
    group: "contract",
  },
  {
    key: "legal_review_threshold",
    label: "Legal Review Threshold",
    description: "Amount above which legal review is required",
    type: "number",
    unit: "INR",
    group: "contract",
  },

  // --- Custom ---
  {
    key: "custom_expression",
    label: "Custom Expression",
    description: "CEL expression for custom conditions",
    type: "string",
    placeholder: "e.g., R.attr.priority == 'high'",
    group: "custom",
  },
  {
    key: "custom_description",
    label: "Custom Description",
    description: "Human-readable description of custom condition",
    type: "string",
    group: "custom",
  },
]

/**
 * Module definitions with per-action available conditions.
 * This drives the permission matrix UI.
 */
export const MODULE_DEFINITIONS: ModuleDef[] = [
  // ── WMS water network (UMPESL) ──────────────────────────────────────────
  // Every grant applies within the user's own Project and scope only:
  // isolation (modules/wms/policy) confines each user whatever the role.
  {
    id: "wms_circle",
    label: "Circles",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View Circles of your Project",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Set up draft Circles (whole-Project users)",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Rename Circles; change a draft Circle's code",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Discard draft Circles",
        availableConditions: [],
      },
      {
        id: "approve",
        label: "Approve",
        description: "Approve or send back a submitted Circle (never your own)",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_ulb",
    label: "ULBs",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View ULBs in your scope",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Add ULBs to Circles (whole-Project users)",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Rename ULBs; change a pending ULB's code or Circle",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Remove pending ULBs from a draft Circle",
        availableConditions: [],
      },
      {
        id: "approve",
        label: "Approve",
        description: "Approve a ULB added to an approved Circle (never your own)",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_dma",
    label: "DMAs",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete DMAs in your scope",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_sub_dma",
    label: "Sub-DMAs",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View sub-DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create sub-DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit sub-DMAs in your scope",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete sub-DMAs in your scope",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_consumer",
    label: "Consumers",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View consumers in your scope",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create consumers in your scope",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit consumers in your scope",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete consumers in your scope",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_meter",
    label: "Smart Meters",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View smart meters in your scope",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create smart meters in your scope",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit smart meters in your scope",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete smart meters in your scope",
        availableConditions: [],
      },
    ],
  },
  {
    id: "wms_team",
    label: "Project Team",
    category: "Water Network",
    actions: [
      {
        id: "read",
        label: "View",
        description: "See who has which role and scope in your Project",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Add",
        description: "Give people a role and scope in your Project",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Assign",
        description: "Change a person's role and scope",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Remove",
        description: "Remove a person from your Project",
        availableConditions: [],
      },
    ],
  },
  {
    id: "purchase_order",
    label: "Purchase Orders",
    category: "Procurement",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View purchase orders",
        availableConditions: ["same_department", "allowed_departments"],
      },
      {
        id: "create",
        label: "Create",
        description: "Create new purchase orders",
        availableConditions: ["require_approved_vendor", "require_active_contract"],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit draft purchase orders",
        availableConditions: [
          "only_own",
          "same_department",
          "allowed_statuses",
        ],
        defaultConditions: { allowed_statuses: ["draft"] },
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete draft purchase orders",
        availableConditions: [
          "only_own",
          "allowed_statuses",
        ],
        defaultConditions: { allowed_statuses: ["draft"] },
      },
      {
        id: "submit",
        label: "Submit",
        description: "Submit purchase orders for approval",
        availableConditions: [
          "max_amount",
          "only_own",
          "require_attachment",
          "require_notes",
          "min_notes_length",
        ],
      },
      {
        id: "approve",
        label: "Approve",
        description: "Approve purchase orders",
        availableConditions: [
          "max_amount",
          "min_amount",
          "exclude_own",
          "same_department",
          "allowed_departments",
          "cross_department_override",
          "require_notes",
          "min_notes_length",
          "business_hours_only",
          "max_approvals_per_day",
        ],
        defaultConditions: { exclude_own: true, same_department: true },
      },
      {
        id: "reject",
        label: "Reject",
        description: "Reject purchase orders",
        availableConditions: [
          "exclude_own",
          "same_department",
          "require_notes",
        ],
        defaultConditions: { exclude_own: true, require_notes: true },
      },
      {
        id: "cancel",
        label: "Cancel",
        description: "Cancel purchase orders",
        availableConditions: [
          "same_department",
          "allowed_statuses",
          "require_notes",
        ],
      },
      {
        // Enforced on POST /admin/purchase-orders/:id/deliveries. It was
        // ungrantable until now, so only super_admin could record a vendor
        // delivery — a live hole, not a theoretical one.
        id: "receive_delivery",
        label: "Receive Delivery",
        description:
          "Record goods received from a vendor against a purchase order",
        availableConditions: ["require_attachment", "require_notes"],
      },
      {
        // Declared in the policy but no route derives this action yet, so
        // nothing checks it today. Present so the policy and the matrix agree.
        id: "amend",
        label: "Amend",
        description:
          "Amend an approved purchase order (no route uses this yet)",
        availableConditions: ["max_amount", "require_notes"],
      },
      {
        id: "export",
        label: "Export",
        description: "Export purchase orders",
        availableConditions: [],
      },
      {
        // Field-level: confidential financial fields are hidden unless the
        // role holds this grant (Cerbos `dbDrivenFieldPolicy`).
        id: "view_financials",
        label: "View Financials",
        description:
          "See PO totals, tax, discounts, internal cost and margin. Without it the order is readable with those fields hidden",
        availableConditions: [],
      },
    ],
  },
  {
    id: "vendor",
    label: "Vendors",
    category: "Procurement",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View vendors",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create new vendors",
        availableConditions: [
          "allowed_vendor_categories",
        ],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit vendor information",
        availableConditions: [
          "allowed_vendor_categories",
        ],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete vendors",
        availableConditions: [],
      },
      {
        // The vendor go-live, gated by risk: a role activates vendors only up
        // to its Max Risk Level, and a high-risk vendor needs high-risk
        // approval rights. The vendor's creator and its risk assessor can
        // never activate it (segregation of duties, always on).
        id: "activate",
        label: "Activate",
        description:
          "Activate vendors up to the allowed risk level. Never a vendor you created or risk-assessed",
        availableConditions: ["max_risk_level", "require_notes"],
      },
      {
        // Separate from Edit so an editor cannot downgrade a vendor past the
        // activation gate.
        id: "set_risk",
        label: "Set Risk Level",
        description: "Record a vendor's risk assessment (low / medium / high) with a reason",
        availableConditions: [],
      },
      {
        id: "deactivate",
        label: "Deactivate",
        description: "Deactivate vendors",
        availableConditions: ["require_notes"],
      },
      {
        id: "blacklist",
        label: "Blacklist",
        description: "Blacklist vendors",
        availableConditions: ["require_notes"],
      },
      {
        id: "export",
        label: "Export",
        description: "Export vendor data",
        availableConditions: [],
      },
      {
        // Field-level: confidential financial fields are hidden unless the
        // role holds this grant (Cerbos `dbDrivenFieldPolicy`).
        id: "view_financials",
        label: "View Financials",
        description:
          "See a vendor's bank details, tax id, credit limit and minimum order value",
        availableConditions: [],
      },
    ],
  },
  {
    id: "contract",
    label: "Contracts",
    category: "Procurement",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View contracts",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create new contracts",
        availableConditions: [
          "max_contract_value",
          "max_contract_duration",
          "require_approved_vendor",
        ],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit draft contracts",
        availableConditions: [
          "only_own",
          "allowed_statuses",
        ],
        defaultConditions: { allowed_statuses: ["draft"] },
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete draft contracts",
        availableConditions: ["allowed_statuses"],
        defaultConditions: { allowed_statuses: ["draft"] },
      },
      {
        id: "approve",
        label: "Approve",
        description: "Approve contracts",
        availableConditions: [
          "max_amount",
          "exclude_own",
          "same_department",
          "max_contract_value",
          "legal_review_threshold",
          "require_notes",
          "business_hours_only",
        ],
        defaultConditions: { exclude_own: true },
      },
      {
        id: "activate",
        label: "Activate",
        description: "Activate contracts",
        availableConditions: [],
      },
      {
        id: "terminate",
        label: "Terminate",
        description: "Terminate active contracts",
        availableConditions: ["require_notes"],
      },
      {
        id: "renew",
        label: "Renew",
        description: "Renew contracts",
        availableConditions: [
          "max_contract_value",
          "max_contract_duration",
        ],
      },
      {
        id: "export",
        label: "Export",
        description: "Export contract data",
        availableConditions: [],
      },
      {
        // Field-level: confidential financial fields are hidden unless the
        // role holds this grant (Cerbos `dbDrivenFieldPolicy`).
        id: "view_financials",
        label: "View Financials",
        description:
          "See contract values",
        availableConditions: [],
      },
    ],
  },
  {
    id: "role",
    label: "Roles",
    category: "System",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View role definitions",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create new roles",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit role definitions",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete roles",
        availableConditions: [],
      },
      {
        // From the @cortex/uam policy. Ungrantable until now.
        id: "assign_user",
        label: "Assign Users",
        description: "Assign roles to users",
        availableConditions: [],
      },
    ],
  },
  {
    id: "saved_view",
    label: "Saved Views",
    category: "System",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View saved filter views (visibility further scoped per-view)",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Create personal saved filter views",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit own or shared-with-edit saved views",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete own saved views",
        availableConditions: [],
      },
      {
        id: "share",
        label: "Share",
        description: "Share saved views with other users or roles",
        availableConditions: [],
      },
    ],
  },
  {
    id: "document",
    label: "Documents",
    category: "Document",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View documents, their metadata, and folders",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Upload",
        description: "Upload documents and create folders",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit metadata, rename, move, and version documents and folders",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Delete documents and folders",
        availableConditions: [],
      },
      {
        id: "share",
        label: "Share",
        description: "Share documents with specific users, roles, or departments",
        availableConditions: [],
      },
      {
        id: "public_link",
        label: "Public Link",
        description: "Create public share links (accessible outside the organization)",
        availableConditions: [],
      },
      {
        id: "read_all",
        label: "View All",
        description:
          "View every user's documents and folders, not just your own or those shared with you. Restricted documents stay limited to their owner, explicit shares and super admin.",
        availableConditions: [],
      },
    ],
  },

  // ── F4.1 Distribution (warehouse → store) ─────────────────────────────────
  //
  // Action ids MUST match the expressions in src/modules/pom/policy/
  // distribution.ts and distribution-flow.ts, which read
  // `P.attr.custom_permissions.<resource>.<action>`. A mismatch here does not
  // error — the permission simply becomes ungrantable, and the policy that
  // depends on it silently denies everyone but super_admin.
  //
  // Location scoping (SC-1) is NOT a condition here: it comes from the user's
  // `UserLocation` assignments and the access declarations in
  // src/modules/pom/policy/access.ts, so granting an action lets a user
  // perform it at their own locations only — at the end of the journey that
  // performs it (a store raises an indent, its warehouse approves it).
  // `manage_all` ("Act at All Locations") lifts that for head-office roles.
  {
    id: "location_profile",
    label: "Locations",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View warehouses and stores, and the stock they hold",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Register a new warehouse or store",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description:
          "Edit a location, including deactivating it (locations are never deleted)",
        availableConditions: [],
      },
    ],
  },
  {
    id: "vendor_item",
    label: "Item Sourcing",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View",
        description:
          "View which vendors supply an item, with lead times and order rules",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Map an item to a vendor",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit sourcing terms",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Remove an item↔vendor mapping",
        availableConditions: [],
      },
      {
        // Field-level, not route-level: without it the record stays readable
        // and `unit_price` is stripped from the response (SC-2).
        id: "view_financials",
        label: "View Prices",
        description:
          "See vendor unit prices. Withhold from store roles — they need lead times, not costs",
        availableConditions: [],
      },
    ],
  },
  // ── F6.1 Packaging & tier pricing ────────────────────────────────────────
  {
    id: "packaging_unit",
    label: "Packaging Units",
    category: "Catalogue",
    actions: [
      {
        id: "read",
        label: "View",
        description:
          "See the list of packaging units — packet, case, carton, crate",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Add a new packaging unit",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Rename a unit or withdraw it from new ladders",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Remove a unit no product uses",
        availableConditions: [],
      },
    ],
  },
  {
    id: "product_packaging",
    label: "Packaging Ladders",
    category: "Catalogue",
    actions: [
      {
        // Operational, not financial: a picker needs to know a case holds 24,
        // and withholding it would break picking for no security gain.
        id: "read",
        label: "View",
        description: "See how an item is packed and how many units each pack holds",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Add a packaging tier to an item",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description:
          "Change a pack size. Consequential — it reprices every future line",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Remove the top tier from an item's ladder",
        availableConditions: [],
      },
    ],
  },
  {
    id: "product_packaging_price",
    label: "Tier Pricing",
    category: "Catalogue",
    actions: [
      {
        id: "read",
        label: "View",
        description:
          "See tier rates. Without View Prices below, rates are withheld and the record still reads",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Set a rate for a packaging tier",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Change a tier rate",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Revert to Derived",
        description:
          "Drop a typed rate so the tier derives from tier 1 again",
        availableConditions: [],
      },
      {
        // Field-level, matching vendor_item: an order desk that may quote a
        // price has not thereby earned the right to see the margin behind it.
        id: "view_financials",
        label: "View Prices",
        description:
          "See rates, margins and discounts. Withhold from warehouse roles — they need pack sizes, not money",
        availableConditions: [],
      },
    ],
  },
  {
    id: "indent",
    label: "Indents",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View Own Locations",
        description:
          "View indents for the stores this user is assigned to",
        availableConditions: [],
      },
      {
        id: "read_all",
        label: "View All Locations",
        description:
          "View indents across every store, ignoring location assignment. For head-office roles",
        availableConditions: [],
      },
      {
        // Lifts the location scope on ACTIONS (decision 4b-2); each action
        // still needs its own permission. `read_all` stays view-only.
        id: "manage_all",
        label: "Act at All Locations",
        description:
          "Perform granted actions on indents at every location, not only assigned locations. For head-office roles",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Raise a stock request against the warehouse",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Edit a draft indent",
        availableConditions: ["only_own", "allowed_statuses"],
        defaultConditions: { allowed_statuses: ["draft"] },
      },
      {
        id: "submit",
        label: "Submit",
        description: "Send a draft indent to the warehouse",
        availableConditions: ["only_own"],
      },
      {
        // Separate from `submit` so raising a request and granting it are held
        // by two different people (SC-5). Checked at the supplying WAREHOUSE.
        // The requester can never approve their own indent — a fixed rule,
        // so there is no "exclude own" option to forget.
        id: "approve",
        label: "Approve",
        description:
          "Set approved quantities and release an indent for dispatch, at the supplying warehouse. Never your own indent",
        availableConditions: ["require_notes"],
      },
      {
        id: "cancel",
        label: "Cancel",
        description: "Cancel an indent before it is fulfilled",
        availableConditions: ["only_own"],
      },
    ],
  },
  {
    id: "grn",
    label: "Dispatch & Receipt",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View Own Locations",
        description: "View dispatch notes for assigned stores",
        availableConditions: [],
      },
      {
        id: "read_all",
        label: "View All Locations",
        description: "View dispatch notes across every store",
        availableConditions: [],
      },
      {
        // Lifts the location scope on ACTIONS (decision 4b-2); each action
        // still needs its own permission. `read_all` stays view-only.
        id: "manage_all",
        label: "Act at All Locations",
        description:
          "Perform granted actions on dispatch notes at every location, not only assigned locations. For head-office roles",
        availableConditions: [],
      },
      {
        // Creating a GRN IS the dispatch — document, stock movement and ledger
        // entry are one act — so there is no separate `create`.
        id: "dispatch",
        label: "Dispatch",
        description:
          "Send stock from the warehouse to a store, moving the stock and writing the ledger",
        availableConditions: ["require_notes"],
      },
      {
        // Deliberately NOT held with `dispatch`: one principal able to do both
        // can record a delivery that never happened (SC-5). Even a holder of
        // both can never receive a dispatch they sent themselves.
        id: "receive",
        label: "Receive",
        description:
          "Confirm what actually arrived at the store, with a reason for any variance. Never a dispatch you sent",
        availableConditions: [],
      },
      {
        id: "cancel",
        label: "Cancel",
        description: "Cancel a dispatch that has not been received",
        availableConditions: [],
      },
    ],
  },
  {
    id: "stock_movement",
    label: "Stock Ledger",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View Own Locations",
        description: "View movement history for assigned locations",
        availableConditions: [],
      },
      {
        id: "read_all",
        label: "View All Locations",
        description: "View movement history across every location",
        availableConditions: [],
      },
      {
        // Lifts the location scope on ACTIONS (decision 4b-2); each action
        // still needs its own permission. `read_all` stays view-only.
        id: "manage_all",
        label: "Act at All Locations",
        description:
          "Perform granted actions on the stock ledger at every location, not only assigned locations. For head-office roles",
        availableConditions: [],
      },
      {
        // There is no edit or delete, and there never should be: the ledger is
        // append-only at the database layer, so such a permission could not be
        // exercised and would mislead whoever granted it.
        id: "adjust",
        label: "Adjust & Write Off",
        description:
          "Post a stock correction or a wastage write-off. Both require a reason",
        availableConditions: ["require_notes"],
      },
      {
        id: "view_financials",
        label: "View Costs",
        description: "See unit costs on movements",
        availableConditions: [],
      },
    ],
  },
  {
    id: "demand_override",
    label: "Demand Overrides",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View promotion and seasonal uplifts",
        availableConditions: [],
      },
      {
        // Separately grantable from rule editing: an override directly raises
        // what the engine buys, so it is a spending decision in all but name.
        id: "create",
        label: "Create",
        description:
          "Declare an expected change in demand over a date range. This raises what the engine will order",
        availableConditions: ["require_notes"],
      },
      {
        id: "delete",
        label: "Withdraw",
        description: "Withdraw an override",
        availableConditions: [],
      },
    ],
  },
  {
    id: "item_profile",
    label: "Item Replenishment Attributes",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View shelf life, storage class and service levels",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Set replenishment attributes on an item",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description:
          "Change shelf life, service level or ABC class. These decide how much stock the business carries",
        availableConditions: [],
      },
    ],
  },
  {
    id: "vendor_lead_time_observation",
    label: "Vendor Lead Times",
    category: "Distribution",
    actions: [
      {
        // Read and export only, by design. An observation records what actually
        // happened; a hand-editable measurement is not a measurement, and the
        // safety stock derived from it would be indefensible.
        id: "read",
        label: "View",
        description:
          "View measured vendor lead times and their spread",
        availableConditions: [],
      },
      {
        id: "export",
        label: "Export",
        description: "Export lead-time history",
        availableConditions: [],
      },
    ],
  },
  {
    id: "reorder_rule",
    label: "Replenishment",
    category: "Distribution",
    actions: [
      {
        id: "read",
        label: "View",
        description: "View reorder rules",
        availableConditions: [],
      },
      {
        id: "create",
        label: "Create",
        description: "Set a reorder rule for an item at a location",
        availableConditions: [],
      },
      {
        id: "update",
        label: "Edit",
        description: "Adjust order-up-to levels, safety stock and reorder points",
        availableConditions: [],
      },
      {
        id: "delete",
        label: "Delete",
        description: "Stop replenishing an item at a location",
        availableConditions: [],
      },
      {
        // Separate from `read`: a suggestion exposes vendor lead times and
        // order quantities — a commercially fuller picture than the rule.
        id: "evaluate",
        label: "View Suggestions",
        description:
          "Run the reorder engine and see what it recommends ordering, and why",
        availableConditions: [],
      },
    ],
  },
]

/**
 * Get a module definition by ID
 */
export function getModuleDef(moduleId: string): ModuleDef | undefined {
  return MODULE_DEFINITIONS.find((m) => m.id === moduleId)
}

/**
 * Get the condition field definition by key
 */
export function getConditionField(key: string): ConditionFieldDef | undefined {
  return CONDITION_FIELDS.find((f) => f.key === key)
}

/**
 * Get all condition field definitions for a specific action on a module
 */
export function getActionConditionFields(
  moduleId: string,
  actionId: string,
): ConditionFieldDef[] {
  const mod = getModuleDef(moduleId)
  if (!mod) return []
  const action = mod.actions.find((a) => a.id === actionId)
  if (!action) return []
  return action.availableConditions
    .map((key) => CONDITION_FIELDS.find((f) => f.key === key))
    .filter((f): f is ConditionFieldDef => f !== undefined)
}
