/**
 * Exact money arithmetic, with no framework dependency.
 *
 * **Why this exists.** `vendor_item.unit_price` is a `model.bigNumber()`, so the
 * database already stores the exact figure. Precision was being lost above that,
 * in code that did `Number(unit_price)` and multiplied in JavaScript floats:
 *
 * ```
 * 0.07 * 100   → 7.000000000000001
 * 20 x "0.1"   → 1.9999999999999998
 * ```
 *
 * A basket assembled from a few dozen such lines drifts far enough to disagree
 * with the vendor's invoice.
 *
 * **Why it does not use Medusa's MathBN.** It did, and that broke the entire
 * admin app. `MathBN` lives in `@medusajs/framework/utils`, which is server-only
 * — importing it pulls in `jsonwebtoken`, then `jws`, then Node's
 * `util.inherits`, which does not exist in a browser. This module is imported by
 * `vendor-selection.ts`, which two admin screens use, so the whole server bundle
 * was being dragged into the browser and throwing at import time. Nothing
 * rendered.
 *
 * So the arithmetic is done here with `BigInt`, which is exact, standard, and
 * runs identically in Node and the browser. Keeping this file dependency-free is
 * load-bearing, not tidiness: anything imported here reaches the admin bundle.
 *
 * **Money is carried as a decimal STRING, never a number.** A `number` type is
 * an invitation to multiply it, and the whole point is that nothing should.
 */

/** A decimal amount, exact, as a string. Never do arithmetic on this directly. */
export type Money = string

/** The value to use when a price is unknown. Distinct from "free". */
export const ZERO: Money = "0"

/** A decimal as an integer and the power of ten it is scaled by. */
interface Scaled {
  units: bigint
  scale: number
}

/**
 * Split a decimal string into an exact integer and its scale.
 *
 * Returns zero for anything unparseable rather than throwing — a missing or
 * malformed price must not stop a replenishment run, and the suggestion carries
 * `no_price` as an exclusion reason instead.
 */
function parse(value: string): Scaled {
  const text = value.trim()
  // Exponent notation would need a different parse; it never appears in a price
  // column, and guessing at it would be worse than falling back to zero.
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    return { units: 0n, scale: 0 }
  }

  const negative = text.startsWith("-")
  const unsigned = negative ? text.slice(1) : text
  const [whole, fraction = ""] = unsigned.split(".")

  const units = BigInt(whole + fraction)
  return { units: negative ? -units : units, scale: fraction.length }
}

/** Bring two values to a common scale so they can be added or compared. */
function align(left: Scaled, right: Scaled): [bigint, bigint, number] {
  const scale = Math.max(left.scale, right.scale)
  const lift = (value: Scaled): bigint =>
    value.units * 10n ** BigInt(scale - value.scale)
  return [lift(left), lift(right), scale]
}

/**
 * Render an exact integer back to a decimal string.
 *
 * Trailing zeros are trimmed so `7.00` reads as `7` — the value is identical and
 * the shorter form is what a person expects to see in a total.
 */
function render({ units, scale }: Scaled): Money {
  if (scale === 0) {
    return units.toString()
  }

  const negative = units < 0n
  const digits = (negative ? -units : units).toString().padStart(scale + 1, "0")
  const whole = digits.slice(0, digits.length - scale)
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, "")

  const text = fraction ? `${whole}.${fraction}` : whole
  return negative && /[1-9]/.test(digits) ? `-${text}` : text
}

/**
 * Coerce whatever the database or an API handed us into an exact decimal.
 *
 * Accepts the shapes a `bigNumber` column round-trips as: a string, a number, or
 * Medusa's own `{ value }` wrapper.
 */
export function toMoney(value: unknown): Money {
  if (value == null) {
    return ZERO
  }
  if (typeof value === "object" && "value" in (value as Record<string, unknown>)) {
    return toMoney((value as { value: unknown }).value)
  }
  return render(parse(String(value)))
}

/** `unit price x quantity`, exactly. */
export function multiplyMoney(price: unknown, quantity: number): Money {
  const left = parse(toMoney(price))
  // A fractional quantity has no meaning here — you cannot order 2.5 cases —
  // and rounding it silently would hide a caller bug.
  const right = parse(String(Math.round(quantity)))
  return render({
    units: left.units * right.units,
    scale: left.scale + right.scale,
  })
}

/**
 * `value + value x percent%`, exactly. A negative percent discounts.
 *
 * Used for the two pricing anchors: a margin over cost, or a discount off MRP.
 * The obvious implementation — `value * (1 + pct / 100)` — reintroduces exactly
 * the float error this module exists to avoid, because `8.7 / 100` is not
 * representable. So the multiplier is assembled as `(100 + pct) / 100` in the
 * exact integer domain, where dividing by 100 is only a change of scale.
 */
export function applyPercent(value: unknown, percent: number | string): Money {
  const base = parse(toMoney(value))
  const [hundred, pct, scale] = align(
    { units: 100n, scale: 0 },
    parse(String(percent))
  )
  return render({
    units: base.units * (hundred + pct),
    // + 2 divides by 100; the multiplier carried `scale` of its own.
    scale: base.scale + scale + 2,
  })
}

/**
 * `value / divisor`, rounded half-up to `decimals`.
 *
 * **This is the one lossy operation in the module**, because a pack price
 * divided by a pack size usually is not exact — ₹2,592 over 24 is clean, ₹2,590
 * over 24 is not. Use it for the per-base-unit figure a person reads, never as
 * a step on the way to a stored total.
 *
 * Comparisons should divide neither side: comparing two pack totals gives the
 * same answer as comparing their per-unit equivalents, and stays exact.
 */
export function divideMoney(
  value: unknown,
  divisor: number,
  decimals = 4
): Money {
  const by = BigInt(Math.round(divisor))
  if (by === 0n) {
    return ZERO
  }

  const amount = parse(toMoney(value))
  // One extra digit below the target scale carries the rounding decision.
  const lifted = amount.units * 10n ** BigInt(decimals + 1)
  const truncated = lifted / by
  const halfUp = (truncated + (truncated < 0n ? -5n : 5n)) / 10n

  return render({ units: halfUp, scale: amount.scale + decimals })
}

/** Add amounts without ever converting them to floats. */
export function sumMoney(values: unknown[]): Money {
  return values.reduce<Money>(
    (total, value) => addMoney(total, value),
    ZERO
  )
}

/** `left + right`, exactly. */
export function addMoney(left: unknown, right: unknown): Money {
  const [a, b, scale] = align(parse(toMoney(left)), parse(toMoney(right)))
  return render({ units: a + b, scale })
}

/** `left - right`, exactly. */
export function subtractMoney(left: unknown, right: unknown): Money {
  const [a, b, scale] = align(parse(toMoney(left)), parse(toMoney(right)))
  return render({ units: a - b, scale })
}

/** Negative, zero or positive — the sign of `left - right`. */
export function compareMoney(left: unknown, right: unknown): number {
  const [a, b] = align(parse(toMoney(left)), parse(toMoney(right)))
  return a < b ? -1 : a > b ? 1 : 0
}

/** True when `left` is greater than `right`. */
export function isGreater(left: unknown, right: unknown): boolean {
  return compareMoney(left, right) > 0
}

/**
 * Round for DISPLAY only, never before storing or comparing.
 *
 * Two decimals is what a person reads on an order; the stored figure keeps every
 * digit it arrived with. Rounding on the way in is how the exactness above gets
 * thrown away one screen at a time.
 */
export function formatMoney(value: unknown, currency = "INR"): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(toMoney(value)))
}
