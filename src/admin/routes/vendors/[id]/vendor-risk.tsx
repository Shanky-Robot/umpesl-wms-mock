import {
  Badge,
  Button,
  Drawer,
  Heading,
  Label,
  Select,
  Text,
  Textarea,
  toast,
} from "@medusajs/ui"
import { useState } from "react"

/** A vendor's risk assessment, as `GET /admin/vendors/:id` returns it. */
export interface VendorRisk {
  risk_level?: "low" | "medium" | "high" | null
  risk_reason?: string | null
  risk_assessed_by?: string | null
  risk_assessed_at?: string | null
}

const RISK_COLORS: Record<string, "green" | "orange" | "red"> = {
  low: "green",
  medium: "orange",
  high: "red",
}

const RISK_LEVELS = ["low", "medium", "high"] as const

/**
 * The message to show for a failed admin request: a permission denial's
 * human-readable `details.reason` when present, otherwise the error message.
 */
export async function errorMessageOf(
  res: Response,
  fallback: string,
): Promise<string> {
  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string; details?: { reason?: unknown } }
  } | null
  const reason = body?.error?.details?.reason
  return typeof reason === "string" ? reason : body?.error?.message ?? fallback
}

/** Small coloured badge for a vendor's risk level. */
export const VendorRiskBadge = ({ level }: { level?: string | null }) => {
  const value = level ?? "low"
  return (
    <Badge color={RISK_COLORS[value] ?? "grey"}>
      {value} risk
    </Badge>
  )
}

/**
 * The vendor's risk assessment, with a drawer to record a new one.
 *
 * Risk gates activation (a role activates only up to its Max Risk Level; high
 * risk needs high-risk approval rights), so it is changed only here — through
 * `POST /admin/vendors/:id/risk` (`vendor.set_risk`) — never on the general
 * edit form. The assessor is recorded and cannot then activate the vendor.
 */
export const VendorRiskSection = ({
  vendorId,
  risk,
  onSaved,
}: {
  vendorId: string
  risk: VendorRisk
  onSaved: () => void
}) => {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <Heading level="h3">Risk</Heading>
        <Button size="small" variant="secondary" onClick={() => setOpen(true)}>
          Assess risk
        </Button>
      </div>
      <dl className="space-y-3">
        <div className="flex justify-between">
          <dt className="text-ui-fg-subtle">Risk Level</dt>
          <dd>
            <VendorRiskBadge level={risk.risk_level} />
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ui-fg-subtle">Reason</dt>
          <dd className="text-right">{risk.risk_reason || "Not yet assessed"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ui-fg-subtle">Assessed</dt>
          <dd>
            {risk.risk_assessed_at
              ? new Date(risk.risk_assessed_at).toLocaleDateString()
              : "-"}
          </dd>
        </div>
      </dl>
      {open && (
        <AssessRiskDrawer
          vendorId={vendorId}
          current={risk.risk_level ?? "low"}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false)
            onSaved()
          }}
        />
      )}
    </div>
  )
}

const AssessRiskDrawer = ({
  vendorId,
  current,
  onClose,
  onSaved,
}: {
  vendorId: string
  current: string
  onClose: () => void
  onSaved: () => void
}) => {
  const [level, setLevel] = useState(current)
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch(`/admin/vendors/${vendorId}/risk`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ risk_level: level, reason }),
      })
      if (!res.ok) {
        toast.error(await errorMessageOf(res, "Couldn't save the risk assessment"))
        return
      }
      toast.success("Risk assessment saved")
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Assess vendor risk</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-4">
          <Text size="small" className="text-ui-fg-subtle">
            Risk decides who may activate this vendor. You will not be able to
            activate a vendor whose risk you assessed.
          </Text>
          <div className="flex flex-col gap-2">
            <Label htmlFor="risk-level">Risk level</Label>
            <Select value={level} onValueChange={setLevel}>
              <Select.Trigger id="risk-level">
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                {RISK_LEVELS.map((l) => (
                  <Select.Item key={l} value={l}>
                    <span className="capitalize">{l}</span>
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="risk-reason">Reason</Label>
            <Textarea
              id="risk-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What the assessment was based on"
            />
          </div>
        </Drawer.Body>
        <Drawer.Footer>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} isLoading={saving} disabled={!reason.trim()}>
            Save
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
