import { Input } from "@medusajs/ui"
import { useState } from "react"

/**
 * A quantity input that keeps its own value locally.
 *
 * **Why not lift the value into the page's state.** A controlled input whose
 * value lives on the parent re-renders the whole page on every keystroke. In a
 * table of line items that was enough to make the field lose focus after each
 * character — you had to click back in to type the second digit.
 *
 * So the value lives here, and each change is reported to the page through
 * `onValueChange`. The page records it in a ref, which does not trigger a
 * render, so typing re-renders one cell instead of the page; the page reads the
 * collected values when the user submits.
 *
 * **Why a callback rather than the page's ref.** This used to take the ref
 * itself and write into it. Mutating a prop makes the write invisible to React
 * and is rejected by `react-hooks/immutability`. Reporting the value instead
 * leaves the page as the only writer of its own ref — and the page is also
 * where defaults are seeded, so untouched rows still submit sensible values.
 *
 * The trade is that the page cannot react to what is being typed. Where that
 * matters — the receipt variance reason — the row computes it locally instead.
 */
export interface QuantityCellProps {
  initialValue: string | number
  /** Called with the new value on every keystroke. */
  onValueChange?: (value: string) => void
  min?: number
  max?: number
  disabled?: boolean
  className?: string
}

export function QuantityCell({
  initialValue,
  onValueChange,
  min = 0,
  max,
  disabled,
  className = "w-24",
}: QuantityCellProps) {
  const [value, setValue] = useState(String(initialValue))

  return (
    <Input
      type="number"
      min={min}
      max={max}
      disabled={disabled}
      className={className}
      value={value}
      onChange={(event) => {
        const next = event.target.value
        setValue(next)
        onValueChange?.(next)
      }}
    />
  )
}
