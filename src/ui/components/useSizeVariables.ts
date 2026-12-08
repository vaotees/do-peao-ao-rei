/**
 * Publishes an element's size as CSS custom properties (e.g. --game-w / --game-h) on the
 * element itself, so CSS can fit content into it (the board must fit width AND height).
 * The element's size must not depend on its content (flex: 1 + min-height: 0, for instance).
 * Updated before the first paint and on every resize, without re-rendering React.
 * While the element is hidden (its screen kept alive behind another one) it measures 0 × 0: the
 * last size stays, so it shows again at once at the right size, without laying out twice (which
 * also made the browser log "ResizeObserver loop completed with undelivered notifications").
 */
import { useLayoutEffect, type RefObject } from 'react'

export function useSizeVariables(
  ref: RefObject<HTMLElement | null>,
  widthVariable: string,
  heightVariable: string,
): void {
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const update = () => {
      const { width, height } = element.getBoundingClientRect()
      if (width === 0 && height === 0) return
      const w = `${Math.floor(width)}px`
      const h = `${Math.floor(height)}px`
      if (element.style.getPropertyValue(widthVariable) !== w) element.style.setProperty(widthVariable, w)
      if (element.style.getPropertyValue(heightVariable) !== h) element.style.setProperty(heightVariable, h)
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, widthVariable, heightVariable])
}
