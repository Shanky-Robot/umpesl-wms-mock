import { useState, useEffect, useCallback, useRef } from "react"

interface UserPermissions {
  [resource: string]: {
    [action: string]: boolean
  }
}

interface UserAttributes {
  department?: string
  seniority_level?: string
  approval_limit?: number
  can_approve_cross_department?: boolean
  can_approve_high_risk?: boolean
}

interface RoleInfo {
  id: string
  name: string
}

interface PermissionsResponse {
  user_id: string
  roles: RoleInfo[]
  permissions: UserPermissions
  attributes: UserAttributes
}

interface UsePermissionsReturn {
  // Surfaces the authenticated user's id alongside the permission set.
  // Needed by surfaces that personalize a third-party SDK call (e.g. the
  // Novu provider's `subscriber` prop).
  userId: string | null
  permissions: UserPermissions | null
  attributes: UserAttributes | null
  roles: RoleInfo[]
  isLoading: boolean
  error: string | null
  can: (resource: string, action: string) => boolean
  canAny: (resource: string, actions: string[]) => boolean
  canAll: (resource: string, actions: string[]) => boolean
  hasModule: (resource: string) => boolean
  isSuperAdmin: boolean
  refresh: () => void
}

// Simple in-memory cache shared across hook instances
let cachedData: PermissionsResponse | null = null
let cacheTimestamp = 0
const CACHE_TTL = 60_000 // 1 minute

export function usePermissions(): UsePermissionsReturn {
  const [data, setData] = useState<PermissionsResponse | null>(cachedData)
  const [isLoading, setIsLoading] = useState(!cachedData)
  const [error, setError] = useState<string | null>(null)
  const fetchingRef = useRef(false)

  const fetchPermissions = useCallback(async (force = false) => {
    // Use cache if valid and not forced
    if (!force && cachedData && Date.now() - cacheTimestamp < CACHE_TTL) {
      setData(cachedData)
      setIsLoading(false)
      return
    }

    // Prevent concurrent fetches
    if (fetchingRef.current) return
    fetchingRef.current = true

    setIsLoading(true)
    try {
      const response = await fetch("/admin/me/permissions")
      if (!response.ok) {
        if (response.status === 401) {
          setError("Not authenticated")
          return
        }
        throw new Error(`Failed to fetch permissions: ${response.status}`)
      }

      const result: PermissionsResponse = await response.json()
      cachedData = result
      cacheTimestamp = Date.now()
      setData(result)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setIsLoading(false)
      fetchingRef.current = false
    }
  }, [])

  useEffect(() => {
    fetchPermissions()
  }, [fetchPermissions])

  const can = useCallback(
    (resource: string, action: string): boolean => {
      if (!data?.permissions) return false
      return data.permissions[resource]?.[action] === true
    },
    [data],
  )

  const canAny = useCallback(
    (resource: string, actions: string[]): boolean => {
      return actions.some((action) => can(resource, action))
    },
    [can],
  )

  const canAll = useCallback(
    (resource: string, actions: string[]): boolean => {
      return actions.every((action) => can(resource, action))
    },
    [can],
  )

  const hasModule = useCallback(
    (resource: string): boolean => {
      if (!data?.permissions) return false
      // User has access to a module if they have ANY action on that resource
      const resourcePerms = data.permissions[resource]
      if (!resourcePerms) return false
      return Object.values(resourcePerms).some((v) => v === true)
    },
    [data],
  )

  const isSuperAdmin = data?.roles?.some((r) => r.name === "super_admin") ?? false

  const refresh = useCallback(() => {
    cachedData = null
    cacheTimestamp = 0
    fetchPermissions(true)
  }, [fetchPermissions])

  return {
    userId: data?.user_id ?? null,
    permissions: data?.permissions || null,
    attributes: data?.attributes || null,
    roles: data?.roles || [],
    isLoading,
    error,
    can,
    canAny,
    canAll,
    hasModule,
    isSuperAdmin,
    refresh,
  }
}
