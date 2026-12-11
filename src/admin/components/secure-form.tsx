import { type ReactNode, type FormEvent, useState, createContext, useContext } from "react"
import { Input } from "@medusajs/ui"
import { useFieldPermissions } from "../hooks/use-field-permissions"

// Context to share field permissions within the form
interface SecureFormContextValue {
  module: string
  canEdit: (field: string) => boolean
  isHidden: (field: string) => boolean
  isMasked: (field: string) => boolean
  loading: boolean
}

const SecureFormContext = createContext<SecureFormContextValue | null>(null)

function useSecureFormContext() {
  const ctx = useContext(SecureFormContext)
  if (!ctx) {
    throw new Error("SecureInput must be used within a SecureForm")
  }
  return ctx
}

// ==================== SecureForm ====================

interface SecureFormProps {
  /** The module this form operates on */
  module: string
  /** Optional record ID for record-specific permissions */
  recordId?: string
  /** Submit handler — receives only editable field data */
  onSubmit: (
    data: Record<string, unknown>,
    editableFields: string[],
  ) => Promise<void>
  /** Form contents */
  children: ReactNode
  /** CSS class name */
  className?: string
}

/**
 * Form wrapper that auto-disables inputs for non-editable fields.
 * Provides field permission context to SecureInput children.
 */
export function SecureForm({
  module,
  onSubmit,
  children,
  className,
}: SecureFormProps) {
  const { canEdit, isHidden, isMasked, editableFields, loading } =
    useFieldPermissions(module)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting || loading) return

    setSubmitting(true)
    try {
      // Collect form data, filtering to only editable fields
      const formData = new FormData(e.currentTarget)
      const data: Record<string, unknown> = {}
      for (const [key, value] of formData.entries()) {
        if (canEdit(key)) {
          data[key] = value
        }
      }
      await onSubmit(data, editableFields)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <SecureFormContext.Provider
      value={{ module, canEdit, isHidden, isMasked, loading }}
    >
      <form onSubmit={handleSubmit} className={className}>
        {children}
      </form>
    </SecureFormContext.Provider>
  )
}

// ==================== SecureInput ====================

interface SecureInputProps {
  /** The field name (must match field_definition.field_name) */
  field: string
  /** Current value */
  value: unknown
  /** Change handler */
  onChange: (value: string) => void
  /** Input type */
  type?: string
  /** CSS class name */
  className?: string
  /** Placeholder text */
  placeholder?: string
  /** Label text */
  label?: string
}

/**
 * Input component that auto-disables when the user lacks edit permission.
 * Must be used within a SecureForm.
 */
export function SecureInput({
  field,
  value,
  onChange,
  type = "text",
  className = "",
  placeholder,
  label,
}: SecureInputProps) {
  const { canEdit, isHidden, isMasked, loading } = useSecureFormContext()

  if (loading) {
    return (
      <div className={className}>
        {label && (
          <label className="text-ui-fg-subtle mb-1 block text-sm">
            {label}
          </label>
        )}
        <div className="bg-ui-bg-subtle-hover h-10 animate-pulse rounded" />
      </div>
    )
  }

  if (isHidden(field)) {
    return null
  }

  const disabled = !canEdit(field)
  const masked = isMasked(field)

  return (
    <div className={className}>
      {label && (
        <label className="text-ui-fg-subtle mb-1 block text-sm">
          {label}
          {disabled && (
            <span className="text-ui-fg-muted ml-1 text-xs">(read-only)</span>
          )}
        </label>
      )}
      <Input
        name={field}
        type={type}
        value={masked ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : String(value ?? "")}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled || masked}
        className={disabled ? "opacity-60" : ""}
      />
    </div>
  )
}
