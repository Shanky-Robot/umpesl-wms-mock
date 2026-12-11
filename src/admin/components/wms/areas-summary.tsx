import { Text, Tooltip } from "@medusajs/ui"
import { InformationCircleSolid } from "@medusajs/icons"

import { KIND_LABEL, type ScopeNodeView } from "../../lib/wms"

/**
 * A person's areas in ONE line, for a grid cell (AG Grid rows have a fixed
 * height, so wrapping pills overflow the column): "Whole Project", or the
 * first area plus a "+N more" chip. Hovering (or focusing) the chip opens a
 * tooltip listing EVERY area — rendered in a portal, so the grid cell's
 * overflow cannot clip it.
 */
export const AreasSummary = ({
  scope,
  member = true,
}: {
  scope: ScopeNodeView[]
  /** False for a person with no membership of this Project. */
  member?: boolean
}) => {
  if (!member) {
    return <Text size="small" className="text-ui-fg-muted">No access</Text>
  }
  if (scope.length === 0) {
    return <Text size="small" className="text-ui-fg-subtle">Whole Project</Text>
  }
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <Text size="small" className="min-w-0 truncate">
        {scope[0].label}
      </Text>
      {scope.length > 1 && (
        <Tooltip
          side="top"
          maxWidth={320}
          delayDuration={100}
          content={
            <div className="flex flex-col gap-1 py-0.5">
              <span className="text-ui-fg-subtle text-xs font-medium">
                {scope.length} areas
              </span>
              {scope.map((area) => (
                <div key={area.id} className="flex flex-col">
                  <span className="text-xs font-medium">{area.label}</span>
                  <span className="text-ui-fg-subtle text-xs">
                    {KIND_LABEL[area.kind]} · {area.name}
                  </span>
                </div>
              ))}
            </div>
          }
        >
          <button
            type="button"
            aria-label={`Show all ${scope.length} areas`}
            className="bg-ui-bg-component text-ui-fg-subtle hover:text-ui-fg-base inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-xs"
          >
            <InformationCircleSolid className="h-3.5 w-3.5" />
            +{scope.length - 1} more
          </button>
        </Tooltip>
      )}
    </div>
  )
}
