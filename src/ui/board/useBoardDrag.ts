/**
 * Drag-and-drop of pieces with Pointer Events (mouse, touch and pen).
 *
 * - A press becomes a drag only after the pointer travels a few pixels, so a simple tap is
 *   still a click (the board activates squares on click).
 * - While dragging, only the dragged element's `transform` is written, once per animation
 *   frame; React renders only when the drag starts, ends or the square under it changes.
 * - On release the inline transform and transition are cleared together, so the piece's CSS
 *   transition glides it from the pointer to its square (the new one, or back home).
 * - A press must never outlive its pointer. A mouse has no implicit capture, so a press
 *   released off the board (the "throw it away" gesture) never reaches the board: a listener on
 *   the window drops it. A move with the button already up, or a new press, also drops a press
 *   whose release was missed, so a stale press can never drag the wrong piece later.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react'
import type { Color, Square } from '../../game/types'
import { squareAtPoint } from './geometry'

/** Pointer travel (px) before a press on a piece becomes a drag. */
export const DRAG_THRESHOLD_PX = 4
/** Fingers jitter more than a mouse: a slightly larger threshold keeps taps as taps. */
export const TOUCH_DRAG_THRESHOLD_PX = 8
/** On touch, the lifted piece floats this far (in squares) above the finger, so it stays visible. */
const TOUCH_LIFT = 0.3
/** How long a released piece keeps floating above the others while it glides home (ms). */
const SETTLE_MS = 420

export interface BoardDrag {
  from: Square
  pieceId: string
  pointerType: string
}

interface PendingDrag extends BoardDrag {
  pointerId: number
  startX: number
  startY: number
  x: number
  y: number
  active: boolean
  element: HTMLElement | null
  frame: number
  over: Square | null
}

export interface BoardDragOptions {
  /** Element whose box is exactly the 8×8 playing area (hit-testing and positioning). */
  surfaceRef: RefObject<HTMLElement | null>
  orientation: Color
  /** Id of the piece that may be picked up on this square, or null. */
  draggableAt: (square: Square) => string | null
  /** New drags are ignored while true (e.g. while the board is turning). */
  disabled: boolean
  /** A piece was lifted from `from`. */
  onPickUp: (from: Square) => void
  /** The piece was released over another square. */
  onDrop: (from: Square, to: Square) => void
}

type PointerHandler = (event: ReactPointerEvent<HTMLElement>) => void

export interface BoardDragApi {
  drag: BoardDrag | null
  /** Square currently under the dragged piece. */
  dropSquare: Square | null
  /** Piece that was just released and is gliding to its square. */
  settlingId: string | null
  handlers: {
    onPointerDown: PointerHandler
    onPointerMove: PointerHandler
    onPointerUp: PointerHandler
    onPointerCancel: PointerHandler
    onLostPointerCapture: PointerHandler
  }
  /** True (once) for the click that follows a drag: it must not activate a square. */
  consumeClick: () => boolean
  /** Puts the dragged piece back on its square. */
  cancel: () => void
}

const requestFrame = (callback: () => void): number =>
  typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame(callback)
    : window.setTimeout(callback, 16)

const cancelFrame = (handle: number): void => {
  if (typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(handle)
  else window.clearTimeout(handle)
}

/** Mouse and pen report their pressed buttons on every move; a finger is down while it moves. */
const reportsButtons = (pointerType: string) => pointerType === 'mouse' || pointerType === 'pen'
const PRIMARY_BUTTON = 1

export function useBoardDrag(options: BoardDragOptions): BoardDragApi {
  const optionsRef = useRef(options)
  useLayoutEffect(() => {
    optionsRef.current = options
  })

  const pendingRef = useRef<PendingDrag | null>(null)
  const suppressClickRef = useRef(false)
  const timersRef = useRef(new Set<number>())
  const [drag, setDrag] = useState<BoardDrag | null>(null)
  const [dropSquare, setDropSquare] = useState<Square | null>(null)
  const [settlingId, setSettlingId] = useState<string | null>(null)

  const later = useCallback((callback: () => void, ms: number) => {
    const timer = window.setTimeout(() => {
      timersRef.current.delete(timer)
      callback()
    }, ms)
    timersRef.current.add(timer)
  }, [])

  /** Moves the lifted piece under the pointer and tracks the square below it. */
  const paint = useCallback(() => {
    const pending = pendingRef.current
    if (!pending?.active) return
    pending.frame = 0
    const surface = optionsRef.current.surfaceRef.current
    if (!surface) return
    const rect = surface.getBoundingClientRect()
    const size = rect.width / 8
    if (pending.element) {
      const lift = pending.pointerType === 'touch' ? size * TOUCH_LIFT : 0
      const x = pending.x - rect.left - size / 2
      const y = pending.y - rect.top - size / 2 - lift
      pending.element.style.transform = `translate3d(${x}px, ${y}px, 0)`
    }
    const over = squareAtPoint(pending.x, pending.y, rect, optionsRef.current.orientation)
    if (over !== pending.over) {
      pending.over = over
      setDropSquare(over)
    }
  }, [])

  const finish = useCallback(
    (captureTarget: HTMLElement | null, to: Square | null) => {
      const pending = pendingRef.current
      pendingRef.current = null
      if (!pending) return
      if (pending.frame) cancelFrame(pending.frame)
      if (!pending.active) return
      if (captureTarget?.hasPointerCapture?.(pending.pointerId)) {
        captureTarget.releasePointerCapture(pending.pointerId)
      }
      if (pending.element) {
        // Cleared together: the CSS transition takes over from where the pointer left the piece.
        pending.element.style.transform = ''
        pending.element.style.transition = ''
      }
      suppressClickRef.current = true
      later(() => {
        suppressClickRef.current = false
      }, 0)
      setDrag(null)
      setDropSquare(null)
      setSettlingId(pending.pieceId)
      later(() => setSettlingId((id) => (id === pending.pieceId ? null : id)), SETTLE_MS)
      if (to && to !== pending.from) optionsRef.current.onDrop(pending.from, to)
    },
    [later],
  )

  const onPointerDown = useCallback<PointerHandler>((event) => {
    const current = optionsRef.current
    if (!event.isPrimary || event.button !== 0) return
    // A drag in progress keeps the board. A press that never became a drag is stale by now: a
    // primary pointer cannot go down twice, so its release was missed.
    if (pendingRef.current?.active) return
    pendingRef.current = null
    if (current.disabled) return
    const surface = current.surfaceRef.current
    if (!surface) return
    const target = event.target instanceof Element ? event.target.closest('[data-square]') : null
    const from =
      (target?.getAttribute('data-square') as Square | null | undefined) ??
      squareAtPoint(event.clientX, event.clientY, surface.getBoundingClientRect(), current.orientation)
    if (!from) return
    const pieceId = current.draggableAt(from)
    if (!pieceId) return
    pendingRef.current = {
      from,
      pieceId,
      pointerType: event.pointerType || 'mouse',
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
      element: null,
      frame: 0,
      over: from,
    }
  }, [])

  const onPointerMove = useCallback<PointerHandler>(
    (event) => {
      const pending = pendingRef.current
      if (!pending || event.pointerId !== pending.pointerId) return
      if (reportsButtons(pending.pointerType) && (event.buttons & PRIMARY_BUTTON) === 0) {
        // The button is already up: the release happened where the board could not see it.
        finish(event.currentTarget, null)
        return
      }
      pending.x = event.clientX
      pending.y = event.clientY
      if (pending.active) {
        if (!pending.frame) pending.frame = requestFrame(paint)
        return
      }
      const threshold = pending.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD_PX : DRAG_THRESHOLD_PX
      if (Math.hypot(pending.x - pending.startX, pending.y - pending.startY) < threshold) return
      // Pick the piece up.
      pending.active = true
      try {
        event.currentTarget.setPointerCapture?.(pending.pointerId)
      } catch {
        // The pointer is already gone: the drag still works while it stays over the board.
      }
      const surface = optionsRef.current.surfaceRef.current
      pending.element = surface?.querySelector<HTMLElement>(`[data-piece-id="${pending.pieceId}"]`) ?? null
      if (pending.element) pending.element.style.transition = 'none'
      setDrag({ from: pending.from, pieceId: pending.pieceId, pointerType: pending.pointerType })
      setDropSquare(pending.from)
      optionsRef.current.onPickUp(pending.from)
      paint()
    },
    [finish, paint],
  )

  const onPointerUp = useCallback<PointerHandler>(
    (event) => {
      const pending = pendingRef.current
      if (!pending || event.pointerId !== pending.pointerId) return
      if (!pending.active) {
        // A tap: the click that follows activates the square.
        pendingRef.current = null
        return
      }
      const current = optionsRef.current
      const surface = current.surfaceRef.current
      const to = surface
        ? squareAtPoint(event.clientX, event.clientY, surface.getBoundingClientRect(), current.orientation)
        : null
      finish(event.currentTarget, to)
    },
    [finish],
  )

  const onPointerCancel = useCallback<PointerHandler>(
    (event) => {
      const pending = pendingRef.current
      if (!pending || event.pointerId !== pending.pointerId) return
      finish(event.currentTarget, null)
    },
    [finish],
  )

  const onLostPointerCapture = useCallback<PointerHandler>(
    (event) => {
      // lostpointercapture bubbles: a square losing its implicit (touch) capture to the board
      // when the drag starts is expected. Only the board itself losing it means the browser
      // took the pointer away mid-drag.
      if (event.target !== event.currentTarget) return
      const pending = pendingRef.current
      if (!pending?.active || event.pointerId !== pending.pointerId) return
      finish(null, null)
    },
    [finish],
  )

  const cancel = useCallback(() => finish(null, null), [finish])

  const consumeClick = useCallback(() => {
    if (!suppressClickRef.current) return false
    suppressClickRef.current = false
    return true
  }, [])

  // A release the board never saw (the pointer left the board before the press became a drag).
  // It still bubbles to the window, after the board's own handlers (React listens on its root
  // element): a press the board has already finished is gone by then.
  useEffect(() => {
    const onRelease = (event: PointerEvent) => {
      if (pendingRef.current?.pointerId === event.pointerId) finish(null, null)
    }
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    return () => {
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
    }
  }, [finish])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      const pending = pendingRef.current
      if (pending?.frame) cancelFrame(pending.frame)
      pendingRef.current = null
      timers.forEach((timer) => window.clearTimeout(timer))
      timers.clear()
    }
  }, [])

  return {
    drag,
    dropSquare,
    settlingId,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onLostPointerCapture,
    },
    consumeClick,
    cancel,
  }
}
