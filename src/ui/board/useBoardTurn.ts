/**
 * "Virar tabuleiro" animation. When the orientation changes, the new layout is rendered at
 * once (turned by 180° it looks exactly like the old one) and the playing surface then turns
 * half a circle back to rest, shrinking just enough to stay inside its frame, while every
 * piece and badge counter-rotates so they orbit upright, like a real board turned on a table.
 *
 * Purely cosmetic: skipped under prefers-reduced-motion and where the Web Animations API is
 * missing. Returns true while the turn is running (the board disables piece transitions and
 * new drags meanwhile).
 */
import { useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Color } from '../../game/types'

const STEPS = 24

/**
 * Largest scale at which a square turned by `angleDeg` still fits its own box, held at its
 * minimum (45°) through the middle of the turn so the board dips once instead of twice.
 */
export function turnScale(angleDeg: number): number {
  const a = Math.abs(angleDeg) % 180
  const fromAxis = Math.min(a, 180 - a)
  if (fromAxis >= 45) return Math.SQRT1_2
  const rad = (fromAxis * Math.PI) / 180
  return 1 / (Math.cos(rad) + Math.sin(rad))
}

const SURFACE_KEYFRAMES: Keyframe[] = Array.from({ length: STEPS + 1 }, (_, i) => {
  const progress = i / STEPS
  const angle = -180 + 180 * progress
  return { offset: progress, transform: `rotate(${angle}deg) scale(${turnScale(angle).toFixed(4)})` }
})

const COUNTER_KEYFRAMES: Keyframe[] = [{ transform: 'rotate(180deg)' }, { transform: 'rotate(0deg)' }]

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

/** Reads a duration token ("520ms" / "0.5s") from computed style. */
function readDuration(style: CSSStyleDeclaration, name: string, fallback: number): number {
  const raw = style.getPropertyValue(name).trim()
  const value = parseFloat(raw)
  if (!Number.isFinite(value)) return fallback
  return raw.endsWith('ms') ? value : raw.endsWith('s') ? value * 1000 : value
}

export function useBoardTurn(surfaceRef: RefObject<HTMLElement | null>, orientation: Color): boolean {
  const [turn, setTurn] = useState({ orientation, serial: 0, turning: false })
  let current = turn
  if (turn.orientation !== orientation) {
    current = { orientation, serial: turn.serial + 1, turning: true }
    setTurn(current)
  }
  const { serial, turning } = current

  useLayoutEffect(() => {
    if (!turning) return
    const finish = () => setTurn((t) => (t.serial === serial ? { ...t, turning: false } : t))
    const surface = surfaceRef.current
    if (!surface || typeof surface.animate !== 'function' || prefersReducedMotion()) {
      finish()
      return
    }
    const style = getComputedStyle(surface)
    const timing: KeyframeAnimationOptions = {
      duration: readDuration(style, '--dur-slow', 520) * 1.25,
      easing: style.getPropertyValue('--ease-in-out').trim() || 'ease-in-out',
    }
    const animations = [surface.animate(SURFACE_KEYFRAMES, timing)]
    surface.querySelectorAll<HTMLElement>('.board-piece-glyph, .board-badge').forEach((element) => {
      animations.push(element.animate(COUNTER_KEYFRAMES, timing))
    })
    let active = true
    Promise.all(animations.map((animation) => animation.finished)).then(
      () => {
        if (active) finish()
      },
      () => {
        // Cancelled by a newer turn or by unmounting.
      },
    )
    return () => {
      active = false
      animations.forEach((animation) => animation.cancel())
    }
  }, [serial, turning, surfaceRef])

  return turning
}
