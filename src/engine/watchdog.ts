/**
 * Deadlines for the engine that do not count the time the page spent suspended.
 *
 * Phones freeze pages in the background, and their Web Workers with them (Android Chrome after
 * an app switch, iOS when the screen locks). A deadline measured in wall-clock time keeps running
 * while the page sleeps and fires the moment it wakes up, before the engine (frozen too) had any
 * chance to answer: a healthy engine would be declared broken. So a watchdog here never expires
 * right after a suspension:
 * - if the page was hidden or frozen since the countdown started ('visibilitychange' to hidden,
 *   'freeze'), is hidden right now, or the timer fires much later than scheduled (a suspension
 *   the browser did not announce), the countdown starts again with its full duration;
 * - when the page comes back ('visibilitychange' to visible, 'resume'), the countdown also starts
 *   again, so the engine always gets a full window after waking up.
 * Without a document (Node tests) it is a plain timeout.
 */

/** A timer that fires this much later than scheduled counts as a suspension. */
const LATE_TOLERANCE_MS = 2_000

export interface Watchdog {
  /** Starts the countdown again from now, with `ms` (default: the current duration). */
  restart(ms?: number): void
  /** Stops it for good (idempotent). */
  stop(): void
}

/** Calls `onExpire` once `ms` pass without a restart(), not counting suspensions (see above). */
export function startWatchdog(ms: number, onExpire: () => void): Watchdog {
  const doc = typeof document === 'undefined' ? null : document
  let duration = ms
  let timer: ReturnType<typeof setTimeout> | null = null
  let dueAt = 0
  let suspended = false
  let stopped = false

  const isHidden = () => doc !== null && doc.visibilityState === 'hidden'

  const arm = () => {
    if (timer !== null) clearTimeout(timer)
    suspended = false
    dueAt = Date.now() + duration
    timer = setTimeout(fire, duration)
  }

  const fire = () => {
    timer = null
    if (stopped) return
    const late = Date.now() - dueAt > LATE_TOLERANCE_MS
    if (suspended || late || isHidden()) {
      arm()
      return
    }
    stop()
    onExpire()
  }

  const onVisibilityChange = () => {
    if (isHidden()) suspended = true
    else arm()
  }
  const onFreeze = () => {
    suspended = true
  }
  const onResume = () => arm()

  const stop = () => {
    if (stopped) return
    stopped = true
    if (timer !== null) clearTimeout(timer)
    timer = null
    doc?.removeEventListener('visibilitychange', onVisibilityChange)
    doc?.removeEventListener('freeze', onFreeze)
    doc?.removeEventListener('resume', onResume)
  }

  doc?.addEventListener('visibilitychange', onVisibilityChange)
  doc?.addEventListener('freeze', onFreeze)
  doc?.addEventListener('resume', onResume)
  arm()

  return {
    restart(next) {
      if (stopped) return
      if (next !== undefined) duration = next
      arm()
    },
    stop,
  }
}
