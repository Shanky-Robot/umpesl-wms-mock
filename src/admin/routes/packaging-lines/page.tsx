import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Table,
  Text,
  Toaster,
} from "@medusajs/ui"
import { InformationCircleSolid, ReceiptPercent } from "@medusajs/icons"
import { useCallback, useEffect, useMemo, useState } from "react"

import { ModuleGate } from "../../components/permission-gate"
import { ProfitabilityIndicator } from "../../components/profitability-indicator"

/**
 * Line builder (F6.1 S7) — what a requested quantity actually becomes.
 *
 * **Two lines, not one.** 30 bottles against a bottle/case ladder is one case
 * and six loose bottles, shown as separate lines with their own units and rates.
 * A preview shaped differently from the order it previews is a preview that
 * misleads.
 *
 * **Rounding replaces the whole set**, never one line. Rounding down to 24
 * removes the loose line rather than editing it to zero — which is why the
 * options act on the quantity input rather than on a row.
 *
 * **Nothing applies automatically.** The quantity somebody asked for is
 * information, not a rounding error, so every alternative here is an offer.
 */

interface UnitRef {
  packaging_unit_id: string
  unit_code: string
  conversion_factor: number
}

interface Component {
  packaging_unit_id: string
  unit_code: string
  tier: number
  packs: number
  conversion_factor: number
  rate: string
  subtotal: string
}

interface Option {
  kind: "as_asked" | "round_down" | "round_up"
  components: Component[]
  base_quantity: number
  total: string
  per_base_unit: string
  delta_total: string
  delta_base_quantity: number
}

interface AdviceResponse {
  requested_base_quantity: number
  as_asked: Option
  round_down: Option | null
  round_up: Option | null
  recommendation: "round_down" | "round_up" | null
  message: string
  has_floor: boolean
  requested_unit: UnitRef
}

interface RungRow {
  id: string
  packaging_unit_id: string
  tier: number
  conversion_factor: number
  unit: { id: string; code: string; name: string } | null
}

/** An inventory item — the stock-keeping thing. One per variant. */
interface ItemOption {
  id: string
  sku: string | null
  title: string | null
}

const money = (value: string | number | null): string =>
  value === null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }).format(Number(value))

const signed = (value: string): string =>
  `${Number(value) > 0 ? "+" : ""}${money(value)}`

const PackagingLinesPage = () => {
  const [items, setItems] = useState<ItemOption[]>([])
  const [itemId, setItemId] = useState("")
  const [rungs, setRungs] = useState<RungRow[]>([])
  const [unitId, setUnitId] = useState("")
  const [quantity, setQuantity] = useState("30")
  const [advice, setAdvice] = useState<AdviceResponse | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    void (async () => {
      const response = await fetch("/admin/inventory-items?limit=1000", {
        credentials: "include",
      })
      const body = await response.json().catch(() => ({}))
      setItems(body.inventory_items ?? [])
    })()
  }, [])

  useEffect(() => {
    if (!itemId) {
      setRungs([])
      setUnitId("")
      return
    }
    void (async () => {
      const response = await fetch(
        `/admin/product-packaging?inventory_item_id=${itemId}`,
        { credentials: "include" }
      )
      const body = await response.json().catch(() => ({}))
      const ladder: RungRow[] = body.product_packaging ?? []
      setRungs(ladder)
      // Default to the base unit — quantities are most often asked for in it.
      const base = [...ladder].sort(
        (a, b) => a.conversion_factor - b.conversion_factor
      )[0]
      setUnitId(base?.packaging_unit_id ?? "")
    })()
  }, [itemId])

  const baseUnitLabel = useMemo(() => {
    const base = [...rungs].sort(
      (a, b) => a.conversion_factor - b.conversion_factor
    )[0]
    return base?.unit?.name ?? "unit"
  }, [rungs])

  const build = useCallback(async () => {
    const qty = Number(quantity)
    if (!itemId || !unitId || !Number.isInteger(qty) || qty <= 0) {
      setAdvice(null)
      return
    }

    setPending(true)
    setFailure(null)
    try {
      const response = await fetch("/admin/packaging-lines", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inventory_item_id: itemId,
          packaging_unit_id: unitId,
          quantity: qty,
        }),
      })
      const body = await response.json().catch(() => ({}))

      if (!response.ok) {
        // A line that cannot be priced leaves the table empty and says why.
        // Falling back to a guessed price would be worse than a visible gap.
        setAdvice(null)
        setFailure(
          body.failure === "no_ladder"
            ? "This item has no packaging ladder yet."
            : body.failure === "no_base_price"
              ? "Tier 1 has no rate, so nothing can be priced."
              : "Couldn't price this line."
        )
        return
      }
      setAdvice(body)
    } finally {
      setPending(false)
    }
  }, [itemId, unitId, quantity])

  useEffect(() => {
    void build()
  }, [build])

  /** Switch the input to a whole-pack quantity in the base unit. */
  const applyOption = (option: Option) => {
    const base = [...rungs].sort(
      (a, b) => a.conversion_factor - b.conversion_factor
    )[0]
    if (!base) return
    setUnitId(base.packaging_unit_id)
    setQuantity(String(option.base_quantity))
  }

  const current = advice?.as_asked
  const lineCount = current?.components.length ?? 0

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h1">Line Builder</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          What a requested quantity becomes once it is broken into whole packs.
        </Text>
      </div>

      <div className="flex flex-wrap items-end gap-4 px-6 py-4">
        <div className="min-w-64">
          <Label size="small" weight="plus" htmlFor="item">
            Item
          </Label>
          <Select value={itemId} onValueChange={setItemId}>
            <Select.Trigger id="item" className="mt-1">
              <Select.Value placeholder="Choose an item" />
            </Select.Trigger>
            <Select.Content>
              {items.map((item) => (
                <Select.Item key={item.id} value={item.id}>
                  {item.title ?? item.sku ?? item.id}
                  {item.sku && item.title ? ` · ${item.sku}` : ""}
                </Select.Item>
              ))}
            </Select.Content>
          </Select>
        </div>

        <div className="w-32">
          <Label size="small" weight="plus" htmlFor="qty">
            Quantity
          </Label>
          <Input
            id="qty"
            className="mt-1"
            type="number"
            min={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </div>

        <div className="min-w-44">
          <Label size="small" weight="plus" htmlFor="unit">
            Unit
          </Label>
          <Select value={unitId} onValueChange={setUnitId} disabled={!rungs.length}>
            <Select.Trigger id="unit" className="mt-1">
              <Select.Value placeholder="Unit" />
            </Select.Trigger>
            <Select.Content>
              {[...rungs]
                .sort((a, b) => a.conversion_factor - b.conversion_factor)
                .map((rung) => (
                  <Select.Item
                    key={rung.packaging_unit_id}
                    value={rung.packaging_unit_id}
                  >
                    {rung.unit?.name ?? rung.packaging_unit_id}
                    {rung.conversion_factor > 1
                      ? ` (× ${rung.conversion_factor})`
                      : ""}
                  </Select.Item>
                ))}
            </Select.Content>
          </Select>
        </div>
      </div>

      {failure && (
        <div className="px-6 py-6">
          <Text className="text-ui-fg-subtle">{failure}</Text>
        </div>
      )}

      {current && !failure && (
        <div className="px-6 py-4">
          <div className="mb-2 flex items-center gap-x-2">
            <Heading level="h2">The order</Heading>
            <Badge size="2xsmall">
              {lineCount} {lineCount === 1 ? "line" : "lines"}
            </Badge>
            {pending && (
              <Text size="xsmall" className="text-ui-fg-muted">
                updating…
              </Text>
            )}
          </div>

          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Qty</Table.HeaderCell>
                <Table.HeaderCell>Unit</Table.HeaderCell>
                <Table.HeaderCell>In {baseUnitLabel.toLowerCase()}s</Table.HeaderCell>
                <Table.HeaderCell>Rate</Table.HeaderCell>
                <Table.HeaderCell>Subtotal</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {current.components.map((component) => (
                <Table.Row key={component.packaging_unit_id}>
                  <Table.Cell>{component.packs}</Table.Cell>
                  <Table.Cell>
                    <Text size="small" weight="plus">
                      {component.unit_code}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>
                    <Text size="small" className="text-ui-fg-subtle">
                      {component.packs * component.conversion_factor}
                    </Text>
                  </Table.Cell>
                  <Table.Cell>{money(component.rate)}</Table.Cell>
                  <Table.Cell>{money(component.subtotal)}</Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Text size="small" className="text-ui-fg-subtle">
              {current.base_quantity} {baseUnitLabel.toLowerCase()}s ·{" "}
              {money(current.per_base_unit)} each
            </Text>
            <Text weight="plus">Total {money(current.total)}</Text>
          </div>

          {advice?.has_floor === false && (
            <Text size="xsmall" className="mt-1 text-ui-fg-muted">
              No cost or MRP supplied, so there is no margin to compare against.
            </Text>
          )}
        </div>
      )}

      {advice?.message && (
        <div className="px-6 py-4">
          <div className="rounded-lg border border-ui-border-base bg-ui-bg-subtle p-4">
            <div className="flex items-start gap-x-2">
              <span className="mt-0.5 text-ui-fg-interactive" aria-hidden="true">
                <InformationCircleSolid />
              </span>
              <div className="flex-1">
                <Text size="small">{advice.message}</Text>

                <div className="mt-3 flex flex-wrap gap-2">
                  {advice.round_down && (
                    <Button
                      size="small"
                      variant={
                        advice.recommendation === "round_down"
                          ? "primary"
                          : "secondary"
                      }
                      onClick={() => applyOption(advice.round_down as Option)}
                    >
                      Round down to {advice.round_down.base_quantity} ·{" "}
                      {signed(advice.round_down.delta_total)},{" "}
                      {Math.abs(advice.round_down.delta_base_quantity)} fewer
                    </Button>
                  )}
                  {advice.round_up && (
                    <Button
                      size="small"
                      variant={
                        advice.recommendation === "round_up"
                          ? "primary"
                          : "secondary"
                      }
                      onClick={() => applyOption(advice.round_up as Option)}
                    >
                      Round up to {advice.round_up.base_quantity} ·{" "}
                      {signed(advice.round_up.delta_total)},{" "}
                      {advice.round_up.delta_base_quantity} more
                    </Button>
                  )}
                  <Button size="small" variant="transparent" disabled>
                    Keep {current?.base_quantity} — current
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <Toaster />
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Line Builder",
  icon: ReceiptPercent,
})

const PackagingLinesPageGated = () => (
  <ModuleGate resource="product_packaging_price" label="Line Builder">
    <PackagingLinesPage />
  </ModuleGate>
)

export default PackagingLinesPageGated
