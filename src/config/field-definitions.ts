/**
 * @deprecated
 * This file is the old static source of truth for field definitions.
 *
 * It has been superseded by the per-module policy declarations:
 *   - Purchase Order / Contract / Vendor  → src/modules/pom/policy/index.ts
 *   - User / Role                         → src/modules/uam/policy/index.ts
 *   - Document                            → src/modules/dms/policy/index.ts
 *
 * Going forward, field definitions live in each module's IModulePolicy.fieldDefinitions
 * and are seeded into the UAM database (MoFieldDefinition) by the policy seeder.
 *
 * CerbosFieldAuthService will be updated in Phase 4 to read from MoFieldDefinition
 * instead of FIELD_DEFINITIONS here.
 *
 * DO NOT add new entries to this file. DO NOT remove entries until Phase 4
 * (CerbosFieldAuthService) is updated to read from the UAM DB.
 */

export interface FieldDefinition {
  fieldName: string
  displayName: string
  category: string
  sensitivity: "public" | "internal" | "confidential" | "restricted" | "secret"
  editable: boolean
  maskConfig?: {
    type: "full" | "partial" | "hash"
    showLast?: number
  }
}

export interface ModuleFieldConfig {
  [module: string]: FieldDefinition[]
}

export const FIELD_DEFINITIONS: ModuleFieldConfig = {
  // ============================================
  // PURCHASE ORDER FIELDS
  // ============================================
  purchase_order: [
    // Basic Info (public)
    {
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "po_number",
      displayName: "PO Number",
      category: "basic_info",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "status",
      displayName: "Status",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },
    {
      fieldName: "created_at",
      displayName: "Created Date",
      category: "basic_info",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "vendor_id",
      displayName: "Vendor",
      category: "basic_info",
      sensitivity: "internal",
      editable: true,
    },

    // Financial (confidential)
    {
      fieldName: "subtotal",
      displayName: "Subtotal",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
    },
    {
      fieldName: "tax_amount",
      displayName: "Tax Amount",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
    },
    {
      fieldName: "total_amount",
      displayName: "Total Amount",
      category: "financial",
      sensitivity: "confidential",
      editable: false,
    },
    {
      fieldName: "discount",
      displayName: "Discount",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
    },

    // Restricted
    {
      fieldName: "margin_percentage",
      displayName: "Margin %",
      category: "financial",
      sensitivity: "restricted",
      editable: false,
    },
    {
      fieldName: "internal_cost",
      displayName: "Internal Cost",
      category: "financial",
      sensitivity: "restricted",
      editable: false,
    },

    // Metadata
    {
      fieldName: "notes",
      displayName: "Notes",
      category: "metadata",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "created_by",
      displayName: "Created By",
      category: "metadata",
      sensitivity: "internal",
      editable: false,
    },
    {
      fieldName: "approved_by",
      displayName: "Approved By",
      category: "metadata",
      sensitivity: "internal",
      editable: false,
    },
  ],

  // ============================================
  // VENDOR FIELDS
  // ============================================
  vendor: [
    // Basic Info
    {
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "name",
      displayName: "Vendor Name",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },
    {
      fieldName: "code",
      displayName: "Vendor Code",
      category: "basic_info",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "status",
      displayName: "Status",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },

    // Contact
    {
      fieldName: "email",
      displayName: "Email",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "phone",
      displayName: "Phone",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "address",
      displayName: "Address",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "contact_person",
      displayName: "Contact Person",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },

    // Financial (restricted)
    {
      fieldName: "tax_id",
      displayName: "Tax ID",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
      maskConfig: { type: "partial", showLast: 4 },
    },
    {
      fieldName: "bank_details",
      displayName: "Bank Details",
      category: "financial",
      sensitivity: "restricted",
      editable: true,
    },
    {
      fieldName: "credit_limit",
      displayName: "Credit Limit",
      category: "financial",
      sensitivity: "confidential",
      editable: true,
    },

    // Metadata
    {
      fieldName: "rating",
      displayName: "Rating",
      category: "metadata",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "notes",
      displayName: "Notes",
      category: "metadata",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "created_at",
      displayName: "Created Date",
      category: "system",
      sensitivity: "public",
      editable: false,
    },
  ],

  // ============================================
  // DOCUMENT FIELDS
  // ============================================
  document: [
    {
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "filename",
      displayName: "Filename",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },
    {
      fieldName: "document_type",
      displayName: "Document Type",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },
    {
      fieldName: "file_size",
      displayName: "File Size",
      category: "basic_info",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "storage_url",
      displayName: "Storage URL",
      category: "system",
      sensitivity: "restricted",
      editable: false,
    },
    {
      fieldName: "ocr_text",
      displayName: "OCR Text",
      category: "content",
      sensitivity: "confidential",
      editable: false,
    },
    {
      fieldName: "ai_summary",
      displayName: "AI Summary",
      category: "content",
      sensitivity: "internal",
      editable: false,
    },
  ],

  // ============================================
  // USER FIELDS
  // ============================================
  user: [
    {
      fieldName: "id",
      displayName: "ID",
      category: "system",
      sensitivity: "public",
      editable: false,
    },
    {
      fieldName: "name",
      displayName: "Name",
      category: "basic_info",
      sensitivity: "public",
      editable: true,
    },
    {
      fieldName: "email",
      displayName: "Email",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "phone",
      displayName: "Phone",
      category: "contact",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "department",
      displayName: "Department",
      category: "organization",
      sensitivity: "internal",
      editable: true,
    },
    {
      fieldName: "role",
      displayName: "Role",
      category: "organization",
      sensitivity: "internal",
      editable: false,
    },
    {
      fieldName: "salary",
      displayName: "Salary",
      category: "hr",
      sensitivity: "restricted",
      editable: false,
    },
    {
      fieldName: "bank_account",
      displayName: "Bank Account",
      category: "hr",
      sensitivity: "restricted",
      editable: true,
    },
  ],
}

// Helper function to get fields for a module
export function getModuleFields(module: string): FieldDefinition[] {
  return FIELD_DEFINITIONS[module] || []
}

// Helper function to get a specific field
export function getFieldDefinition(
  module: string,
  fieldName: string,
): FieldDefinition | undefined {
  return FIELD_DEFINITIONS[module]?.find((f) => f.fieldName === fieldName)
}
