/**
 * Reusable user-lookup typeahead.
 *
 * A single control for "pick a user" used in two places (card 017): the Users
 * console invite drawer's Reporting-manager field (rendered into the plugin's
 * drawer via the Users-console provider seam) and the identity-detail Roles
 * tab's assign flow. It is deliberately data-agnostic — the caller supplies a
 * `fetchOptions(query)` so this component owns only presentation + selection
 * behaviour, and the same instance serves both surfaces.
 *
 * Built from stock `@medusajs/ui` primitives (no design-system fork change):
 * a text `Input` plus an absolutely-positioned results list.
 */

import { Input } from "@medusajs/ui"
import { useEffect, useRef, useState } from "react"

/** A selectable user row. `id` is stored; `label` is shown. */
export interface UserTypeaheadOption {
  id: string
  label: string
}

export interface UserTypeaheadProps {
  /** Selected user id, or "" when nothing is chosen. Controlled by the caller. */
  value: string
  /** Commit a new selection ("" clears it). */
  onChange: (value: string) => void
  /** Data source: return the users matching `query` (empty query ⇒ a default page). */
  fetchOptions: (query: string) => Promise<UserTypeaheadOption[]>
  disabled?: boolean
  placeholder?: string
  /**
   * Resolve a preselected `value`'s display label (edit contexts, e.g. the
   * Roles tab opening on an existing assignment). On a fresh invite `value`
   * is "" so this is never called.
   */
  resolveLabel?: (value: string) => Promise<string | null>
}

/**
 * Controlled combobox over an arbitrary user data source. Emits the selected
 * user id through `onChange`; renders the chosen user's label when collapsed
 * and a live-filtered result list when focused.
 */
export const UserTypeahead = ({
  value,
  onChange,
  fetchOptions,
  disabled,
  placeholder = "Search users…",
  resolveLabel,
}: UserTypeaheadProps) => {
  const [query, setQuery] = useState("")
  const [options, setOptions] = useState<UserTypeaheadOption[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selectedLabel, setSelectedLabel] = useState("")
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Resolve a preselected value's label. No-ops on a fresh (empty) value.
  useEffect(() => {
    let cancelled = false
    if (!value) {
      setSelectedLabel("")
      return
    }
    if (selectedLabel) {
      return
    }
    if (!resolveLabel) {
      setSelectedLabel(value)
      return
    }
    resolveLabel(value).then((label) => {
      if (!cancelled) {
        setSelectedLabel(label ?? value)
      }
    })
    return () => {
      cancelled = true
    }
  }, [value, resolveLabel, selectedLabel])

  // Debounced search while the menu is open.
  useEffect(() => {
    if (!open) {
      return
    }
    const handle = setTimeout(() => {
      setLoading(true)
      fetchOptions(query)
        .then((opts) => setOptions(opts))
        .catch(() => setOptions([]))
        .finally(() => setLoading(false))
    }, 200)
    return () => clearTimeout(handle)
  }, [query, open, fetchOptions])

  // Clean up a pending blur-close on unmount.
  useEffect(
    () => () => {
      if (blurTimer.current) {
        clearTimeout(blurTimer.current)
      }
    },
    []
  )

  const select = (opt: UserTypeaheadOption) => {
    onChange(opt.id)
    setSelectedLabel(opt.label)
    setQuery("")
    setOpen(false)
  }

  const clear = () => {
    onChange("")
    setSelectedLabel("")
    setQuery("")
  }

  return (
    <div className="relative">
      <Input
        value={open ? query : selectedLabel}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete="off"
        onFocus={() => {
          setOpen(true)
          setQuery("")
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          if (!open) {
            setOpen(true)
          }
        }}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150)
        }}
      />
      {value && !open ? (
        <button
          type="button"
          aria-label="Clear selection"
          onClick={clear}
          className="text-ui-fg-muted hover:text-ui-fg-base absolute right-2 top-1/2 -translate-y-1/2 text-sm"
        >
          ✕
        </button>
      ) : null}
      {open ? (
        <div className="bg-ui-bg-base absolute z-50 mt-1 max-h-56 w-full overflow-auto rounded-lg border shadow-lg">
          {loading ? (
            <div className="text-ui-fg-subtle px-3 py-2 text-sm">Searching…</div>
          ) : options.length === 0 ? (
            <div className="text-ui-fg-subtle px-3 py-2 text-sm">
              No users found
            </div>
          ) : (
            options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                // Keep the input focused through the click so onBlur doesn't
                // collapse the menu before the selection registers.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(opt)}
                className="hover:bg-ui-bg-base-hover block w-full px-3 py-2 text-left text-sm"
              >
                {opt.label}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}

export default UserTypeahead
