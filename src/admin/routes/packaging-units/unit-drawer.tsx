import {
  Button,
  Drawer,
  Input,
  Label,
  Switch,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui"
import { useEffect, useState } from "react"

/**
 * Create or edit a packaging unit (F6.1 S2).
 *
 * Two things are said at entry rather than at the point of refusal:
 *
 * - **the code is permanent once used.** A unit's code appears on picking lists
 *   and invoices; renaming it would change what historical documents appear to
 *   say. Telling somebody after they have typed a new one is a worse experience
 *   than telling them before.
 */

export interface PackagingUnitRow {
  id: string
  code: string
  name: string
  description: string | null
  is_active: boolean
  ladder_count?: number
}

interface UnitDrawerProps {
  open: boolean
  unit: PackagingUnitRow | null
  onClose: () => void
  onSaved: () => void
}

const EMPTY = {
  code: "",
  name: "",
  description: "",
  is_active: true,
}

export function UnitDrawer({ open, unit, onClose, onSaved }: UnitDrawerProps) {
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(
      unit
        ? {
            code: unit.code,
            name: unit.name,
            description: unit.description ?? "",
            is_active: unit.is_active,
          }
        : EMPTY
    )
  }, [unit, open])

  const inUse = (unit?.ladder_count ?? 0) > 0
  const isEdit = Boolean(unit)

  const save = async () => {
    setSaving(true)
    try {
      const response = await fetch(
        isEdit ? `/admin/packaging-units/${unit?.id}` : "/admin/packaging-units",
        {
          method: isEdit ? "PUT" : "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            // The code is omitted entirely on an in-use unit — sending an
            // unchanged value would still be rejected by the immutability guard.
            ...(isEdit && inUse ? {} : { code: form.code.toUpperCase() }),
            name: form.name,
            description: form.description || null,
            is_active: form.is_active,
          }),
        }
      )

      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error?.message ?? "Couldn't save the unit")
      }

      toast.success(isEdit ? "Unit updated" : "Unit created")
      onSaved()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't save")
    } finally {
      setSaving(false)
    }
  }

  const canSave = form.code.trim().length > 0 && form.name.trim().length > 0

  return (
    <Drawer open={open} onOpenChange={(next) => !next && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{isEdit ? "Edit unit" : "Add packaging unit"}</Drawer.Title>
        </Drawer.Header>

        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          <div className="flex flex-col gap-y-2">
            <Label htmlFor="code" size="small" weight="plus">
              Code
            </Label>
            <Input
              id="code"
              value={form.code}
              disabled={inUse}
              placeholder="CASE"
              onChange={(event) =>
                setForm({ ...form, code: event.target.value.toUpperCase() })
              }
            />
            <Text size="small" className="text-ui-fg-subtle">
              {inUse
                ? `Used by ${unit?.ladder_count} ${
                    unit?.ladder_count === 1 ? "product" : "products"
                  } — the code can't be changed.`
                : "Uppercase, and permanent once a product uses it."}
            </Text>
          </div>

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="name" size="small" weight="plus">
              Name
            </Label>
            <Input
              id="name"
              value={form.name}
              placeholder="Case"
              onChange={(event) => setForm({ ...form, name: event.target.value })}
            />
          </div>

          <div className="flex flex-col gap-y-2">
            <Label htmlFor="description" size="small" weight="plus">
              Description
            </Label>
            <Textarea
              id="description"
              value={form.description}
              onChange={(event) =>
                setForm({ ...form, description: event.target.value })
              }
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex flex-col">
              <Label size="small" weight="plus">
                Active
              </Label>
              <Text size="small" className="text-ui-fg-subtle">
                Inactive units stay on existing ladders but can&apos;t be added to new
                ones.
              </Text>
            </div>
            <Switch
              checked={form.is_active}
              onCheckedChange={(checked) =>
                setForm({ ...form, is_active: checked })
              }
            />
          </div>
        </Drawer.Body>

        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={!canSave}>
            {isEdit ? "Save unit" : "Create unit"}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
