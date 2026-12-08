/** Runs a visual change inside a View Transition (soft cross-fade) where supported. */
import { flushSync } from 'react-dom'
import { prefersReducedMotion } from '../ui/components/useMediaQuery'

type DocumentWithTransitions = Document & { startViewTransition?: (update: () => void) => unknown }

export function withViewTransition(update: () => void): void {
  const doc = typeof document === 'undefined' ? undefined : (document as DocumentWithTransitions)
  if (!doc?.startViewTransition || prefersReducedMotion()) {
    update()
    return
  }
  doc.startViewTransition(() => flushSync(update))
}
