/**
 * SavedIndicator — small "Saved" / "Saving…" / error pill used by the
 * notification settings pages (and any other auto-save form).
 *
 * Driven by `useSavedState` hook below. Wire it up like:
 *
 *   const saved = useSavedState()
 *   const mutation = useUpdateX({ onMutate: saved.markSaving, onSuccess: saved.markSaved, onError: saved.markError })
 *   <SavedIndicator state={saved.state} />
 */

import { CheckMini, ExclamationCircle } from "@medusajs/icons"
import { clx, Text } from "@medusajs/ui"
import { useCallback, useEffect, useRef, useState } from "react"

export type SavedState = "idle" | "saving" | "saved" | "error"

export function useSavedState(saveDuration = 1200) {
  const [state, setState] = useState<SavedState>("idle")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clear = () => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
  }

  const markSaving = useCallback(() => {
    clear()
    setState("saving")
  }, [])

  const markSaved = useCallback(() => {
    clear()
    setState("saved")
    timer.current = setTimeout(() => setState("idle"), saveDuration)
  }, [saveDuration])

  const markError = useCallback(() => {
    clear()
    setState("error")
    timer.current = setTimeout(() => setState("idle"), saveDuration * 2)
  }, [saveDuration])

  useEffect(() => clear, [])

  return { state, markSaving, markSaved, markError }
}

export function SavedIndicator({ state }: { state: SavedState }) {
  if (state === "idle") return null
  return (
    <div
      role="status"
      aria-live="polite"
      className={clx(
        "flex items-center gap-x-1 text-xs",
        state === "saving" && "text-ui-fg-muted",
        state === "saved" && "text-ui-fg-interactive",
        state === "error" && "text-ui-fg-error"
      )}
    >
      {state === "saving" && (
        <span className="border-ui-fg-muted size-3 animate-spin rounded-full border border-r-transparent" />
      )}
      {state === "saved" && <CheckMini className="size-3.5" />}
      {state === "error" && <ExclamationCircle className="size-3.5" />}
      <Text size="small" leading="compact">
        {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : "Couldn't save"}
      </Text>
    </div>
  )
}
