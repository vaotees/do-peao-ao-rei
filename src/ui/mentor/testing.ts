/** Test helpers for the mentor UI (jsdom has no matchMedia). Not used by the app. */
import { vi } from 'vitest'

/** Makes window.matchMedia answer `matches(query)`; returns a restore function. */
export function mockMatchMedia(matches: (query: string) => boolean): () => void {
  window.matchMedia = vi.fn((query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  return () => Reflect.deleteProperty(window, 'matchMedia')
}

export const prefersReducedMotion = (query: string) => query.includes('prefers-reduced-motion: reduce')

/**
 * Text a sighted reader sees in `element`: like textContent, minus [hidden] parts (glossary
 * terms keep their definitions in hidden elements for aria-describedby).
 */
export function visibleText(element: Element | null): string {
  if (!element) return ''
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll('[hidden]').forEach((node) => node.remove())
  return copy.textContent ?? ''
}
