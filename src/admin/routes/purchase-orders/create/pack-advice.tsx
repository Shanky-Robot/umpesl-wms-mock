import { Button, Text } from "@medusajs/ui"
import { InformationCircleSolid } from "@medusajs/icons"
import { useEffect, useState } from "react"

/**
 * Pack advice on a purchase-order line (F6.1 §advisor, applied buy-side).
 *
 * A buyer asks for 100 packets; the vendor ships cases of 24. The order lands
 * on 96 or 120 whatever anyone intends, so the only question is whether the
 * buyer chose which — and what the difference costs.
 *
 * **Silent unless there is something to say.** No ladder, a quantity that
 * already divides evenly, or a case that costs the same per unit as loose
 * stock, and this renders nothing. Advice shown on every line is advice nobody
 * reads, and a purchase order has many lines.
 *
 * **Nothing is applied automatically.** The quantity a buyer typed is a
 * decision; rounding it silently would be overriding them to save a click.
 */

interface Component {
  unit_code: string
  packs: number
  conversion_factor: number
  subtotal: string
}

interface Option {
  components: Component[]
  base_quantity: number
  total: string
  per_base_unit: string
  delta_total: string
  delta_base_quantity: number
}

interface Advice {
  as_asked: Option
  round_down: Option | null
  round_up: Option | null
  recommendation: "round_down" | "round_up" | null
  message: string
  loose_per_base_unit: string
  packed_per_base_unit: string | null
  base_unit_code: string
}

interface PackAdviceProps {
  inventoryItemId: string
  /** In the item's base unit. */
  quantity: number
  onApply: (baseQuantity: number) => void
}

const money = (value: string | number): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Math.abs(Number(value)))

export function PackAdvice({
  inventoryItemId,
  quantity,
  onApply,
}: PackAdviceProps) {
  const [advice, setAdvice] = useState<Advice | null>(null)

  useEffect(() => {
    if (!inventoryItemId || !Number.isInteger(quantity) || quantity <= 0) {
      setAdvice(null)
      return
    }

    let cancelled = false
    // Debounced: a buyer typing "120" would otherwise fire three requests and
    // show advice for 1 and 12 on the way.
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/admin/packaging-lines", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              inventory_item_id: inventoryItemId,
              // No unit named: a buyer asks in base units and leaves the
              // packing to the ladder.
              quantity,
            }),
          })
          if (!response.ok) {
            if (!cancelled) setAdvice(null)
            return
          }
          const body = await response.json()
          if (!cancelled) setAdvice(body)
        } catch {
          if (!cancelled) setAdvice(null)
        }
      })()
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [inventoryItemId, quantity])

  if (!advice) {
    return null
  }

  const packs = advice.as_asked.components.filter(
    (component) => component.conversion_factor > 1
  )

  // Nothing to say: the quantity is already whole packs and no alternative was
  // recommended.
  if (!advice.recommendation && packs.length === 0) {
    return null
  }

  const unit = (advice.base_unit_code || "unit").toLowerCase()

  /**
   * The discount, stated as a rate rather than a total.
   *
   * A buyer asked to "add ₹376" is being shown a cost. The same decision framed
   * as "₹19.00 a packet instead of ₹20.00" is a discount, and it is the reason
   * the option exists — so both figures appear rather than the total alone.
   */
  const recommended =
    advice.recommendation === "round_up"
      ? advice.round_up
      : advice.recommendation === "round_down"
        ? advice.round_down
        : null

  const loose = Number(advice.loose_per_base_unit)
  const packed = recommended ? Number(recommended.per_base_unit) : null
  const discountPct =
    loose > 0 && packed !== null && packed < loose
      ? (((loose - packed) / loose) * 100).toFixed(1)
      : null

  const breakdown = advice.as_asked.components
    .map(
      (component) =>
        `${component.packs} × ${component.unit_code.toLowerCase()}${
          component.packs === 1 ? "" : "s"
        }`
    )
    .join(" + ")

  return (
    <div className="mt-2 rounded-md border border-ui-border-base bg-ui-bg-subtle px-3 py-2">
      <div className="flex items-start gap-x-2">
        <span className="mt-0.5 text-ui-fg-interactive" aria-hidden="true">
          <InformationCircleSolid />
        </span>
        <div className="flex-1">
          <Text size="xsmall" className="text-ui-fg-subtle">
            Ships as {breakdown}
          </Text>

          {advice.message && (
            <Text size="xsmall" className="mt-1">
              {advice.message}
            </Text>
          )}

          {discountPct && recommended && (
            <Text size="xsmall" className="mt-1 text-ui-tag-green-text">
              {money(recommended.per_base_unit)} per {unit} against{" "}
              {money(advice.loose_per_base_unit)} loose — {discountPct}% less
            </Text>
          )}

          {advice.recommendation && (
            <div className="mt-2 flex flex-wrap gap-2">
              {advice.round_down && (
                <Button
                  size="small"
                  variant={
                    advice.recommendation === "round_down"
                      ? "primary"
                      : "secondary"
                  }
                  onClick={() => onApply(advice.round_down!.base_quantity)}
                >
                  Order {advice.round_down.base_quantity} · save{" "}
                  {money(advice.round_down.delta_total)} ·{" "}
                  {money(advice.round_down.per_base_unit)}/{unit}
                </Button>
              )}
              {advice.round_up && (
                <Button
                  size="small"
                  variant={
                    advice.recommendation === "round_up" ? "primary" : "secondary"
                  }
                  onClick={() => onApply(advice.round_up!.base_quantity)}
                >
                  Order {advice.round_up.base_quantity} · add{" "}
                  {money(advice.round_up.delta_total)} ·{" "}
                  {money(advice.round_up.per_base_unit)}/{unit}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
