/**
 * A small window of the board that shows how one piece moves: its reachable squares light up
 * one by one, then the piece glides to one of them and back (the Knight jumps its L over the
 * Pawns). The Pawn makes its double step and then captures; as it never moves backward, it
 * fades out on the target and reappears on its square instead of gliding back.
 *
 * - Visual only: role="img" with a text alternative (`label`).
 * - Under prefers-reduced-motion it is a still diagram: the piece in place and every reachable
 *   square marked (that is also what shows where the Web Animations API is missing).
 * - It pauses while off screen or while the tab is hidden.
 * - Web Animations on `transform` and `opacity` only, all with the same cycle, created together
 *   and paused together, so they never drift apart.
 */
import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import type { Square } from '../../game/types'
import { usePrefersReducedMotion } from '../components/useMediaQuery'
import { usePlayback } from '../effects/usePlayback'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { buildDemoTimeline, readDemoDurations, type DemoTimeline } from './demoTimeline'
import { demoCell, isDarkSquare, type PieceDemo } from './pieceDemos'
import './MiniBoard.css'

export interface MiniBoardProps {
  demo: PieceDemo
  /** Text alternative: what the animation (or, with reduced motion, the diagram) shows. */
  label: string
  className?: string
}

export function MiniBoard({ demo, label, className }: MiniBoardProps) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = usePrefersReducedMotion()
  const playing = usePlayback(ref)
  const animations = useRef<Animation[]>([])

  // Before the first paint, so the still diagram never flashes before the lights go out.
  useLayoutEffect(() => {
    const root = ref.current
    if (reduced || !root || typeof root.animate !== 'function') return
    const created = animateDemo(root, demo, buildDemoTimeline(demo, readDemoDurations()))
    animations.current = created
    return () => {
      for (const animation of created) animation.cancel()
      animations.current = []
    }
  }, [demo, reduced])

  useEffect(() => {
    for (const animation of animations.current) {
      if (playing) animation.play()
      else animation.pause()
    }
  }, [playing, demo, reduced])

  const style = { '--mini-cols': demo.files.length, '--mini-rows': demo.ranks.length } as CSSProperties
  const cell = (square: Square): CSSProperties => {
    const { col, row } = demoCell(demo, square)
    return { '--col': col, '--row': row } as CSSProperties
  }
  const mover = demo.pieces.find((piece) => piece.square === demo.origin)

  return (
    <div
      ref={ref}
      className={className ? `mini-board ${className}` : 'mini-board'}
      role="img"
      aria-label={label}
      data-motion={reduced ? 'still' : 'animated'}
      style={style}
    >
      <div className="mini-board-surface" aria-hidden="true">
        <div className="mini-board-squares">
          {demo.ranks.flatMap((rank) =>
            demo.files.map((file) => {
              const square = `${file}${rank}` as Square
              return (
                <span
                  key={square}
                  className={`mini-square mini-square--${isDarkSquare(square) ? 'dark' : 'light'}`}
                />
              )
            }),
          )}
        </div>
        <span className="mini-cell mini-origin" style={cell(demo.origin)} />
        {demo.targets.map((target) => (
          <span
            key={target.square}
            className={[
              'mini-cell',
              'mini-light',
              `mini-light--${isDarkSquare(target.square) ? 'on-dark' : 'on-light'}`,
              target.capture && 'mini-light--capture',
            ]
              .filter(Boolean)
              .join(' ')}
            data-light={target.square}
            style={cell(target.square)}
          />
        ))}
        {demo.pieces
          .filter((piece) => piece.square !== demo.origin)
          .map((piece) => (
            <span key={piece.square} className="mini-cell mini-piece" data-piece={piece.square} style={cell(piece.square)}>
              <PieceGlyph type={piece.type} color={piece.color} className="mini-glyph" />
            </span>
          ))}
        {mover && (
          <span className="mini-cell mini-piece mini-piece--mover" data-mover style={cell(demo.origin)}>
            <span className="mini-lift" data-lift>
              <PieceGlyph type={mover.type} color={mover.color} className="mini-glyph" />
            </span>
          </span>
        )}
      </div>
    </div>
  )
}

interface Easings {
  out: string
  inOut: string
  spring: string
}

function readEasings(): Easings {
  const styles = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => styles.getPropertyValue(name).trim() || fallback
  return {
    out: read('--ease-out', 'cubic-bezier(0.22, 1, 0.36, 1)'),
    inOut: read('--ease-in-out', 'cubic-bezier(0.65, 0, 0.35, 1)'),
    spring: read('--ease-spring', 'cubic-bezier(0.34, 1.56, 0.64, 1)'),
  }
}

/** Creates the demo's animations (one per light, the piece, its lift and any captured piece). */
function animateDemo(root: HTMLElement, demo: PieceDemo, timeline: DemoTimeline): Animation[] {
  const ease = readEasings()
  const at = (ms: number) => Math.min(1, Math.max(0, ms / timeline.cycle))
  const options: KeyframeAnimationOptions = { duration: timeline.cycle, iterations: Infinity, fill: 'both' }
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)
  const animations: Animation[] = []

  const off = { opacity: 0, transform: 'scale(0.4)' }
  const on = { opacity: 1, transform: 'scale(1)' }
  for (const light of timeline.lights) {
    const element = find(`[data-light="${light.square}"]`)
    if (!element) continue
    animations.push(
      element.animate(
        [
          { ...off, offset: 0 },
          { ...off, offset: at(light.on), easing: ease.spring },
          { ...on, offset: at(light.on + timeline.popIn) },
          { ...on, offset: at(timeline.lightsOff), easing: ease.out },
          { ...off, offset: at(timeline.lightsOff + timeline.fadeOut) },
          { ...off, offset: 1 },
        ],
        options,
      ),
    )
  }

  const mover = find('[data-mover]')
  if (mover) {
    const keys = [{ at: 0, dx: 0, dy: 0 }, ...timeline.moves, { at: timeline.cycle, dx: 0, dy: 0 }]
    animations.push(
      mover.animate(
        keys.map((key) => ({
          offset: at(key.at),
          transform: `translate(${key.dx * 100}%, ${key.dy * 100}%)`,
          easing: ease.inOut,
        })),
        options,
      ),
    )
  }

  // A piece that cannot move back (the Pawn) goes home unseen: it fades out on the target, jumps
  // (two position keys at the same time) and fades in on its square. No glide, no lift.
  if (mover && timeline.resets.length > 0) {
    const frames: Keyframe[] = [{ offset: 0, opacity: 1 }]
    for (const { out, back } of timeline.resets) {
      frames.push(
        { offset: at(out), opacity: 1, easing: ease.inOut },
        { offset: at(back), opacity: 0, easing: ease.out },
        { offset: at(back + timeline.popIn), opacity: 1 },
      )
    }
    frames.push({ offset: 1, opacity: 1 })
    animations.push(mover.animate(frames, options))
  }

  // In the air while it moves; the Knight jumps higher (it leaps over the Pawns).
  const lift = find('[data-lift]')
  if (lift) {
    const up = demo.type === 'n' ? 'translateY(-16%) scale(1.26)' : 'translateY(-6%) scale(1.1)'
    const frames: Keyframe[] = [{ offset: 0, transform: 'none' }]
    for (const { from, to } of timeline.lifts) {
      const rise = (to - from) * 0.3
      frames.push(
        { offset: at(from), transform: 'none', easing: ease.out },
        { offset: at(from + rise), transform: up },
        { offset: at(to - rise), transform: up, easing: ease.inOut },
        { offset: at(to), transform: 'none' },
      )
    }
    frames.push({ offset: 1, transform: 'none' })
    animations.push(lift.animate(frames, options))
  }

  for (const capture of timeline.captures) {
    const element = find(`[data-piece="${capture.square}"]`)
    if (!element) continue
    animations.push(
      element.animate(
        [
          { offset: 0, opacity: 1, transform: 'none' },
          { offset: at(capture.out), opacity: 1, transform: 'none', easing: ease.inOut },
          { offset: at(capture.out + timeline.popIn), opacity: 0, transform: 'scale(1.3)' },
          { offset: at(capture.back), opacity: 0, transform: 'scale(0.5)', easing: ease.spring },
          { offset: at(capture.back + timeline.popIn), opacity: 1, transform: 'none' },
          { offset: 1, opacity: 1, transform: 'none' },
        ],
        options,
      ),
    )
  }
  return animations
}
