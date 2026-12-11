import { Text } from "@medusajs/ui"

import {
  describeQuantity,
  type PackagingRung,
} from "../../modules/pom/packaging"

/**
 * A quantity, in the units a person actually handles (F6.2 R2, R3).
 *
 * `240` answers nothing. *"240 bottles · 10 cases"* answers both "of what?" and
 * "how much is that in the terms I work in?" — and the second figure is the one
 * a warehouse can act on.
 *
 * **Degrades rather than fails.** An item with no ladder renders the bare number
 * exactly as the screen does today, which is what allows this to be adopted
 * everywhere before every item is configured. There is no empty state and no
 * placeholder; an unconfigured item simply looks like it always did.
 *
 * The arithmetic lives in `packaging.ts` — pure, framework-free and unit-tested.
 * This component only decides how to say it.
 */

interface QuantityProps {
  /** Always in base units — the ledger's own figure. */
  baseQuantity: number
  /** This item's ladder. Empty or absent is fine. */
  rungs?: PackagingRung[]
  /** Render the pack equivalent under the number instead of beside it. */
  stacked?: boolean
  /** Negative figures render with a leading minus — for reserved columns. */
  signed?: boolean
  className?: string
}

export function Quantity({
  baseQuantity,
  rungs = [],
  stacked = false,
  signed = false,
  className,
}: QuantityProps) {
  const described = describeQuantity(baseQuantity, rungs)
  const sign = signed && baseQuantity > 0 ? "−" : ""

  // No ladder: the bare number, exactly as before.
  if (!described.base_unit_code) {
    return <span className={className}>{sign}{baseQuantity}</span>
  }

  const base = `${sign}${baseQuantity} ${plural(
    described.base_unit_code,
    baseQuantity
  )}`

  // Packs above the base unit. A quantity that is only loose base units has
  // nothing further to say, so the aside is dropped rather than repeating.
  const packs = described.parts.filter((part) => part.conversion_factor > 1)
  if (packs.length === 0) {
    return <span className={className}>{base}</span>
  }

  const remainder = described.parts.find((part) => part.conversion_factor === 1)
  const aside =
    packs
      .map((part) => `${part.packs} ${plural(part.unit_code, part.packs)}`)
      .join(" + ") + (remainder ? ` + ${remainder.packs}` : "")

  if (stacked) {
    return (
      <div className={className}>
        <div>{base}</div>
        <Text size="xsmall" className="text-ui-fg-muted">
          {aside}
        </Text>
      </div>
    )
  }

  return (
    <span className={className}>
      {base}{" "}
      <span className="text-ui-fg-muted">· {aside}</span>
    </span>
  )
}

/**
 * Unit codes are stored uppercase for documents; a sentence wants them lower.
 * Naive pluralisation is correct for the units this system holds — bottle, box,
 * case, carton, pallet — and a lookup table would be ceremony for no gain.
 */
function plural(code: string, count: number): string {
  const word = code.toLowerCase()
  return count === 1 ? word : `${word}s`
}
