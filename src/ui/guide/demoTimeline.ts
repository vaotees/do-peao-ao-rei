/**
 * Timeline of a mini-board demo, as plain numbers (milliseconds), so it can be tested without a
 * browser. One cycle: the reachable squares light up one by one, the piece glides to a target
 * and comes back (once per trip; a capture makes the captured piece vanish meanwhile), the
 * lights go out, a short rest, and it starts again. The piece glides back only when going back
 * is a move too (`movesBack`); the Pawn never moves backward, so it fades out on the target and
 * reappears on its square instead.
 */
import type { Square } from '../../game/types'
import { readDurationToken } from '../components/usePresence'
import { demoCell, type PieceDemo } from './pieceDemos'

export interface DemoDurations {
  /** Before the first light. */
  lead: number
  /** Between two lights (shortened when there are many squares). */
  step: number
  /** A light popping in (also how long a captured piece takes to vanish). */
  lightUp: number
  /** One straight glide (longer glides take a little longer). */
  glide: number
  /** Rest on the destination. */
  hold: number
  /** Between two trips. */
  gap: number
  /** Lights going out. */
  fade: number
  /** Before the next cycle. */
  rest: number
}

export const DEFAULT_DEMO_DURATIONS: DemoDurations = {
  lead: 520,
  step: 140,
  lightUp: 280,
  glide: 520,
  hold: 800,
  gap: 280,
  fade: 520,
  rest: 1040,
}

/** The light-up sequence never takes longer than this, however many squares there are. */
export const MAX_SEQUENCE_MS = 1800

/** Durations built from the motion tokens (--dur-fast, --dur-medium, --dur-slow). */
export function readDemoDurations(): DemoDurations {
  const fast = readDurationToken('--dur-fast', 140)
  const medium = readDurationToken('--dur-medium', 280)
  const slow = readDurationToken('--dur-slow', 520)
  return {
    lead: slow,
    step: fast,
    lightUp: medium,
    glide: slow,
    hold: slow + medium,
    gap: medium,
    fade: slow,
    rest: slow * 2,
  }
}

export interface DemoTimeline {
  /** Length of one cycle. */
  cycle: number
  /** When each reachable square lights up (in lighting order). */
  lights: { square: Square; on: number }[]
  /** How long a light takes to pop in, or a captured piece to vanish or come back. */
  popIn: number
  /** When all lights start going out, and how long they take. */
  lightsOff: number
  fadeOut: number
  /**
   * Position keys of the moving piece, in squares from its origin (dy grows downward). Between
   * keys it glides; two keys at the same time are a jump, made only while it is faded out.
   */
  moves: { at: number; dx: number; dy: number }[]
  /** While the piece is in the air (lifted). */
  lifts: { from: number; to: number }[]
  /** Captured pieces vanish at `out` and come back at `back`. */
  captures: { square: Square; out: number; back: number }[]
  /**
   * The way back of a piece that cannot move back (the Pawn): it fades out on the target from
   * `out`, jumps to its square unseen at `back` and fades in there. Each fade takes `popIn`.
   */
  resets: { out: number; back: number }[]
}

export function buildDemoTimeline(demo: PieceDemo, durations: DemoDurations = DEFAULT_DEMO_DURATIONS): DemoTimeline {
  const d = durations
  const count = demo.targets.length
  const step = count > 1 ? Math.min(d.step, MAX_SEQUENCE_MS / (count - 1)) : 0
  const lights = demo.targets.map((target, index) => ({ square: target.square, on: d.lead + index * step }))

  const origin = demoCell(demo, demo.origin)
  const offset = (square: Square) => {
    const cell = demoCell(demo, square)
    return { dx: cell.col - origin.col, dy: cell.row - origin.row }
  }
  const glideTime = (from: Square, to: Square) => {
    const a = offset(from)
    const b = offset(to)
    const squares = Math.max(Math.abs(a.dx - b.dx), Math.abs(a.dy - b.dy))
    return d.glide * (0.55 + 0.15 * Math.min(squares, 3))
  }

  const moves: DemoTimeline['moves'] = []
  const lifts: DemoTimeline['lifts'] = []
  const captures: DemoTimeline['captures'] = []
  const resets: DemoTimeline['resets'] = []
  let t = (count > 0 ? lights[count - 1].on : d.lead) + d.lightUp + d.gap

  for (const trip of demo.trips) {
    const path = [demo.origin, ...trip]
    const destination = path[path.length - 1]

    // There...
    moves.push({ at: t, ...offset(demo.origin) })
    const leave = t
    for (let i = 1; i < path.length; i++) {
      t += glideTime(path[i - 1], path[i])
      moves.push({ at: t, ...offset(path[i]) })
    }
    lifts.push({ from: leave, to: t })
    const arrive = t

    // ...a pause...
    t += d.hold
    moves.push({ at: t, ...offset(destination) })
    const turnBack = t

    // ...and back. A captured piece comes back once the target is free again.
    let capturedBack: number
    if (demo.movesBack) {
      // Along the same path (that is a move too).
      for (let i = path.length - 1; i > 0; i--) {
        t += glideTime(path[i], path[i - 1])
        moves.push({ at: t, ...offset(path[i - 1]) })
      }
      lifts.push({ from: turnBack, to: t })
      capturedBack = turnBack + d.lightUp / 2
    } else {
      // Never backward (the Pawn): it fades out, jumps home unseen and fades in, with no lift.
      const back = turnBack + d.lightUp
      moves.push({ at: back, ...offset(destination) }, { at: back, ...offset(demo.origin) })
      resets.push({ out: turnBack, back })
      t = back + d.lightUp
      capturedBack = back
    }

    if (demo.targets.some((target) => target.square === destination && target.capture)) {
      captures.push({ square: destination, out: arrive - d.lightUp, back: capturedBack })
    }
    t += d.gap
  }

  const lightsOff = t
  return {
    cycle: lightsOff + d.fade + d.rest,
    lights,
    popIn: d.lightUp,
    lightsOff,
    fadeOut: d.fade,
    moves,
    lifts,
    captures,
    resets,
  }
}
