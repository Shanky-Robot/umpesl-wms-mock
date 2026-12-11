import { type ReactNode } from "react"
import { Container, Heading, Text } from "@medusajs/ui"
import { usePermissions } from "../hooks/use-permissions"

interface PermissionGateProps {
  /** The resource to check permission for (e.g., "purchase_order", "vendor") */
  resource: string
  /** The action to check (e.g., "read", "create", "approve") */
  action: string
  /** Content to render when permission is granted */
  children: ReactNode
  /** Optional content to render when permission is denied */
  fallback?: ReactNode
}

/**
 * Conditionally renders children based on the current user's permissions.
 * Shows nothing while loading, shows fallback (or nothing) if denied.
 *
 * Super-admins pass unconditionally. Cerbos grants them `*` on every resource,
 * but `/admin/me/permissions` returns only the flags a role explicitly carries —
 * it does not expand the wildcard — so `can()` reports false for a super-admin
 * with no per-action rows. Without this short-circuit every gated control would
 * be hidden from the one user certain to be testing it. `ModuleGate` below has
 * always had the equivalent check; this one did not, and no route used it.
 */
export function PermissionGate({
  resource,
  action,
  children,
  fallback = null,
}: PermissionGateProps) {
  const { can, isLoading, isSuperAdmin } = usePermissions()

  if (isLoading) return null
  if (!isSuperAdmin && !can(resource, action)) return <>{fallback}</>

  return <>{children}</>
}

interface PermissionGateAnyProps {
  /** The resource to check permission for */
  resource: string
  /** Multiple actions - user needs at least one */
  actions: string[]
  children: ReactNode
  fallback?: ReactNode
}

/**
 * Renders children if the user has ANY of the specified permissions.
 */
export function PermissionGateAny({
  resource,
  actions,
  children,
  fallback = null,
}: PermissionGateAnyProps) {
  const { canAny, isLoading, isSuperAdmin } = usePermissions()

  if (isLoading) return null
  // Same super-admin reasoning as PermissionGate above.
  if (!isSuperAdmin && !canAny(resource, actions)) return <>{fallback}</>

  return <>{children}</>
}

/**
 * Standard access denied message shown when a user lacks permission to a module.
 */
export function AccessDenied({ module }: { module?: string }) {
  return (
    <Container className="flex flex-col items-center justify-center py-20">
      <Heading level="h1" className="mb-2">
        Access Denied
      </Heading>
      <Text className="text-ui-fg-subtle">
        You do not have permission to access{" "}
        {module ? `the ${module} module` : "this page"}.
      </Text>
      <Text className="text-ui-fg-muted mt-1 text-sm">
        Contact your administrator to request access.
      </Text>
    </Container>
  )
}

interface ModuleGateProps {
  resource: string
  label?: string
  children: ReactNode
}

/**
 * Page-level gate that checks if the user has ANY permission on a resource.
 * Super admins always pass. Shows AccessDenied if the user lacks access.
 */
export function ModuleGate({ resource, label, children }: ModuleGateProps) {
  const { hasModule, isSuperAdmin, isLoading } = usePermissions()

  if (isLoading) return null
  if (!isSuperAdmin && !hasModule(resource)) {
    return <AccessDenied module={label} />
  }

  return <>{children}</>
}
