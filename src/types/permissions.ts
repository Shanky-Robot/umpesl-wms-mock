/**
 * Comprehensive conditional access control types.
 * These conditions can be applied per-module, per-action in role permissions.
 */

// ==================== ACTION CONDITIONS ====================

export interface ActionConditions {
  // --- Amount conditions ---
  max_amount?: number
  min_amount?: number
  amount_ranges?: Array<{ min: number; max: number; require_approval_from?: string }>

  // --- Ownership conditions ---
  only_own?: boolean
  exclude_own?: boolean
  exclude_direct_reports?: boolean
  allowed_creators?: string[]

  // --- Department conditions ---
  same_department?: boolean
  allowed_departments?: string[]
  blocked_departments?: string[]
  cross_department_override?: boolean

  // --- Status conditions ---
  allowed_statuses?: string[]
  blocked_statuses?: string[]
  target_status?: string

  // --- Risk conditions (vendors) ---
  max_risk_level?: "low" | "medium" | "high"

  // --- Document requirements ---
  require_attachment?: boolean
  min_attachments?: number
  required_attachment_types?: string[]

  // --- Notes requirements ---
  require_notes?: boolean
  min_notes_length?: number

  // --- Time conditions ---
  business_hours_only?: boolean
  no_weekends?: boolean
  allowed_days?: number[] // 0=Sun ... 6=Sat
  date_range?: { start: string; end: string }

  // --- Approval chain ---
  require_prior_approval_from?: string[]
  skip_if_approved_by?: string[]
  max_approvals_per_day?: number

  // --- Vendor-specific ---
  allowed_vendor_categories?: string[]
  require_approved_vendor?: boolean
  require_active_contract?: boolean

  // --- Contract-specific ---
  max_contract_value?: number
  max_contract_duration?: number // months
  legal_review_threshold?: number

  // --- Custom expression ---
  custom_expression?: string
  custom_description?: string
}

// ==================== CONDITION FIELD METADATA ====================

export type ConditionFieldType =
  | "number"
  | "boolean"
  | "select"
  | "multi-select"
  | "string"
  | "string-array"
  | "number-array"

export interface ConditionFieldDef {
  key: keyof ActionConditions
  label: string
  description: string
  type: ConditionFieldType
  options?: Array<{ value: string; label: string }>
  placeholder?: string
  unit?: string
  defaultValue?: unknown
  /** Which condition group this belongs to */
  group: ConditionGroup
}

export type ConditionGroup =
  | "amount"
  | "ownership"
  | "department"
  | "status"
  | "risk"
  | "documents"
  | "notes"
  | "time"
  | "approval_chain"
  | "vendor"
  | "contract"
  | "custom"

// ==================== MODULE ACTION CONFIG ====================

export interface ModuleActionDef {
  id: string
  label: string
  description: string
  /** Which condition fields are available for this action on this module */
  availableConditions: Array<keyof ActionConditions>
  /** Default condition values when this action is enabled */
  defaultConditions?: Partial<ActionConditions>
}

export interface ModuleDef {
  id: string
  label: string
  category: string
  actions: ModuleActionDef[]
}

// ==================== PERMISSION MATRIX TYPES ====================

/** Per-action permission with conditions (stored in DB) */
export interface ActionPermission {
  allowed: boolean
  conditions: Partial<ActionConditions>
}

/** All action permissions for a single module */
export type ModulePermissions = Record<string, ActionPermission>

/** All permissions across all modules */
export type FullPermissions = Record<string, ModulePermissions>
