"use client"

import { useSyncExternalStore } from "react"

// True while the media query matches. The server render and first paint assume it does not,
// so layouts must stay usable either way.
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query)
      list.addEventListener("change", onChange)
      return () => list.removeEventListener("change", onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

// Matches the phone breakpoint used throughout globals.css.
export const PHONE_QUERY = "(max-width: 760px)"
