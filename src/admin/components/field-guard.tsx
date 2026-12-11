import { type ReactNode } from "react"
import { useFieldPermissions } from "../hooks/use-field-permissions"

interface FieldGuardProps {
  /** The module this field belongs to (e.g., "purchase_order", "vendor") */
  module: string
  /** The field name to check permission for */
  field: string
  /** Content to render when permission allows viewing */
  children: ReactNode
  /** Optional content to render when field is hidden */
  fallback?: ReactNode
  /** Whether to show masked placeholder when field is masked (default: true) */
  showMasked?: boolean
  /** Custom masked placeholder text */
  maskedPlaceholder?: string
}

/**
 * Conditionally renders children based on field-level permissions.
 * Shows nothing while loading, shows fallback (or nothing) if hidden.
 * Shows masked placeholder if field is masked.
 */
export function FieldGuard({
  module,
  field,
  children,
  fallback = null,
  showMasked = true,
  maskedPlaceholder = "••••••••",
}: FieldGuardProps) {
  const { canView, isMasked, isHidden, loading } = useFieldPermissions(module)

  if (loading) return null

  if (isHidden(field)) {
    return <>{fallback}</>
  }

  if (isMasked(field)) {
    if (showMasked) {
      return (
        <span className="text-ui-fg-muted font-mono text-sm">
          {maskedPlaceholder}
        </span>
      )
    }
    return <>{fallback}</>
  }

  if (!canView(field)) {
    return <>{fallback}</>
  }

  return <>{children}</>
}
