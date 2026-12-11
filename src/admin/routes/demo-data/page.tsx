import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  Input,
  Label,
  Text,
  Toaster,
  toast,
} from "@medusajs/ui"
import { Beaker } from "@medusajs/icons"
import { useState } from "react"

import { ModuleGate } from "../../components/permission-gate"

/**
 * Reset the demo to a known state (FR-31, FR-32).
 *
 * **Deliberately its own screen, and deliberately dull.** A destructive reset
 * sitting next to "Generate from Demand" on the purchase orders page is one
 * mis-click from wiping a rehearsal, and a button that dangerous should cost a
 * navigation and a typed word to reach.
 *
 * Only marked data is removed. Anything entered by hand during a demo survives
 * — which is what you want when someone has just spent ten minutes creating an
 * order to show off.
 */
const DemoDataPage = () => {
  const [confirmation, setConfirmation] = useState("")
  const [running, setRunning] = useState(false)
  const [lastResult, setLastResult] = useState<string | null>(null)

  const reset = async (): Promise<void> => {
    setRunning(true)
    setLastResult(null)
    try {
      const response = await fetch("/admin/demo-data/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: "reset" }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        toast.error(data?.error?.message ?? "Could not reset the demo data")
        return
      }

      setConfirmation("")
      setLastResult(data.message)
      toast.success("Demo data reset")
    } catch {
      toast.error("Could not reset the demo data")
    } finally {
      setRunning(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <Toaster />

      <div className="px-6 py-4">
        <Heading level="h1">Demo Data</Heading>
        <Text className="text-ui-fg-subtle">
          Rebuild the demonstration dataset from scratch
        </Text>
      </div>

      <div className="flex flex-col gap-4 px-6 py-6">
        <div>
          <Heading level="h3" className="mb-2">
            What this creates
          </Heading>
          <Text size="small" className="text-ui-fg-subtle">
            One central warehouse and three stores, nine products across three
            suppliers, and <strong>three months of daily demand</strong> — with
            a weekday rhythm, gentle growth and a little wastage on the
            perishables, so the engine has something real to average.
          </Text>
        </div>

        <div>
          <Heading level="h3" className="mb-2">
            What this removes
          </Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Only data this seeder created. Movements are marked in the ledger
            and master records carry a seeded flag, so the purge is exact rather
            than a guess about what looked like test data.{" "}
            <strong>Anything you entered by hand is left alone.</strong>
          </Text>
        </div>

        <div>
          <Heading level="h3" className="mb-2">
            What it cannot undo
          </Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Purchase orders raised during a demo are real records and survive a
            reset — delete those yourself if you want a clean slate. The stock
            ledger is append-only, so removing seeded history requires dropping
            a database guard and putting it back; that awkwardness is
            deliberate.
          </Text>
        </div>

        <div className="border-ui-border-error mt-2 flex flex-col gap-3 rounded-lg border p-4">
          <Label htmlFor="confirm">
            Type <strong>reset</strong> to confirm
          </Label>
          <Input
            id="confirm"
            className="max-w-xs"
            placeholder="reset"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          <div>
            <Button
              variant="danger"
              isLoading={running}
              disabled={confirmation !== "reset"}
              onClick={reset}
            >
              Reset demo data
            </Button>
          </div>
          <Text size="small" className="text-ui-fg-muted">
            Refused outright on a production system — the environment check is
            the real control, not this box.
          </Text>
        </div>

        {lastResult && (
          <Text size="small" className="text-ui-fg-subtle">
            {lastResult}
          </Text>
        )}
      </div>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Demo Data",
  icon: Beaker,
})

const DemoDataPageGated = () => (
  <ModuleGate resource="reorder_rule" label="Demo Data">
    <DemoDataPage />
  </ModuleGate>
)

export default DemoDataPageGated
