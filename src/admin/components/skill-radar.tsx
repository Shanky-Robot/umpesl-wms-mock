import { useMemo } from "react"

// Canonical six-axis order for the developer skill radar. Kept here so every
// radar (list cards + detail page) draws the same hexagon orientation.
export const RADAR_AXES: Array<{ value: string; label: string; short: string }> = [
  { value: "technology", label: "Technology", short: "Tech" },
  { value: "project_ownership", label: "Project Ownership", short: "Ownership" },
  { value: "people_management", label: "People Mgmt", short: "People" },
  { value: "process_improvement", label: "Process", short: "Process" },
  { value: "influence", label: "Influence", short: "Influence" },
  { value: "soft_communication", label: "Soft / Comms", short: "Comms" },
]

export interface RadarScore {
  axis: string
  score: number // 0..5
  confidence: number // 0..1
}

/**
 * Collapse the many scores on each axis into a single 0–5 value using a
 * confidence-weighted average (low-evidence seeded scores pull the value less).
 * Axes with no scores return 0. Result is keyed by axis value.
 */
export function aggregateAxes(scores: RadarScore[]): Record<string, number> {
  const acc: Record<string, { weighted: number; weight: number }> = {}
  for (const a of RADAR_AXES) acc[a.value] = { weighted: 0, weight: 0 }

  for (const s of scores) {
    const bucket = acc[s.axis]
    if (!bucket) continue
    // Floor the weight so zero-confidence scores still register a little.
    const w = Math.max(0.05, s.confidence)
    bucket.weighted += s.score * w
    bucket.weight += w
  }

  const out: Record<string, number> = {}
  for (const a of RADAR_AXES) {
    const b = acc[a.value]
    out[a.value] = b.weight > 0 ? b.weighted / b.weight : 0
  }
  return out
}

interface SkillRadarProps {
  /** Aggregated value per axis (0–5), keyed by axis value. Missing = 0. */
  values: Record<string, number>
  /** SVG width/height in px. */
  size?: number
  /** Draw axis labels around the perimeter. */
  showLabels?: boolean
  /** Draw the numeric value at each vertex. */
  showValues?: boolean
  max?: number
  levels?: number
  className?: string
}

const TAU = Math.PI * 2

// Vertex position for axis i at radius r (angle starts at the top, clockwise).
function point(cx: number, cy: number, r: number, i: number, n: number) {
  const angle = -Math.PI / 2 + (i / n) * TAU
  return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
}

function polygonPoints(cx: number, cy: number, r: number, n: number): string {
  return Array.from({ length: n }, (_, i) => {
    const p = point(cx, cy, r, i, n)
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
  }).join(" ")
}

/**
 * Single-series radar / polygon chart of a developer's six skill axes.
 * Pure inline SVG — no chart library, CSP-safe. Themes via `currentColor`:
 * the recessive grid inherits an `ui-*` border tone, the data polygon inherits
 * the interactive accent, so it tracks light/dark automatically.
 */
export const SkillRadar = ({
  values,
  size = 220,
  showLabels = true,
  showValues = false,
  max = 5,
  levels = 5,
  className,
}: SkillRadarProps) => {
  const n = RADAR_AXES.length
  const pad = showLabels ? Math.round(size * 0.2) : 6
  const cx = size / 2
  const cy = size / 2
  const R = size / 2 - pad

  const { rings, spokes, dataPoints, dataPolygon, labels } = useMemo(() => {
    const rings = Array.from({ length: levels }, (_, l) =>
      polygonPoints(cx, cy, (R * (l + 1)) / levels, n)
    )
    const spokes = RADAR_AXES.map((_, i) => point(cx, cy, R, i, n))
    const dataPoints = RADAR_AXES.map((a, i) => {
      const v = Math.max(0, Math.min(max, values[a.value] ?? 0))
      return { ...point(cx, cy, (R * v) / max, i, n), v }
    })
    const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
    const labels = RADAR_AXES.map((a, i) => ({
      ...point(cx, cy, R + pad * 0.55, i, n),
      text: a.short,
      i,
    }))
    return { rings, spokes, dataPoints, dataPolygon, labels }
  }, [values, max, levels, cx, cy, R, pad, n])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Skill scores across six axes"
    >
      {/* Recessive grid + spokes */}
      <g className="text-ui-border-strong" stroke="currentColor" fill="none">
        {rings.map((pts, l) => (
          <polygon key={l} points={pts} strokeOpacity={l === levels - 1 ? 0.5 : 0.25} />
        ))}
        {spokes.map((p, i) => (
          <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} strokeOpacity={0.25} />
        ))}
      </g>

      {/* Data polygon */}
      <g className="text-ui-fg-interactive">
        <polygon
          points={dataPolygon}
          fill="currentColor"
          fillOpacity={0.18}
          stroke="currentColor"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {dataPoints.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={size > 180 ? 3 : 2} fill="currentColor" />
        ))}
      </g>

      {/* Axis labels */}
      {showLabels && (
        <g className="text-ui-fg-subtle" fill="currentColor">
          {labels.map((l) => (
            <text
              key={l.i}
              x={l.x}
              y={l.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={Math.max(9, Math.round(size * 0.05))}
            >
              {l.text}
            </text>
          ))}
        </g>
      )}

      {/* Vertex value labels (large radar only) */}
      {showValues && (
        <g className="text-ui-fg-base" fill="currentColor">
          {dataPoints.map((p, i) =>
            p.v > 0 ? (
              <text
                key={i}
                x={p.x}
                y={p.y - 8}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
              >
                {p.v.toFixed(1)}
              </text>
            ) : null
          )}
        </g>
      )}
    </svg>
  )
}

export default SkillRadar
