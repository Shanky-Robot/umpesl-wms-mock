import { useState, useMemo } from "react"
import { Badge, Button, Checkbox, Input, Label, Select, Text, Tooltip } from "@medusajs/ui"
import { ChevronDown, ChevronUpMini, InformationCircle } from "@medusajs/icons"
import {
  MODULE_DEFINITIONS,
  getActionConditionFields,
} from "../config/module-actions"
import type { ConditionFieldDef } from "../../types/permissions"

const PRESETS = [
  { id: "none", label: "No Access", actions: [] as string[], color: "grey" as const },
  { id: "view_only", label: "View Only", actions: ["read"], color: "blue" as const },
  {
    id: "contributor",
    label: "Contributor",
    actions: ["read", "create", "update"],
    color: "green" as const,
  },
  {
    id: "manager",
    label: "Manager",
    actions: ["read", "create", "update", "delete", "approve", "reject"],
    color: "purple" as const,
  },
  {
    id: "full",
    label: "Full Access",
    actions: [] as string[], // computed per module
    color: "orange" as const,
  },
]

/** Per-action conditions: { [resource]: { [action]: { [condKey]: value } } } */
export type ActionConditionsMap = Record<
  string,
  Record<string, Record<string, unknown>>
>

interface PermissionMatrixProps {
  permissions: Record<string, Record<string, boolean>>
  conditions: ActionConditionsMap
  onChange: (
    perms: Record<string, Record<string, boolean>>,
    conditions: ActionConditionsMap,
  ) => void
  disabled?: boolean
}

export function PermissionMatrix({
  permissions,
  conditions,
  onChange,
  disabled = false,
}: PermissionMatrixProps) {
  const [expandedResources, setExpandedResources] = useState<Set<string>>(
    new Set(),
  )
  const [expandedActions, setExpandedActions] = useState<Set<string>>(
    new Set(),
  )
  const [selectedResources, setSelectedResources] = useState<Set<string>>(
    new Set(),
  )

  const modulesByCategory = useMemo(() => {
    const grouped: Record<string, typeof MODULE_DEFINITIONS> = {}
    MODULE_DEFINITIONS.forEach((m) => {
      if (!grouped[m.category]) grouped[m.category] = []
      grouped[m.category].push(m)
    })
    return grouped
  }, [])

  const hasAction = (resourceId: string, actionId: string): boolean => {
    return permissions[resourceId]?.[actionId] || false
  }

  const getResourceActionCount = (resourceId: string): number => {
    const perms = permissions[resourceId]
    if (!perms) return 0
    return Object.values(perms).filter(Boolean).length
  }

  const toggleAction = (resourceId: string, actionId: string) => {
    if (disabled) return
    const current = permissions[resourceId] || {}
    const isEnabled = current[actionId]
    const newPerms = {
      ...permissions,
      [resourceId]: { ...current, [actionId]: !isEnabled },
    }

    // When enabling an action, apply default conditions
    let newConditions = conditions
    if (!isEnabled) {
      const mod = MODULE_DEFINITIONS.find((m) => m.id === resourceId)
      const actionDef = mod?.actions.find((a) => a.id === actionId)
      if (actionDef?.defaultConditions) {
        newConditions = {
          ...conditions,
          [resourceId]: {
            ...(conditions[resourceId] || {}),
            [actionId]: {
              ...(conditions[resourceId]?.[actionId] || {}),
              ...actionDef.defaultConditions,
            },
          },
        }
      }
    }

    onChange(newPerms, newConditions)
  }

  const applyPreset = (resourceId: string, presetId: string) => {
    if (disabled) return
    const mod = MODULE_DEFINITIONS.find((m) => m.id === resourceId)
    if (!mod) return

    const preset = PRESETS.find((p) => p.id === presetId)
    if (!preset) return

    const allModActions = mod.actions.map((a) => a.id)
    const presetActions =
      presetId === "full" ? allModActions : preset.actions

    const newActions: Record<string, boolean> = {}
    allModActions.forEach((id) => {
      newActions[id] = presetActions.includes(id)
    })

    const newPerms = { ...permissions, [resourceId]: newActions }

    // Apply default conditions for newly enabled actions
    const newConditions = { ...conditions }
    if (!newConditions[resourceId]) newConditions[resourceId] = {}
    for (const actionDef of mod.actions) {
      if (
        newActions[actionDef.id] &&
        actionDef.defaultConditions &&
        !newConditions[resourceId][actionDef.id]
      ) {
        newConditions[resourceId][actionDef.id] = {
          ...actionDef.defaultConditions,
        }
      }
    }

    onChange(newPerms, newConditions)
  }

  const getActivePreset = (resourceId: string): string => {
    const perms = permissions[resourceId]
    if (!perms) return "none"

    const mod = MODULE_DEFINITIONS.find((m) => m.id === resourceId)
    if (!mod) return "custom"

    const enabledActions = new Set(
      Object.entries(perms)
        .filter(([, v]) => v)
        .map(([k]) => k),
    )

    if (enabledActions.size === 0) return "none"

    const allModActions = mod.actions.map((a) => a.id)
    if (
      enabledActions.size === allModActions.length &&
      allModActions.every((a) => enabledActions.has(a))
    ) {
      return "full"
    }

    for (const preset of PRESETS) {
      if (preset.id === "none" || preset.id === "full") continue
      // Only consider preset actions that actually exist in this module
      const effectiveActions = preset.actions.filter((a) =>
        allModActions.includes(a),
      )
      const effectiveSet = new Set(effectiveActions)
      if (
        effectiveSet.size === enabledActions.size &&
        [...effectiveSet].every((a) => enabledActions.has(a))
      ) {
        return preset.id
      }
    }
    return "custom"
  }

  const toggleResourceExpand = (resourceId: string) => {
    const newExpanded = new Set(expandedResources)
    if (newExpanded.has(resourceId)) {
      newExpanded.delete(resourceId)
    } else {
      newExpanded.add(resourceId)
    }
    setExpandedResources(newExpanded)
  }

  const toggleActionExpand = (key: string) => {
    const newExpanded = new Set(expandedActions)
    if (newExpanded.has(key)) {
      newExpanded.delete(key)
    } else {
      newExpanded.add(key)
    }
    setExpandedActions(newExpanded)
  }

  const toggleResourceSelect = (resourceId: string, checked: boolean) => {
    const newSelected = new Set(selectedResources)
    if (checked) {
      newSelected.add(resourceId)
    } else {
      newSelected.delete(resourceId)
    }
    setSelectedResources(newSelected)
  }

  const toggleSelectAll = () => {
    if (selectedResources.size === MODULE_DEFINITIONS.length) {
      setSelectedResources(new Set())
    } else {
      setSelectedResources(new Set(MODULE_DEFINITIONS.map((m) => m.id)))
    }
  }

  const applyBulkPreset = (presetId: string) => {
    if (disabled || selectedResources.size === 0) return

    // Accumulate all changes before calling onChange once
    let newPerms = { ...permissions }
    const newConditions = { ...conditions }

    selectedResources.forEach((resourceId) => {
      const mod = MODULE_DEFINITIONS.find((m) => m.id === resourceId)
      if (!mod) return
      const preset = PRESETS.find((p) => p.id === presetId)
      if (!preset) return

      const allModActions = mod.actions.map((a) => a.id)
      const presetActions = presetId === "full" ? allModActions : preset.actions
      const newActions: Record<string, boolean> = {}
      allModActions.forEach((id) => {
        newActions[id] = presetActions.includes(id)
      })

      newPerms = { ...newPerms, [resourceId]: newActions }

      if (!newConditions[resourceId]) newConditions[resourceId] = {}
      for (const actionDef of mod.actions) {
        if (
          newActions[actionDef.id] &&
          actionDef.defaultConditions &&
          !newConditions[resourceId][actionDef.id]
        ) {
          newConditions[resourceId][actionDef.id] = {
            ...actionDef.defaultConditions,
          }
        }
      }
    })

    onChange(newPerms, newConditions)
    setSelectedResources(new Set())
  }

  const updateConditionValue = (
    resourceId: string,
    actionId: string,
    key: string,
    value: unknown,
  ) => {
    if (disabled) return
    const current = conditions[resourceId]?.[actionId] || {}
    const updated = { ...current, [key]: value }
    // Remove undefined values
    if (value === undefined || value === null || value === "") {
      delete updated[key]
    }
    onChange(permissions, {
      ...conditions,
      [resourceId]: {
        ...(conditions[resourceId] || {}),
        [actionId]: updated,
      },
    })
  }

  // Stats
  const stats = useMemo(() => {
    const total = MODULE_DEFINITIONS.length
    const withAccess = MODULE_DEFINITIONS.filter(
      (m) => getResourceActionCount(m.id) > 0,
    ).length
    return { total, withAccess, noAccess: total - withAccess }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permissions])

  return (
    <div className="space-y-4">
      {/* Header with stats */}
      <div className="flex items-center justify-between">
        <Text className="text-ui-fg-base font-medium">Module Permissions</Text>
        <div className="flex items-center gap-4 text-sm">
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded-full bg-green-500 dark:bg-green-400" />
            <Text className="text-ui-fg-subtle text-xs">
              {stats.withAccess} with access
            </Text>
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded-full bg-gray-300 dark:bg-gray-600" />
            <Text className="text-ui-fg-subtle text-xs">
              {stats.noAccess} no access
            </Text>
          </span>
        </div>
      </div>

      {/* Bulk actions */}
      {!disabled && (
        <div className="bg-ui-bg-subtle flex items-center gap-2 rounded-lg p-3">
          <Checkbox
            checked={selectedResources.size === MODULE_DEFINITIONS.length}
            onCheckedChange={toggleSelectAll}
          />
          <Text className="text-ui-fg-subtle text-sm">
            {selectedResources.size > 0
              ? `${selectedResources.size} selected`
              : "Select modules for bulk actions"}
          </Text>

          {selectedResources.size > 0 && (
            <div className="ml-auto flex gap-1">
              {PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="small"
                  variant="secondary"
                  onClick={() => applyBulkPreset(preset.id)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Permission matrix by category */}
      {Object.entries(modulesByCategory).map(([category, modules]) => (
        <div key={category} className="overflow-hidden rounded-lg border">
          <div className="bg-ui-bg-subtle px-4 py-2 text-sm font-medium">
            {category}
          </div>

          {modules.map((mod) => {
            const activePreset = getActivePreset(mod.id)
            const isExpanded = expandedResources.has(mod.id)
            const actionCount = getResourceActionCount(mod.id)

            return (
              <div
                key={mod.id}
                className={`border-t ${actionCount > 0 ? "bg-ui-bg-base" : "bg-ui-bg-subtle/50"}`}
              >
                {/* Module row */}
                <div className="flex items-center gap-3 p-3">
                  {!disabled && (
                    <Checkbox
                      checked={selectedResources.has(mod.id)}
                      onCheckedChange={(checked) =>
                        toggleResourceSelect(mod.id, !!checked)
                      }
                    />
                  )}

                  <div className="min-w-[160px] flex-1">
                    <div className="flex items-center gap-2">
                      <Text className="font-medium">{mod.label}</Text>
                      {actionCount > 0 && (
                        <Badge color="green" size="small">
                          {actionCount} action{actionCount !== 1 ? "s" : ""}
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Quick preset buttons */}
                  <div className="flex gap-1">
                    {PRESETS.map((preset) => (
                      <Tooltip
                        key={preset.id}
                        content={`${preset.label}: ${preset.id === "full" ? "all actions" : preset.actions.length === 0 ? "no actions" : preset.actions.join(", ")}`}
                      >
                        <button
                          onClick={() => applyPreset(mod.id, preset.id)}
                          disabled={disabled}
                          className={`rounded px-2 py-1 text-xs transition-all ${
                            activePreset === preset.id
                              ? preset.color === "grey"
                                ? "bg-gray-500 text-white dark:bg-gray-600"
                                : preset.color === "blue"
                                  ? "bg-blue-500 text-white dark:bg-blue-600"
                                  : preset.color === "green"
                                    ? "bg-green-500 text-white dark:bg-green-600"
                                    : preset.color === "purple"
                                      ? "bg-purple-500 text-white dark:bg-purple-600"
                                      : "bg-orange-500 text-white dark:bg-orange-600"
                              : "bg-ui-bg-subtle hover:bg-ui-bg-subtle-hover"
                          } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                        >
                          {preset.label}
                        </button>
                      </Tooltip>
                    ))}
                  </div>

                  <button
                    onClick={() => toggleResourceExpand(mod.id)}
                    className="text-ui-fg-subtle hover:text-ui-fg-base cursor-pointer p-1"
                  >
                    {isExpanded ? <ChevronUpMini /> : <ChevronDown />}
                  </button>
                </div>

                {/* Expanded detail */}
                {isExpanded && (
                  <div className="bg-ui-bg-subtle border-t px-4 pb-4 pt-2">
                    <Text className="mb-2 text-sm font-medium">
                      Actions & Conditions:
                    </Text>

                    <div className="space-y-2">
                      {mod.actions.map((actionDef) => {
                        const isEnabled = hasAction(mod.id, actionDef.id)
                        const condFields = getActionConditionFields(
                          mod.id,
                          actionDef.id,
                        )
                        const hasConditions =
                          condFields.length > 0 && isEnabled
                        const actionKey = `${mod.id}:${actionDef.id}`
                        const isActionExpanded =
                          expandedActions.has(actionKey)

                        return (
                          <div
                            key={actionDef.id}
                            className={`rounded-lg border transition-all ${
                              isEnabled
                                ? "border-blue-300 bg-blue-50 dark:border-blue-700 dark:bg-blue-950"
                                : "border-ui-border-base bg-ui-bg-base"
                            }`}
                          >
                            {/* Action header */}
                            <div className="flex items-center gap-2 px-3 py-2">
                              <Checkbox
                                checked={isEnabled}
                                onCheckedChange={() =>
                                  toggleAction(mod.id, actionDef.id)
                                }
                                disabled={disabled}
                              />
                              <div className="flex-1">
                                <span className="text-sm font-medium">
                                  {actionDef.label}
                                </span>
                                <span className="text-ui-fg-subtle ml-2 text-xs">
                                  {actionDef.description}
                                </span>
                              </div>
                              {hasConditions && (
                                <button
                                  onClick={() =>
                                    toggleActionExpand(actionKey)
                                  }
                                  className="text-ui-fg-subtle hover:text-ui-fg-base flex items-center gap-1 text-xs"
                                >
                                  <InformationCircle className="h-3.5 w-3.5" />
                                  {condFields.length} condition
                                  {condFields.length !== 1 ? "s" : ""}
                                  {isActionExpanded ? (
                                    <ChevronUpMini className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>

                            {/* Condition fields */}
                            {hasConditions && isActionExpanded && (
                              <div className="border-t border-blue-200 dark:border-blue-800 px-3 pb-3 pt-2">
                                <div className="grid grid-cols-2 gap-3">
                                  {condFields.map((field) => (
                                    <ConditionField
                                      key={field.key}
                                      field={field}
                                      value={
                                        conditions[mod.id]?.[
                                          actionDef.id
                                        ]?.[field.key]
                                      }
                                      onChange={(v) =>
                                        updateConditionValue(
                                          mod.id,
                                          actionDef.id,
                                          field.key,
                                          v,
                                        )
                                      }
                                      disabled={disabled}
                                    />
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

// ==================== Condition Field Renderer ====================

function ConditionField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: ConditionFieldDef
  value: unknown
  onChange: (v: unknown) => void
  disabled: boolean
}) {
  switch (field.type) {
    case "number":
      return (
        <div>
          <Label className="text-xs">
            {field.label}
            {field.unit && (
              <span className="text-ui-fg-muted ml-1">({field.unit})</span>
            )}
          </Label>
          <div className="mt-1 flex items-center gap-1">
            {field.unit === "INR" && (
              <span className="text-xs">&#x20B9;</span>
            )}
            <Input
              type="number"
              size="small"
              value={value !== undefined && value !== null ? String(value) : ""}
              onChange={(e) =>
                onChange(e.target.value ? Number(e.target.value) : undefined)
              }
              placeholder={field.placeholder || "No limit"}
              disabled={disabled}
            />
          </div>
          <Text className="text-ui-fg-muted mt-0.5 text-[10px]">
            {field.description}
          </Text>
        </div>
      )

    case "boolean":
      return (
        <label className="flex items-start gap-2 pt-1">
          <Checkbox
            checked={value === true}
            onCheckedChange={(v) => onChange(!!v)}
            disabled={disabled}
          />
          <div>
            <span className="text-sm">{field.label}</span>
            <Text className="text-ui-fg-muted text-[10px]">
              {field.description}
            </Text>
          </div>
        </label>
      )

    case "select":
      return (
        <div>
          <Label className="text-xs">{field.label}</Label>
          <Select
            value={(value as string) || "__none__"}
            onValueChange={(v) => onChange(v === "__none__" ? undefined : v)}
          >
            <Select.Trigger className="mt-1">
              <Select.Value placeholder="Not set" />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="__none__">Not set</Select.Item>
              {field.options?.map((opt) => (
                <Select.Item key={opt.value} value={opt.value}>
                  {opt.label}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
          <Text className="text-ui-fg-muted mt-0.5 text-[10px]">
            {field.description}
          </Text>
        </div>
      )

    case "multi-select":
      return (
        <div>
          <Label className="text-xs">{field.label}</Label>
          <div className="mt-1 flex flex-wrap gap-1">
            {field.options?.map((opt) => {
              const selected = Array.isArray(value) && value.includes(opt.value)
              return (
                <button
                  key={opt.value}
                  onClick={() => {
                    if (disabled) return
                    const current = Array.isArray(value) ? value : []
                    if (selected) {
                      onChange(current.filter((v: string) => v !== opt.value))
                    } else {
                      onChange([...current, opt.value])
                    }
                  }}
                  disabled={disabled}
                  className={`rounded-full border px-2 py-0.5 text-[10px] transition-all ${
                    selected
                      ? "border-blue-400 bg-blue-100 dark:border-blue-600 dark:bg-blue-900"
                      : "border-ui-border-base bg-ui-bg-base hover:border-ui-border-strong"
                  } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
          <Text className="text-ui-fg-muted mt-0.5 text-[10px]">
            {field.description}
          </Text>
        </div>
      )

    case "string":
      return (
        <div>
          <Label className="text-xs">{field.label}</Label>
          <Input
            size="small"
            className="mt-1"
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value || undefined)}
            placeholder={field.placeholder}
            disabled={disabled}
          />
          <Text className="text-ui-fg-muted mt-0.5 text-[10px]">
            {field.description}
          </Text>
        </div>
      )

    case "string-array":
      return (
        <div>
          <Label className="text-xs">{field.label}</Label>
          <Input
            size="small"
            className="mt-1"
            value={Array.isArray(value) ? value.join(", ") : ""}
            onChange={(e) => {
              const val = e.target.value
              onChange(
                val
                  ? val
                      .split(",")
                      .map((s: string) => s.trim())
                      .filter(Boolean)
                  : undefined,
              )
            }}
            placeholder={field.placeholder}
            disabled={disabled}
          />
          <Text className="text-ui-fg-muted mt-0.5 text-[10px]">
            {field.description}
          </Text>
        </div>
      )

    default:
      return null
  }
}
