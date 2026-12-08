/**
 * Typing effect for the mentor's messages: reveals `text` a few characters at a time and
 * finishes in at most about a second, however long the text. A new `key` (a new message)
 * starts over. With `animate` false (prefers-reduced-motion, or a surface that should show
 * everything at once) the whole text is there from the first render.
 */
import { useCallback, useEffect, useState } from 'react'

const TICK_MS = 32
const MIN_DURATION_MS = 320
const MAX_DURATION_MS = 1100
const MS_PER_CHAR = 16

export function typingDurationMs(length: number): number {
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, length * MS_PER_CHAR))
}

export interface Typewriter {
  /** Characters shown so far. */
  shown: number
  done: boolean
  /** Shows the whole text now (a click on the text, for instance). */
  finish: () => void
}

export function useTypewriter(text: string, key: unknown, animate: boolean): Typewriter {
  const length = text.length
  const [state, setState] = useState({ key, shown: animate ? 0 : length })

  // A new message restarts the effect (adjusted while rendering, no extra commit).
  let shown = state.shown
  if (state.key !== key) {
    shown = animate ? 0 : length
    setState({ key, shown })
  }
  if (!animate) shown = length
  shown = Math.min(shown, length)

  useEffect(() => {
    if (!animate || length === 0) return
    const ticks = Math.max(1, Math.round(typingDurationMs(length) / TICK_MS))
    const step = Math.max(1, Math.ceil(length / ticks))
    let count = 0
    const timer = window.setInterval(() => {
      count = Math.min(length, count + step)
      setState((current) => (current.key === key && current.shown < count ? { key, shown: count } : current))
      if (count >= length) window.clearInterval(timer)
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [key, length, animate])

  const finish = useCallback(() => setState({ key, shown: length }), [key, length])
  return { shown, done: shown >= length, finish }
}
