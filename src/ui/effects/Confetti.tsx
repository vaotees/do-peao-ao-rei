/**
 * Confetti for the winner's celebration: one burst in the palette's colors, then it cleans itself up.
 *
 *   <Confetti active={celebrate} onDone={() => setCelebrate(false)} />
 *
 * - `active` turning true fires one burst (again each time it goes from false to true); turning
 *   false removes the confetti at once. `onDone` is called once per burst, when it is over.
 * - One full-screen canvas in a portal on <body>, above the dialogs, hidden from assistive tech
 *   and transparent to clicks. It only exists while the burst plays (about 3 seconds), and
 *   follows the screen when the phone turns or the window is resized meanwhile.
 * - Under prefers-reduced-motion nothing is drawn at all and `onDone` is called right away.
 * - Colors come from the palette tokens (see confettiColors.ts), read when the burst starts.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePrefersReducedMotion } from '../components/useMediaQuery'
import { readConfettiColors } from './confettiColors'
import {
  BURST_DURATION_MS,
  allFallen,
  burstOpacity,
  createBurst,
  rescaleParticles,
  stepParticles,
  type ConfettiParticle,
} from './confettiPhysics'
import './Confetti.css'

export interface ConfettiProps {
  /** true fires one burst; false removes it. */
  active: boolean
  /** Called once each burst is over (right away when motion is reduced). */
  onDone?: () => void
  /** Number of paper pieces (default 140). */
  count?: number
}

type Phase = 'idle' | 'playing' | 'done'

/** Never let one frame jump further than this (a backgrounded tab, a slow phone). */
const MAX_FRAME_S = 0.05

export function Confetti({ active, onDone, count = 140 }: ConfettiProps) {
  const reduced = usePrefersReducedMotion()
  const [state, setState] = useState<{ phase: Phase; burst: number }>({ phase: 'idle', burst: 0 })
  // Adjust state while rendering: a new burst each time `active` turns on, nothing when it is off.
  if (!active && state.phase !== 'idle') setState({ phase: 'idle', burst: state.burst })
  if (active && state.phase === 'idle') setState({ phase: reduced ? 'done' : 'playing', burst: state.burst + 1 })
  // Reduced motion switched on in the middle of a burst: stop drawing.
  if (active && reduced && state.phase === 'playing') setState({ phase: 'done', burst: state.burst })

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onDoneRef = useRef(onDone)
  const notifiedBurst = useRef(0)
  useLayoutEffect(() => {
    onDoneRef.current = onDone
  })

  const { phase, burst } = state

  useEffect(() => {
    if (phase !== 'playing') return
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d') ?? null
    if (!canvas || !context) {
      setState({ phase: 'done', burst })
      return
    }

    // The canvas matches the screen in device pixels, and follows it when the phone turns or the
    // window is resized mid-burst (stretched by the CSS, the paper would be drawn squashed). The
    // paper follows too: each piece keeps its place on the screen, in proportion (otherwise a
    // phone turned sideways would leave most of it below the new bottom edge).
    let dpr = 1
    let width = window.innerWidth
    let height = window.innerHeight
    const particles = createBurst({ width, height, count, colors: readConfettiColors() })
    const fit = () => {
      const nextWidth = window.innerWidth
      const nextHeight = window.innerHeight
      if (width > 0 && height > 0 && (nextWidth !== width || nextHeight !== height)) {
        rescaleParticles(particles, nextWidth / width, nextHeight / height)
      }
      width = nextWidth
      height = nextHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }
    fit()
    window.addEventListener('resize', fit)

    let frame = 0
    let last: number | null = null
    let elapsed = 0
    const tick = (now: number) => {
      const dt = last === null ? 0 : Math.min(MAX_FRAME_S, Math.max(0, (now - last) / 1000))
      last = now
      elapsed += dt * 1000
      stepParticles(particles, dt, height)
      drawParticles(context, particles, dpr, height, burstOpacity(elapsed))
      if (elapsed >= BURST_DURATION_MS || (elapsed > 600 && allFallen(particles, height))) {
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, canvas.width, canvas.height)
        setState({ phase: 'done', burst })
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fit)
    }
  }, [phase, burst, count])

  useEffect(() => {
    if (phase !== 'done' || notifiedBurst.current === burst) return
    notifiedBurst.current = burst
    onDoneRef.current?.()
  }, [phase, burst])

  if (phase !== 'playing' || typeof document === 'undefined') return null
  return createPortal(<canvas ref={canvasRef} className="confetti" aria-hidden="true" />, document.body)
}

function drawParticles(
  context: CanvasRenderingContext2D,
  particles: readonly ConfettiParticle[],
  dpr: number,
  height: number,
  opacity: number,
): void {
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, context.canvas.width, context.canvas.height)
  context.globalAlpha = opacity
  for (const p of particles) {
    if (!p.color || p.y - p.size * 2 > height) continue
    const cos = Math.cos(p.rotation)
    const sin = Math.sin(p.rotation)
    // The flip around the piece's own axis, drawn as a squash: it reads as paper turning over.
    const squash = Math.cos(p.flip)
    // scale(dpr) · translate(x, y) · rotate(rotation) · scale(1, squash)
    context.setTransform(dpr * cos, dpr * sin, -dpr * sin * squash, dpr * cos * squash, dpr * p.x, dpr * p.y)
    context.fillStyle = p.color
    if (p.shape === 'dot') {
      context.beginPath()
      context.arc(0, 0, p.size * 0.45, 0, Math.PI * 2)
      context.fill()
    } else if (p.shape === 'ribbon') {
      context.fillRect(-p.size * 0.32, -p.size * 0.85, p.size * 0.64, p.size * 1.7)
    } else {
      context.fillRect(-p.size / 2, -p.size / 2, p.size, p.size)
    }
  }
  context.globalAlpha = 1
}
