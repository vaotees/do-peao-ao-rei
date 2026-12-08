/** React subscription to a CSS media query (falls back when matchMedia is unavailable). */
import { useCallback, useSyncExternalStore } from 'react'

function canMatchMedia(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
}

export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!canMatchMedia()) return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [query],
  )
  const getSnapshot = () => (canMatchMedia() ? window.matchMedia(query).matches : fallback)
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback)
}

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}

/** Non-reactive check, for one-off decisions inside event handlers. */
export function prefersReducedMotion(): boolean {
  return canMatchMedia() && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
