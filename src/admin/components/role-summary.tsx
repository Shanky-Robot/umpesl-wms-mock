import { Badge, Text } from "@medusajs/ui"
import { CheckCircleSolid } from "@medusajs/icons"
import { APP_FEATURES } from "../lib/app-features"

const RESOURCE_LABELS: Record<string, string> = {
  purchase_order: "Purchase Orders",
  vendor: "Vendors",
  contract: "Contracts",
  role: "Roles",
}

const SENIORITY_LABELS: Record<string, string> = {
  junior: "Junior",
  mid: "Mid-Level",
  senior: "Senior",
  lead: "Lead",
  manager: "Manager",
  director: "Director",
}

const SENIORITY_COLORS: Record<
  string,
  "grey" | "blue" | "green" | "orange" | "purple" | "red"
> = {
  junior: "grey",
  mid: "blue",
  senior: "green",
  lead: "orange",
  manager: "purple",
  director: "red",
}

interface RoleSummaryProps {
  name: string
  seniorityLevel: string
  approvalLimit: number
  crossDept: boolean
  highRisk: boolean
  permissions: Record<string, Record<string, boolean>>
}

export function RoleSummary({
  name,
  seniorityLevel,
  approvalLimit,
  crossDept,
  highRisk,
  permissions,
}: RoleSummaryProps) {
  const totalResources = 4 // purchase_order, vendor, contract, role
  const resourcesWithAccess = Object.entries(permissions).filter(
    ([, actions]) => Object.values(actions).some(Boolean),
  )
  const canApprove = resourcesWithAccess.some(([, actions]) => actions.approve)

  const formatLimit = (limit: number) => {
    if (!limit) return "None"
    return `\u20B9${limit.toLocaleString("en-IN")}`
  }

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950 p-4">
      <Text className="mb-3 font-medium">Role Summary</Text>

      <div className="space-y-2 text-sm">
        {/* Name */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">Name:</Text>
          <Text className="font-medium">{name || "Untitled"}</Text>
        </div>

        {/* Modules with access */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">Modules:</Text>
          <Text className="font-medium">
            {resourcesWithAccess.length} of {totalResources}
          </Text>
        </div>

        {/* Seniority */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">Seniority:</Text>
          <Badge
            color={SENIORITY_COLORS[seniorityLevel] || "grey"}
            size="small"
          >
            {SENIORITY_LABELS[seniorityLevel] || seniorityLevel}
          </Badge>
        </div>

        {/* Can approve */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">Can approve:</Text>
          <Text
            className={`font-medium ${canApprove ? "text-green-600 dark:text-green-400" : "text-ui-fg-subtle"}`}
          >
            {canApprove ? "Yes" : "No"}
          </Text>
        </div>

        {/* Approval limit — hidden while approvals are redesigned */}
        {APP_FEATURES.approvalLimits && canApprove && (
          <div className="flex items-center justify-between">
            <Text className="text-ui-fg-subtle">Approval limit:</Text>
            <Text className="font-medium">{formatLimit(approvalLimit)}</Text>
          </div>
        )}

        {/* Cross-department */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">Cross-department:</Text>
          <Text
            className={`font-medium ${crossDept ? "text-green-600 dark:text-green-400" : "text-ui-fg-subtle"}`}
          >
            {crossDept ? "Allowed" : "Restricted"}
          </Text>
        </div>

        {/* High-risk */}
        <div className="flex items-center justify-between">
          <Text className="text-ui-fg-subtle">High-risk:</Text>
          <Text
            className={`font-medium ${highRisk ? "text-green-600 dark:text-green-400" : "text-ui-fg-subtle"}`}
          >
            {highRisk ? "Allowed" : "Restricted"}
          </Text>
        </div>
      </div>

      {/* Capabilities list */}
      {resourcesWithAccess.length > 0 && (
        <div className="mt-4 border-t border-blue-200 dark:border-blue-800 pt-3">
          <Text className="text-ui-fg-subtle mb-2 text-xs">
            This role can:
          </Text>
          <ul className="space-y-1 text-xs">
            {resourcesWithAccess.slice(0, 5).map(([resourceId, actions]) => {
              const enabledActions = Object.entries(actions)
                .filter(([, v]) => v)
                .map(([k]) => k)
              return (
                <li key={resourceId} className="flex items-center gap-1">
                  <CheckCircleSolid className="h-3 w-3 text-green-500 dark:text-green-400" />
                  <span>
                    {RESOURCE_LABELS[resourceId] || resourceId}:{" "}
                    {enabledActions.join(", ")}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
