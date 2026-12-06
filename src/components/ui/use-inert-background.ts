"use client"

import { useEffect } from "react"

// While a modal is open, the app behind it is unreachable by keyboard and screen readers.
// Radix hides siblings with aria-hidden, but leaves the app shell exposed because it holds
// the toast live region; inert on the shell closes that gap. A counter handles stacked modals.
let open = 0

export function useInertBackground() {
  useEffect(() => {
    const shell = document.querySelector<HTMLElement>(".app-canvas")
    if (!shell) return
    open += 1
    shell.inert = true
    return () => {
      open = Math.max(0, open - 1)
      if (!open) shell.inert = false
    }
  }, [])
}

// Rendered inside a modal's content, so it only runs while the modal is actually open.
export function InertBackground() {
  useInertBackground()
  return null
}
