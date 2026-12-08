/**
 * Keeps an overlay mounted while its exit animation plays.
 * open → 'open'; open becomes false → 'closing' for one duration token; then 'closed'.
 * The duration is read from the design tokens, so prefers-reduced-motion (which shrinks every
 * --dur-* token) also removes the wait.
 */
import { useEffect, useState } from 'react'

export type PresencePhase = 'open' | 'closing' | 'closed'

/** Reads a duration token such as --dur-medium ("280ms") in milliseconds. */
export function readDurationToken(name: string, fallbackMs = 0): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return fallbackMs
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const value = Number.parseFloat(raw)
  if (!raw || Number.isNaN(value)) return fallbackMs
  if (raw.endsWith('ms')) return value
  if (raw.endsWith('s')) return value * 1000
  return value
}

export function usePresence(open: boolean, exitDurationToken = '--dur-medium'): PresencePhase {
  const [phase, setPhase] = useState<PresencePhase>(open ? 'open' : 'closed')

  // Adjust state while rendering (no extra commit): opening is immediate, closing starts the exit.
  if (open && phase !== 'open') setPhase('open')
  if (!open && phase === 'open') setPhase('closing')

  useEffect(() => {
    if (phase !== 'closing') return
    const timer = window.setTimeout(() => setPhase('closed'), readDurationToken(exitDurationToken))
    return () => window.clearTimeout(timer)
  }, [phase, exitDurationToken])

  if (open) return 'open'
  return phase === 'open' ? 'closing' : phase
}
