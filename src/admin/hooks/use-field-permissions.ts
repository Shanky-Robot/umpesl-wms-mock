import { useState, useEffect, useCallback, useMemo, useRef } from "react"

export interface FieldPermission {
  fieldName: string
  canView: boolean
  canEdit: boolean
  isMasked: boolean
  permission: "hidden" | "masked" | "view" | "edit" | "full"
  maskConfig?: {
    type: "full" | "partial" | "hash" | "custom"
    char?: string
    show_first?: number
    show_last?: number
    custom_mask?: string
  } | null
}

interface FieldPermissionsResponse {
  user_id: string
  module: string
  roles: Array<{ id: string; name: string }>
  permissions: FieldPermission[]
}

interface UseFieldPermissionsReturn {
  permissions: Map<string, FieldPermission>
  loading: boolean
  error: string | null
  canView: (fieldName: string) => boolean
  canEdit: (fieldName: string) => boolean
  isMasked: (fieldName: string) => boolean
  isHidden: (fieldName: string) => boolean
  getPermission: (fieldName: string) => FieldPermission | undefined
  editableFields: string[]
  viewOnlyFields: string[]
  hiddenFields: string[]
  refresh: () => void
}

// Per-module in-memory cache shared across hook instances
const moduleCache = new Map<
  string,
  { data: FieldPermissionsResponse; timestamp: number }
>()
const CACHE_TTL = 60_000 // 1 minute

export function useFieldPermissions(
  module: string,
): UseFieldPermissionsReturn {
  const [data, setData] = useState<FieldPermissionsResponse | null>(
    moduleCache.get(module)?.data || null,
  )
  const [loading, setLoading] = useState(!moduleCache.has(module))
  const [error, setError] = useState<string | null>(null)
  const fetchingRef = useRef(false)

  const fetchPermissions = useCallback(
    async (force = false) => {
      // Use cache if valid and not forced
      const cached = moduleCache.get(module)
      if (!force && cached && Date.now() - cached.timestamp < CACHE_TTL) {
        setData(cached.data)
        setLoading(false)
        return
      }

      // Prevent concurrent fetches
      if (fetchingRef.current) return
      fetchingRef.current = true

      setLoading(true)
      try {
        const response = await fetch(
          `/admin/me/field-permissions?module=${encodeURIComponent(module)}`,
        )
        if (!response.ok) {
          if (response.status === 401) {
            setError("Not authenticated")
            return
          }
          throw new Error(
            `Failed to fetch field permissions: ${response.status}`,
          )
        }

        const result: FieldPermissionsResponse = await response.json()
        moduleCache.set(module, { data: result, timestamp: Date.now() })
        setData(result)
        setError(null)
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error")
      } finally {
        setLoading(false)
        fetchingRef.current = false
      }
    },
    [module],
  )

  useEffect(() => {
    fetchPermissions()
  }, [fetchPermissions])

  const permissionsMap = useMemo(() => {
    const map = new Map<string, FieldPermission>()
    if (data?.permissions) {
      for (const perm of data.permissions) {
        map.set(perm.fieldName, perm)
      }
    }
    return map
  }, [data])

  const canView = useCallback(
    (fieldName: string): boolean => {
      const perm = permissionsMap.get(fieldName)
      return perm?.canView ?? true
    },
    [permissionsMap],
  )

  const canEdit = useCallback(
    (fieldName: string): boolean => {
      const perm = permissionsMap.get(fieldName)
      return perm?.canEdit ?? false
    },
    [permissionsMap],
  )

  const isMasked = useCallback(
    (fieldName: string): boolean => {
      const perm = permissionsMap.get(fieldName)
      return perm?.isMasked ?? false
    },
    [permissionsMap],
  )

  const isHidden = useCallback(
    (fieldName: string): boolean => {
      const perm = permissionsMap.get(fieldName)
      return perm?.permission === "hidden"
    },
    [permissionsMap],
  )

  const getPermission = useCallback(
    (fieldName: string): FieldPermission | undefined => {
      return permissionsMap.get(fieldName)
    },
    [permissionsMap],
  )

  const editableFields = useMemo(() => {
    return Array.from(permissionsMap.entries())
      .filter(([, p]) => p.canEdit)
      .map(([name]) => name)
  }, [permissionsMap])

  const viewOnlyFields = useMemo(() => {
    return Array.from(permissionsMap.entries())
      .filter(([, p]) => p.canView && !p.canEdit)
      .map(([name]) => name)
  }, [permissionsMap])

  const hiddenFields = useMemo(() => {
    return Array.from(permissionsMap.entries())
      .filter(([, p]) => p.permission === "hidden")
      .map(([name]) => name)
  }, [permissionsMap])

  const refresh = useCallback(() => {
    moduleCache.delete(module)
    fetchPermissions(true)
  }, [module, fetchPermissions])

  return {
    permissions: permissionsMap,
    loading,
    error,
    canView,
    canEdit,
    isMasked,
    isHidden,
    getPermission,
    editableFields,
    viewOnlyFields,
    hiddenFields,
    refresh,
  }
}

/** Invalidate the cache for a specific module or all modules */
export function invalidateFieldPermissionsCache(module?: string) {
  if (module) {
    moduleCache.delete(module)
  } else {
    moduleCache.clear()
  }
}
