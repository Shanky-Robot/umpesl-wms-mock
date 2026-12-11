import {
  Button,
  Container,
  Heading,
  IconButton,
  Input,
  Label,
  Select,
  Text,
  Textarea,
  Toaster,
  toast,
} from "@medusajs/ui"
import { ArrowLeft, Trash } from "@medusajs/icons"
import { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"

import { useDistributionLookups } from "../../../hooks/use-distribution-lookups"

/**
 * Raise an indent (F4.1 FR-11).
 *
 * Created as a DRAFT. Submitting is a separate act on the detail page, because
 * raising a request and committing it to the warehouse are separately grantable
 * (SC-5) — and because someone building a long request should be able to stop
 * halfway without it being visible to the warehouse.
 *
 * No `quantity_approved` field here, deliberately: the store asks, the warehouse
 * decides. Offering the field would misrepresent whose decision it is.
 */

interface LineDraft {
  inventory_item_id: string
  quantity_requested: string
}

const emptyLine = (): LineDraft => ({
  inventory_item_id: "",
  quantity_requested: "",
})

const CreateIndentPage = () => {
  const navigate = useNavigate()
  const { warehouses, stores, items, loading: lookupsLoading } =
    useDistributionLookups()

  const [storeId, setStoreId] = useState("")
  const [warehouseId, setWarehouseId] = useState("")
  const [requiredBy, setRequiredBy] = useState("")
  const [notes, setNotes] = useState("")
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()])
  const [submitting, setSubmitting] = useState(false)

  /**
   * Default the warehouse from the store's `parent_location_id` — the supplying
   * warehouse is a property of the store, so making the user restate it invites
   * them to pick the wrong one.
   */
  useEffect(() => {
    if (!storeId) {
      return
    }
    const store = stores.find((s) => s.stock_location_id === storeId)
    if (store?.parent_location_id) {
      setWarehouseId(store.parent_location_id)
    }
  }, [storeId, stores])

  const updateLine = (index: number, patch: Partial<LineDraft>): void => {
    setLines((current) =>
      current.map((line, i) => (i === index ? { ...line, ...patch } : line))
    )
  }

  const removeLine = (index: number): void => {
    setLines((current) => current.filter((_, i) => i !== index))
  }

  const handleSubmit = async (): Promise<void> => {
    if (!storeId || !warehouseId) {
      toast.error("Pick a store and a warehouse")
      return
    }

    const validLines = lines
      .filter((line) => line.inventory_item_id && Number(line.quantity_requested) > 0)
      .map((line) => ({
        inventory_item_id: line.inventory_item_id,
        quantity_requested: Number(line.quantity_requested),
      }))

    if (validLines.length === 0) {
      toast.error("Add at least one item with a quantity")
      return
    }

    const duplicates = new Set<string>()
    const seen = new Set<string>()
    for (const line of validLines) {
      if (seen.has(line.inventory_item_id)) {
        duplicates.add(line.inventory_item_id)
      }
      seen.add(line.inventory_item_id)
    }
    if (duplicates.size) {
      // The approve and receive paths key by item, so the same item twice would
      // make "how much was approved?" ambiguous.
      toast.error("The same item appears more than once")
      return
    }

    setSubmitting(true)
    try {
      const response = await fetch("/admin/indents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          store_location_id: storeId,
          warehouse_location_id: warehouseId,
          required_by_date: requiredBy || undefined,
          notes: notes || undefined,
          lines: validLines,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not create the indent")
        return
      }

      toast.success(`Indent ${data.indent.indent_number} created`)
      navigate(`/indents/${data.indent.id}`)
    } catch {
      toast.error("Could not create the indent")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="flex items-center gap-3 px-6 py-4">
        <Link to="/indents">
          <IconButton variant="transparent">
            <ArrowLeft />
          </IconButton>
        </Link>
        <div>
          <Heading level="h1">Raise Indent</Heading>
          <Text className="text-ui-fg-subtle">
            Request stock from the warehouse. Saved as a draft until you submit it
          </Text>
        </div>
      </div>

      <div className="grid gap-4 px-6 py-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="store">Store</Label>
          <Select value={storeId} onValueChange={setStoreId} disabled={lookupsLoading}>
            <Select.Trigger id="store">
              <Select.Value placeholder="Select a store" />
            </Select.Trigger>
            <Select.Content>
              {stores.map((store) => (
                <Select.Item
                  key={store.stock_location_id}
                  value={store.stock_location_id}
                >
                  {store.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="warehouse">Warehouse</Label>
          <Select
            value={warehouseId}
            onValueChange={setWarehouseId}
            disabled={lookupsLoading}
          >
            <Select.Trigger id="warehouse">
              <Select.Value placeholder="Select a warehouse" />
            </Select.Trigger>
            <Select.Content>
              {warehouses.map((warehouse) => (
                <Select.Item
                  key={warehouse.stock_location_id}
                  value={warehouse.stock_location_id}
                >
                  {warehouse.name}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="required-by">Required by (optional)</Label>
          <Input
            id="required-by"
            type="date"
            value={requiredBy}
            onChange={(event) => setRequiredBy(event.target.value)}
          />
        </div>

        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor="notes">Notes (optional)</Label>
          <Textarea
            id="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Anything the warehouse should know"
          />
        </div>
      </div>

      <div className="px-6 py-6">
        <div className="mb-4 flex items-center justify-between">
          <Heading level="h2">Items</Heading>
          <Button
            variant="secondary"
            size="small"
            onClick={() => setLines((current) => [...current, emptyLine()])}
          >
            Add line
          </Button>
        </div>

        <div className="flex flex-col gap-3">
          {lines.map((line, index) => (
            <div key={index} className="flex items-end gap-3">
              <div className="flex flex-1 flex-col gap-2">
                <Label htmlFor={`item-${index}`}>Item</Label>
                <Select
                  value={line.inventory_item_id}
                  onValueChange={(value) =>
                    updateLine(index, { inventory_item_id: value })
                  }
                  disabled={lookupsLoading}
                >
                  <Select.Trigger id={`item-${index}`}>
                    <Select.Value placeholder="Select an item" />
                  </Select.Trigger>
                  <Select.Content>
                    {items.map((item) => (
                      <Select.Item key={item.id} value={item.id}>
                        {item.sku ?? item.title ?? item.id}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>

              <div className="flex w-40 flex-col gap-2">
                <Label htmlFor={`qty-${index}`}>Quantity</Label>
                <Input
                  id={`qty-${index}`}
                  type="number"
                  min={1}
                  value={line.quantity_requested}
                  onChange={(event) =>
                    updateLine(index, { quantity_requested: event.target.value })
                  }
                />
              </div>

              <IconButton
                variant="transparent"
                disabled={lines.length === 1}
                onClick={() => removeLine(index)}
              >
                <Trash />
              </IconButton>
            </div>
          ))}
        </div>
      </div>

      <div className="flex justify-end gap-2 px-6 py-4">
        <Link to="/indents">
          <Button variant="secondary">Cancel</Button>
        </Link>
        <Button variant="primary" onClick={handleSubmit} isLoading={submitting}>
          Create Draft
        </Button>
      </div>
    </Container>
  )
}

export default CreateIndentPage
