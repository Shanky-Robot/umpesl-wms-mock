import { Badge, Button, Heading, Text } from "@medusajs/ui"
import { useCallback, useEffect, useState } from "react"

import { EntityName } from "./entity-name"

/**
 * What happened to one record, and who did it.
 *
 * **Why this exists.** The audit trail has always recorded every mutation, but
 * only as a global list — so it could answer "what happened to indents?" and
 * never "what happened to THIS indent?". Someone looking at an indent that is
 * mysteriously approved had to go to a different screen, filter by type, and
 * read until they found it.
 *
 * **Status changes are the point, not field diffs.** The feedback was specific:
 * "it does not show the history of when it was updated to which status and by
 * who". So a status transition is rendered as its own sentence rather than as
 * one row of a change table — it is the thing people came to see, and burying
 * it among timestamps and note edits is how it gets missed.
 *
 * Reads `/admin/audit/entities/:kind/:id`, which already existed.
 */

interface AuditEntry {
  id: string
  user_id: string
  action: string
  http_method: string
  entity_type: string | null
  changes: Record<string, { before?: unknown; after?: unknown }> | null
  response_status: number
  created_at: string
}

const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

/**
 * The status transition in a change set, if there is one.
 *
 * Returned separately from the other fields because it is the headline: an
 * indent moving to `approved` is a decision someone made, while a note being
 * edited is housekeeping, and the two should not read alike.
 */
function statusChange(
  changes: AuditEntry["changes"]
): { from: unknown; to: unknown } | null {
  const entry = changes?.status
  if (!entry || entry.before === entry.after) {
    return null
  }
  return { from: entry.before, to: entry.after }
}

/** Field changes worth showing, excluding the status and the noise. */
function otherChanges(
  changes: AuditEntry["changes"]
): { field: string; before: unknown; after: unknown }[] {
  if (!changes) {
    return []
  }
  // `updated_at` moves on every write and tells nobody anything.
  const ignored = new Set(["status", "updated_at", "created_at"])

  return Object.entries(changes)
    .filter(([field, value]) => !ignored.has(field) && value.before !== value.after)
    .map(([field, value]) => ({
      field,
      before: value.before,
      after: value.after,
    }))
}

const show = (value: unknown): string =>
  value == null || value === "" ? "—" : String(value)

export function AuditTimeline({
  kind,
  id,
  title = "History",
}: {
  /** The `entityType` the audit middleware recorded — e.g. `indent`. */
  kind: string
  id: string
  title?: string
}) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(
        `/admin/audit/entities/${encodeURIComponent(kind)}/${encodeURIComponent(id)}?limit=100`,
        { credentials: "include" }
      )
      if (!response.ok) {
        throw new Error("Could not load the history")
      }
      const data = await response.json()
      setEntries((data.logs ?? []) as AuditEntry[])
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load the history"
      )
    } finally {
      setLoading(false)
    }
  }, [kind, id])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) {
    return null
  }

  return (
    <div className="px-6 py-6">
      <Heading level="h2" className="mb-4">
        {title}
      </Heading>

      {error && (
        <div className="flex flex-col items-start gap-2">
          <Text className="text-ui-fg-error">{error}</Text>
          <Button variant="secondary" size="small" onClick={load}>
            Retry
          </Button>
        </div>
      )}

      {!error && entries.length === 0 && (
        <Text className="text-ui-fg-subtle" size="small">
          Nothing recorded yet. Changes made from here on will appear.
        </Text>
      )}

      <div className="flex flex-col gap-3">
        {entries.map((entry) => {
          const status = statusChange(entry.changes)
          const fields = otherChanges(entry.changes)
          // A failed attempt is worth showing: someone tried, and the record
          // not changing is a fact people otherwise spend time being confused by.
          const failed = entry.response_status >= 400

          return (
            <div
              key={entry.id}
              className="border-ui-border-base flex flex-col gap-1 border-l-2 pl-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                {status ? (
                  <Text size="small">
                    Status changed from{" "}
                    <strong>{show(status.from)}</strong> to{" "}
                    <strong>{show(status.to)}</strong>
                  </Text>
                ) : (
                  <Text size="small">{entry.action || entry.http_method}</Text>
                )}

                {failed && (
                  <Badge size="2xsmall" color="red">
                    failed ({entry.response_status})
                  </Badge>
                )}
              </div>

              <div className="text-ui-fg-subtle flex items-center gap-1">
                <Text size="small" className="text-ui-fg-subtle">
                  by
                </Text>
                <EntityName kind="user" id={entry.user_id} />
                <Text size="small" className="text-ui-fg-subtle">
                  · {formatWhen(entry.created_at)}
                </Text>
              </div>

              {fields.length > 0 && (
                <div className="mt-1 flex flex-col">
                  {fields.map((change) => (
                    <Text
                      key={change.field}
                      size="small"
                      className="text-ui-fg-muted"
                    >
                      {change.field.replace(/_/g, " ")}: {show(change.before)} →{" "}
                      {show(change.after)}
                    </Text>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
