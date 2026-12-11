import { type ReactNode, useMemo } from "react"
import { useFieldPermissions } from "../hooks/use-field-permissions"

interface SecureFieldProps {
  /** The module this field belongs to */
  module: string
  /** The field name */
  field: string
  /** The field value to display */
  value: unknown
  /** Optional custom render function */
  render?: (
    value: unknown,
    permission: { canEdit: boolean; isMasked: boolean },
  ) => ReactNode
  /** Additional children to render alongside the value */
  children?: ReactNode
  /** CSS class name */
  className?: string
  /** Character to use for masking */
  maskChar?: string
}

/**
 * Renders a field value with automatic handling of view/edit/masked/hidden states.
 * Returns null if the field is hidden or the user cannot view it.
 */
export function SecureField({
  module,
  field,
  value,
  render,
  children,
  className = "",
  maskChar = "\u2022",
}: SecureFieldProps) {
  const { canView, canEdit, isMasked, isHidden, loading } =
    useFieldPermissions(module)

  const displayValue = useMemo(() => {
    if (isHidden(field)) return null

    if (isMasked(field)) {
      if (typeof value === "string") {
        return maskChar.repeat(Math.min(value.length, 8))
      }
      return maskChar.repeat(4)
    }

    return value
  }, [field, value, isMasked, isHidden, maskChar])

  if (loading) {
    return (
      <span
        className={`bg-ui-bg-subtle-hover inline-block h-5 w-24 animate-pulse rounded ${className}`}
      />
    )
  }

  if (isHidden(field) || !canView(field)) {
    return null
  }

  const permission = {
    canEdit: canEdit(field),
    isMasked: isMasked(field),
  }

  if (render) {
    return <>{render(displayValue, permission)}</>
  }

  return (
    <span className={`${className} ${!permission.canEdit ? "opacity-75" : ""}`}>
      {String(displayValue ?? "")}
      {children}
    </span>
  )
}
