import { useEffect, useState } from "react"
import {
  Container,
  Heading,
  Text,
  Button,
  Badge,
  Input,
  Label,
  Select,
  Checkbox,
  toast,
  Toaster,
} from "@medusajs/ui"
import { ArrowLeft } from "@medusajs/icons"
import { useParams, useNavigate } from "react-router-dom"

interface FieldDefinition {
  id: string
  module: string
  field_name: string
  display_name: string
  description: string | null
  field_type: string
  sensitivity: string
  category: string | null
  default_permission: string
  mask_config: {
    type: string
    char?: string
    show_first?: number
    show_last?: number
    custom_mask?: string
  } | null
  is_active: boolean
  sort_order: number
}

const FieldDefinitionDetailPage = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [definition, setDefinition] = useState<FieldDefinition | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Form state
  const [displayName, setDisplayName] = useState("")
  const [description, setDescription] = useState("")
  const [fieldType, setFieldType] = useState("string")
  const [sensitivity, setSensitivity] = useState("internal")
  const [category, setCategory] = useState("")
  const [defaultPermission, setDefaultPermission] = useState("view")
  const [maskType, setMaskType] = useState("full")
  const [maskChar, setMaskChar] = useState("*")
  const [showLast, setShowLast] = useState(0)
  const [isActive, setIsActive] = useState(true)
  const [sortOrder, setSortOrder] = useState(0)

  useEffect(() => {
    const fetchDefinition = async () => {
      try {
        const response = await fetch(`/admin/field-definitions/${id}`)
        const data = await response.json()
        const def = data.definition
        setDefinition(def)

        // Populate form
        setDisplayName(def.display_name)
        setDescription(def.description || "")
        setFieldType(def.field_type)
        setSensitivity(def.sensitivity)
        setCategory(def.category || "")
        setDefaultPermission(def.default_permission)
        setIsActive(def.is_active)
        setSortOrder(def.sort_order)

        if (def.mask_config) {
          setMaskType(def.mask_config.type || "full")
          setMaskChar(def.mask_config.char || "*")
          setShowLast(def.mask_config.show_last || 0)
        }
      } catch {
        toast.error("Failed to load field definition")
      } finally {
        setLoading(false)
      }
    }

    if (id) fetchDefinition()
  }, [id])

  const handleSave = async () => {
    setSaving(true)
    try {
      const maskConfig =
        defaultPermission === "masked"
          ? {
              type: maskType,
              char: maskChar,
              ...(maskType === "partial" ? { show_last: showLast } : {}),
            }
          : null

      const response = await fetch(`/admin/field-definitions/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName,
          description: description || null,
          field_type: fieldType,
          sensitivity,
          category: category || null,
          default_permission: defaultPermission,
          mask_config: maskConfig,
          is_active: isActive,
          sort_order: sortOrder,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.message || "Save failed")
      }

      toast.success("Field definition updated")
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to save",
      )
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <Container className="p-6">
        <Text>Loading...</Text>
      </Container>
    )
  }

  if (!definition) {
    return (
      <Container className="p-6">
        <Text>Field definition not found</Text>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-3">
          <Button
            variant="transparent"
            size="small"
            onClick={() => navigate("/settings/access/field-definitions")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <Heading level="h1">
              {definition.module}.{definition.field_name}
            </Heading>
            <Text className="text-ui-fg-subtle">
              Edit field definition properties
            </Text>
          </div>
        </div>
        <div className="flex gap-2">
          <Badge color={isActive ? "green" : "red"} size="small">
            {isActive ? "Active" : "Inactive"}
          </Badge>
          <Button
            variant="primary"
            size="small"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </div>

      {/* Form */}
      <div className="grid grid-cols-2 gap-6 px-6 py-6">
        {/* Read-only fields */}
        <div>
          <Label className="text-xs">Module</Label>
          <Input value={definition.module} disabled className="mt-1" />
        </div>
        <div>
          <Label className="text-xs">Field Name</Label>
          <Input value={definition.field_name} disabled className="mt-1" />
        </div>

        {/* Editable fields */}
        <div>
          <Label className="text-xs">Display Name</Label>
          <Input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-xs">Description</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
            className="mt-1"
          />
        </div>

        <div>
          <Label className="text-xs">Field Type</Label>
          <Select value={fieldType} onValueChange={setFieldType}>
            <Select.Trigger className="mt-1">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              {[
                "string",
                "number",
                "boolean",
                "date",
                "datetime",
                "json",
                "array",
                "relation",
              ].map((t) => (
                <Select.Item key={t} value={t}>
                  {t}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>

        <div>
          <Label className="text-xs">Sensitivity</Label>
          <Select value={sensitivity} onValueChange={setSensitivity}>
            <Select.Trigger className="mt-1">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="public">Public</Select.Item>
              <Select.Item value="internal">Internal</Select.Item>
              <Select.Item value="confidential">Confidential</Select.Item>
              <Select.Item value="restricted">Restricted</Select.Item>
              <Select.Item value="secret">Secret</Select.Item>
            </Select.Content>
          </Select>
        </div>

        <div>
          <Label className="text-xs">Category</Label>
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g., basic_info, financial, metadata"
            className="mt-1"
          />
        </div>

        <div>
          <Label className="text-xs">Default Permission</Label>
          <Select
            value={defaultPermission}
            onValueChange={setDefaultPermission}
          >
            <Select.Trigger className="mt-1">
              <Select.Value />
            </Select.Trigger>
            <Select.Content>
              <Select.Item value="hidden">Hidden</Select.Item>
              <Select.Item value="masked">Masked</Select.Item>
              <Select.Item value="view">View Only</Select.Item>
              <Select.Item value="edit">Edit</Select.Item>
              <Select.Item value="full">Full</Select.Item>
            </Select.Content>
          </Select>
        </div>

        <div>
          <Label className="text-xs">Sort Order</Label>
          <Input
            type="number"
            value={String(sortOrder)}
            onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
            className="mt-1"
          />
        </div>

        {/* Mask config (shown only when default_permission is masked) */}
        {defaultPermission === "masked" && (
          <>
            <div>
              <Label className="text-xs">Mask Type</Label>
              <Select value={maskType} onValueChange={setMaskType}>
                <Select.Trigger className="mt-1">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value="full">Full (****)</Select.Item>
                  <Select.Item value="partial">
                    Partial (****1234)
                  </Select.Item>
                  <Select.Item value="hash">Hash (a1b2c3...)</Select.Item>
                </Select.Content>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Mask Character</Label>
              <Input
                value={maskChar}
                onChange={(e) => setMaskChar(e.target.value || "*")}
                maxLength={1}
                className="mt-1"
              />
            </div>
            {maskType === "partial" && (
              <div>
                <Label className="text-xs">Show Last N Characters</Label>
                <Input
                  type="number"
                  value={String(showLast)}
                  onChange={(e) => setShowLast(Number(e.target.value) || 0)}
                  className="mt-1"
                />
              </div>
            )}
          </>
        )}

        {/* Active toggle */}
        <div className="col-span-2">
          <label className="flex items-center gap-2">
            <Checkbox
              checked={isActive}
              onCheckedChange={(v) => setIsActive(!!v)}
            />
            <Text className="text-sm">Active</Text>
            <Text className="text-ui-fg-muted text-xs">
              Inactive field definitions are not enforced
            </Text>
          </label>
        </div>
      </div>
    </Container>
  )
}

export default FieldDefinitionDetailPage
