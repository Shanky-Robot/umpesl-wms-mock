import { Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { Link } from "react-router-dom"

import {
  labelFor,
  loadLabels,
  routeFor,
  type EntityKind,
} from "../lib/entity-labels"

/**
 * Render a reference to a record as its name, linked to the record.
 *
 * **Use this anywhere an id would otherwise be printed.** Screens were each
 * building their own id→name `Map`, so any screen where someone forgot showed a
 * raw ULID — "Requested by `user_01KZ…`" on an indent, a location id on Stock
 * on Hand. One component means the convention is applied by using it rather
 * than by remembering it.
 *
 * The lookup is cached per kind for the page load, and shared: twenty rows
 * mounting at once issue one request between them, not twenty.
 */
export function EntityName({
  kind,
  id,
  /** Suppress the link when the row is already a link to somewhere else. */
  asLink = true,
  className,
}: {
  kind: EntityKind
  id: string | null | undefined
  asLink?: boolean
  className?: string
}) {
  const [label, setLabel] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    if (!id) {
      setLabel(null)
      return
    }

    void loadLabels(kind).then((map) => {
      if (!cancelled) {
        setLabel(labelFor(map, id))
      }
    })

    return () => {
      cancelled = true
    }
  }, [kind, id])

  if (!id) {
    return <Text className={className}>—</Text>
  }

  // While loading, show the id rather than a spinner or a blank. It is the
  // truth, it does not reflow when the name arrives, and a row of spinners in a
  // table is worse than a row of ids for the half-second it takes.
  const display = label ?? id
  const route = routeFor(kind, id)

  if (!asLink || !route) {
    return <Text className={className}>{display}</Text>
  }

  return (
    <Link to={route} className={`text-ui-fg-interactive ${className ?? ""}`}>
      {display}
    </Link>
  )
}
