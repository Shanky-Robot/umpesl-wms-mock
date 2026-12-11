import { Text } from "@medusajs/ui"

/**
 * Where a line sits against its floor (F6.1 §10).
 *
 * The system this was modelled on used colour alone — red, amber, green. That is
 * not acceptable here: roughly one man in twelve has a red/green colour vision
 * deficiency, and this sits on a money decision. **Three channels, always
 * together: shape, colour and text.** Any one of them alone has to carry the
 * meaning, which is the test to apply when changing this.
 *
 * The figure is always **per base unit**, whatever unit the line is in. "₹8
 * above floor" means something different on a carton than on a bottle, and the
 * base unit is the only comparison that holds across tiers.
 */

export type ProfitabilityBand = "loss" | "below_floor" | "at_floor" | "profit"

interface ProfitabilityIndicatorProps {
  band: ProfitabilityBand
  /** Signed, per base unit. Negative means below the floor. */
  marginPerBaseUnit: string | number
  /** For the sentence — "per bottle". */
  baseUnitLabel: string
  /** Rendered inline when the caller already has a heading above it. */
  compact?: boolean
}

const SHAPE: Record<ProfitabilityBand, string> = {
  loss: "▲",
  below_floor: "△",
  at_floor: "◆",
  profit: "●",
}

const TONE: Record<ProfitabilityBand, string> = {
  loss: "text-ui-fg-error",
  below_floor: "text-ui-tag-orange-text",
  at_floor: "text-ui-fg-subtle",
  profit: "text-ui-tag-green-text",
}

const money = (value: string | number): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Math.abs(Number(value)))

export function ProfitabilityIndicator({
  band,
  marginPerBaseUnit,
  baseUnitLabel,
  compact = false,
}: ProfitabilityIndicatorProps) {
  const amount = money(marginPerBaseUnit)
  const unit = baseUnitLabel.toLowerCase()

  const label: Record<ProfitabilityBand, string> = {
    loss: `Below cost — losing ${amount} per ${unit}`,
    below_floor: `Below floor — ${amount} under MSP per ${unit}`,
    at_floor: `At floor — no margin above MSP`,
    profit: `Profit — ${amount} above floor per ${unit}`,
  }

  return (
    <div className={`flex items-center gap-x-1.5 ${TONE[band]}`}>
      <span aria-hidden="true">{SHAPE[band]}</span>
      <Text size={compact ? "xsmall" : "small"} className={TONE[band]}>
        {label[band]}
      </Text>
    </div>
  )
}
