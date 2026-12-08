/**
 * Swipe down to close a bottom sheet, from its handle or header (the scrolling body is left
 * alone). The panel follows the pointer; released past 30% of its height, or after a quick
 * flick, the sheet closes and its exit animation carries on from where the finger left it.
 * Otherwise it glides back. Durations come from the tokens, so prefers-reduced-motion snaps.
 */
import { useRef, type PointerEvent as ReactPointerEvent } from 'react'

/** Travel (px) before the panel starts to follow, so taps on the header stay taps. */
const START_PX = 6
/** Shortest swipe (px) that may close the sheet. */
const MIN_CLOSE_PX = 24
/** Fraction of the panel's height past which a release closes it. */
const CLOSE_FRACTION = 0.3
/** Downward speed (px/ms) of a flick that closes the sheet whatever the distance. */
const FLICK_SPEED = 0.6
/** Bit of PointerEvent.buttons for the main button (left mouse button, pen tip). */
const PRIMARY_BUTTON = 1

interface Swipe {
  pointerId: number
  startY: number
  lastY: number
  lastTime: number
  /** Latest downward speed, px/ms. */
  speed: number
  distance: number
  following: boolean
  panel: HTMLElement | null
}

type Handler = (event: ReactPointerEvent<HTMLElement>) => void

export interface SwipeToCloseHandlers {
  onPointerDown: Handler
  onPointerMove: Handler
  onPointerUp: Handler
  onPointerCancel: Handler
}

function setPanelOffset(panel: HTMLElement | null, offset: number, animate: boolean) {
  if (!panel) return
  panel.style.transition = animate ? 'transform var(--dur-medium) var(--ease-out)' : 'none'
  panel.style.transform = offset > 0 ? `translateY(${offset}px)` : ''
}

/** Pointer handlers for the grip area; the panel is its closest `.modal-panel`. */
export function useSwipeToClose(onClose: () => void): SwipeToCloseHandlers {
  const swipeRef = useRef<Swipe | null>(null)

  const end = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const swipe = swipeRef.current
    if (!swipe || swipe.pointerId !== event.pointerId) return
    swipeRef.current = null
    if (!swipe.following) return
    const height = swipe.panel?.getBoundingClientRect().height ?? 0
    const far = swipe.distance > Math.max(MIN_CLOSE_PX, height * CLOSE_FRACTION)
    const flick = swipe.speed > FLICK_SPEED && swipe.distance >= MIN_CLOSE_PX
    if (!cancelled && (far || flick)) onClose()
    else setPanelOffset(swipe.panel, 0, true)
  }

  return {
    onPointerDown: (event) => {
      if (!event.isPrimary || event.button !== 0) return
      swipeRef.current = {
        pointerId: event.pointerId,
        startY: event.clientY,
        lastY: event.clientY,
        lastTime: event.timeStamp,
        speed: 0,
        distance: 0,
        following: false,
        panel: event.currentTarget.closest<HTMLElement>('.modal-panel'),
      }
    },
    onPointerMove: (event) => {
      const swipe = swipeRef.current
      if (!swipe || swipe.pointerId !== event.pointerId) return
      // A mouse or pen released off the grip (before the swipe captured it) is just hovering now.
      const reportsButtons = event.pointerType === 'mouse' || event.pointerType === 'pen'
      if (reportsButtons && (event.buttons & PRIMARY_BUTTON) === 0) {
        end(event, true)
        return
      }
      const distance = Math.max(0, event.clientY - swipe.startY)
      if (!swipe.following) {
        if (distance < START_PX) return
        swipe.following = true
        try {
          event.currentTarget.setPointerCapture?.(event.pointerId)
        } catch {
          // The pointer is already gone; the swipe still follows while it stays over the grip.
        }
      }
      const elapsed = event.timeStamp - swipe.lastTime
      if (elapsed > 0) swipe.speed = (event.clientY - swipe.lastY) / elapsed
      swipe.lastY = event.clientY
      swipe.lastTime = event.timeStamp
      swipe.distance = distance
      setPanelOffset(swipe.panel, distance, false)
    },
    onPointerUp: (event) => end(event, false),
    onPointerCancel: (event) => end(event, true),
  }
}
