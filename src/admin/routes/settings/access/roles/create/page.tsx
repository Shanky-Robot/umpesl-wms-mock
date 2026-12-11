import {
  Container,
  Heading,
  Button,
  Text,
  Input,
  Textarea,
  Label,
  Select,
  Switch,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowLeft } from "@medusajs/icons"
import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  PermissionMatrix,
  type ActionConditionsMap,
} from "../../../../../components/permission-matrix"
import { ApprovalLimitIndicator } from "../../../../../components/approval-limit-indicator"
import { APP_FEATURES } from "../../../../../lib/app-features"
import { RoleSummary } from "../../../../../components/role-summary"

const CreateRolePage = () => {
  const navigate = useNavigate()
  const [saving, setSaving] = useState(false)

  // Form state
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [seniorityLevel, setSeniorityLevel] = useState("junior")
  const [approvalLimit, setApprovalLimit] = useState(0)
  const [crossDept, setCrossDept] = useState(false)
  const [highRisk, setHighRisk] = useState(false)

  // Permission matrix
  const [permissions, setPermissions] = useState<
    Record<string, Record<string, boolean>>
  >({})
  const [conditions, setConditions] = useState<ActionConditionsMap>({})

  const handlePermissionsChange = (
    newPerms: Record<string, Record<string, boolean>>,
    newConditions: ActionConditionsMap,
  ) => {
    setPermissions(newPerms)
    setConditions(newConditions)
  }

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast.error("Role name is required")
      return
    }

    setSaving(true)
    try {
      // Build permissions array from matrix
      // New format: conditions are stored per-resource per-action
      const permissionList: Array<{
        resource: string
        action: string
        conditions?: Record<string, unknown>
      }> = []
      for (const [resource, actions] of Object.entries(permissions)) {
        for (const [action, enabled] of Object.entries(actions)) {
          if (enabled) {
            const actionConds = conditions[resource]?.[action]
            const permConditions: Record<string, unknown> = {}
            if (actionConds) {
              for (const [key, value] of Object.entries(actionConds)) {
                if (value !== undefined && value !== null && value !== "") {
                  permConditions[key] = value
                }
              }
            }
            permissionList.push({
              resource,
              action,
              conditions:
                Object.keys(permConditions).length > 0
                  ? permConditions
                  : undefined,
            })
          }
        }
      }

      const response = await fetch("/admin/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || undefined,
          seniority_level: seniorityLevel,
          approval_limit: approvalLimit,
          can_approve_cross_department: crossDept,
          can_approve_high_risk: highRisk,
          permissions: permissionList,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        toast.error(error.message || "Failed to create role")
        return
      }

      toast.success("Role created successfully")
      navigate("/settings/access/roles")
    } catch {
      toast.error("Failed to create role")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-4">
          <Link to="/settings/access/roles">
            <Button variant="transparent" size="small">
              <ArrowLeft />
            </Button>
          </Link>
          <Heading level="h1">Create Role</Heading>
        </div>
        <div className="flex gap-2">
          <Link to="/settings/access/roles">
            <Button variant="secondary">Cancel</Button>
          </Link>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? "Creating..." : "Create Role"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-0 lg:grid-cols-3">
        {/* Main form - 2/3 width */}
        <div className="divide-y lg:col-span-2">
          {/* Basic Info */}
          <div className="px-6 py-4">
            <Heading level="h2" className="mb-4">
              Basic Information
            </Heading>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>
                  Role Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  className="mt-2"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Procurement Manager"
                />
              </div>
              <div>
                <Label>Description</Label>
                <Textarea
                  className="mt-2"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the role's responsibilities..."
                />
              </div>
            </div>
          </div>

          {/* Role Attributes */}
          <div className="px-6 py-4">
            <Heading level="h2" className="mb-4">
              Role Attributes
            </Heading>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Seniority Level</Label>
                <Select
                  value={seniorityLevel}
                  onValueChange={setSeniorityLevel}
                >
                  <Select.Trigger className="mt-2">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="junior">Junior</Select.Item>
                    <Select.Item value="mid">Mid-Level</Select.Item>
                    <Select.Item value="senior">Senior</Select.Item>
                    <Select.Item value="lead">Lead</Select.Item>
                    <Select.Item value="manager">Manager</Select.Item>
                    <Select.Item value="director">Director</Select.Item>
                  </Select.Content>
                </Select>
              </div>
              <div className="flex flex-col gap-4 pt-6">
                <div className="flex items-center justify-between">
                  <Label>Cross-Department Approval</Label>
                  <Switch
                    checked={crossDept}
                    onCheckedChange={setCrossDept}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label>High-Risk Approval</Label>
                  <Switch checked={highRisk} onCheckedChange={setHighRisk} />
                </div>
              </div>
            </div>

            {/* Approval Limit Indicator — hidden while approvals are redesigned */}
            {APP_FEATURES.approvalLimits && (
              <div className="mt-6">
                <ApprovalLimitIndicator
                  value={approvalLimit}
                  onChange={setApprovalLimit}
                  seniorityLevel={seniorityLevel}
                />
              </div>
            )}
          </div>

          {/* Permission Matrix */}
          <div className="px-6 py-4">
            <Heading level="h2" className="mb-4">
              Permissions
            </Heading>
            <Text className="text-ui-fg-subtle mb-4">
              Select which actions this role can perform on each resource. Use
              presets for quick configuration or expand each module for
              fine-grained control with granular conditions.
            </Text>
            <PermissionMatrix
              permissions={permissions}
              conditions={conditions}
              onChange={handlePermissionsChange}
            />
          </div>
        </div>

        {/* Sidebar - 1/3 width */}
        <div className="border-l px-6 py-4">
          <RoleSummary
            name={name}
            seniorityLevel={seniorityLevel}
            approvalLimit={approvalLimit}
            crossDept={crossDept}
            highRisk={highRisk}
            permissions={permissions}
          />
        </div>
      </div>

    </Container>
  )
}

export default CreateRolePage
