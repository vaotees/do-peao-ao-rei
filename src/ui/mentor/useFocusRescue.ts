/**
 * Keyboard focus never falls off the page. Spread the returned handlers on a container: when the
 * element that held the focus inside it goes away (a message replaced or dismissed, a button that
 * exists only with a message), the focus moves to `target()` instead of dropping to the page.
 */
import { useLayoutEffect, useRef, type FocusEvent } from 'react'

export function useFocusRescue(target: () => HTMLElement | null | undefined) {
  const inside = useRef(false)
  const targetRef = useRef(target)
  useLayoutEffect(() => {
    targetRef.current = target
  })
  // After every render: the focus was inside, and nothing holds it any more.
  useLayoutEffect(() => {
    if (!inside.current) return
    const active = document.activeElement
    if (active && active !== document.body) return
    inside.current = false
    targetRef.current()?.focus({ preventScroll: true })
  })
  return {
    onFocus: () => {
      inside.current = true
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      // Moving inside the container keeps it; leaving it (or the page) does not.
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) inside.current = false
    },
  }
}
