/**
 * When may a decorative animation run? Only while the page is visible and the animated element
 * is on screen. Ambient loops (the home screen's turning board, the mini-boards of "Como as
 * peças andam") pause otherwise, so a phone in a pocket or a scrolled-away card costs nothing.
 * prefers-reduced-motion is handled by each animation (see usePrefersReducedMotion).
 */
import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react'

function subscribeVisibility(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}

const isPageVisible = () => document.visibilityState !== 'hidden'

/** False while the tab is hidden (another tab in front, the phone locked, the app minimized). */
export function usePageVisible(): boolean {
  return useSyncExternalStore(subscribeVisibility, isPageVisible, () => true)
}

/**
 * False while the element is entirely off screen. Always true where IntersectionObserver is
 * missing (old browsers, tests), so the animation simply never pauses there.
 */
export function useInViewport(ref: RefObject<Element | null>, rootMargin = '0px'): boolean {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1]
        if (entry) setInView(entry.isIntersecting)
      },
      { rootMargin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, rootMargin])
  return inView
}

/** True when an ambient animation on `ref` should be playing now. */
export function usePlayback(ref: RefObject<Element | null>): boolean {
  const visible = usePageVisible()
  const inView = useInViewport(ref)
  return visible && inView
}
