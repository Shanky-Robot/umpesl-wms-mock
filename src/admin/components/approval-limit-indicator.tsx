import { Button, Input, Label, Text, Tooltip } from "@medusajs/ui"
import { InformationCircle } from "@medusajs/icons"

const SENIORITY_LIMITS: Record<string, number> = {
  junior: 5000,
  mid: 25000,
  senior: 100000,
  lead: 250000,
  manager: 500000,
  director: 2500000,
}

const SENIORITY_LABELS: Record<string, string> = {
  junior: "Junior",
  mid: "Mid-Level",
  senior: "Senior",
  lead: "Lead",
  manager: "Manager",
  director: "Director",
}

const TIERS = [
  { max: 5000, label: "5K", color: "bg-green-200 dark:bg-green-900", active: "bg-green-500 dark:bg-green-600" },
  { max: 25000, label: "25K", color: "bg-green-300 dark:bg-green-800", active: "bg-green-600 dark:bg-green-500" },
  { max: 100000, label: "1L", color: "bg-yellow-200 dark:bg-yellow-900", active: "bg-yellow-500 dark:bg-yellow-600" },
  { max: 500000, label: "5L", color: "bg-orange-200 dark:bg-orange-900", active: "bg-orange-500 dark:bg-orange-600" },
  { max: 2500000, label: "25L", color: "bg-red-200 dark:bg-red-900", active: "bg-red-500 dark:bg-red-600" },
]

interface ApprovalLimitIndicatorProps {
  value: number
  onChange: (v: number) => void
  seniorityLevel: string
  disabled?: boolean
}

export function ApprovalLimitIndicator({
  value,
  onChange,
  seniorityLevel,
  disabled = false,
}: ApprovalLimitIndicatorProps) {
  const suggestedLimit = SENIORITY_LIMITS[seniorityLevel] || 0
  const percentage = Math.min((value / 2500000) * 100, 100)

  const getBarColor = () => {
    if (percentage < 20) return "bg-green-500"
    if (percentage < 50) return "bg-yellow-500"
    if (percentage < 80) return "bg-orange-500"
    return "bg-red-500"
  }

  const getContextMessage = () => {
    if (value === 0) return "This role cannot approve any requests (requires escalation)"
    if (value <= 5000) return "Low-value approvals only (petty cash, minor expenses)"
    if (value <= 100000) return "Standard operational approvals"
    if (value <= 500000) return "Significant purchase authority - typically for managers"
    return "High-value authority - typically reserved for directors/executives"
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="flex items-center gap-1">
          Approval Limit (INR)
          <Tooltip content="Maximum amount this role can approve in a single transaction">
            <InformationCircle className="text-ui-fg-subtle h-4 w-4" />
          </Tooltip>
        </Label>
        <Text className="text-ui-fg-subtle text-xs">
          Suggested for {SENIORITY_LABELS[seniorityLevel] || seniorityLevel}:{" "}
          &#x20B9;{suggestedLimit.toLocaleString("en-IN")}
        </Text>
      </div>

      {/* Tier buttons */}
      <div className="flex gap-1">
        {TIERS.map((tier) => {
          const isActive = value >= tier.max || (value > 0 && tier.max === TIERS.find((t) => value <= t.max)?.max)
          const isExactMatch = value === tier.max
          return (
            <button
              key={tier.max}
              onClick={() => !disabled && onChange(tier.max)}
              disabled={disabled}
              className={`flex-1 rounded py-1.5 text-xs font-medium transition-all ${
                isExactMatch
                  ? `${tier.active} text-white`
                  : isActive
                    ? `${tier.color} text-gray-700 dark:text-gray-200`
                    : "bg-gray-100 text-gray-400 dark:bg-gray-800 dark:text-gray-500"
              } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:opacity-80"}`}
            >
              &#x20B9;{tier.label}
            </button>
          )
        })}
      </div>

      {/* Number input */}
      <div className="flex items-center gap-3">
        <span className="text-lg">&#x20B9;</span>
        <Input
          type="number"
          value={value || ""}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
          className="flex-1"
          min={0}
          step={1000}
          placeholder="0"
          disabled={disabled}
        />
        <div className="flex gap-1">
          <Button
            size="small"
            variant="secondary"
            onClick={() => onChange(suggestedLimit)}
            disabled={disabled}
          >
            Suggested
          </Button>
          <Button
            size="small"
            variant="secondary"
            onClick={() => onChange(0)}
            disabled={disabled}
          >
            None
          </Button>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
        <div
          className={`absolute left-0 top-0 h-full rounded-full transition-all ${getBarColor()}`}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Context message */}
      <Text className="text-ui-fg-subtle text-xs">{getContextMessage()}</Text>
    </div>
  )
}
