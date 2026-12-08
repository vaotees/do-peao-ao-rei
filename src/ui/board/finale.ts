/**
 * Checkmate in slow motion (BoardView's `checkmate`): the mating move slides MATE_SLOW_MOTION
 * times slower than a normal move (the spring token, --dur-move), and once it lands three
 * stronger check waves roll out from the mated King, one --dur-medium apart, each
 * MATE_WAVE_STRETCH times longer than a normal one. BoardView.css uses the same factors
 * (--board-mate-slow, --board-mate-stretch, the waves' delays; boardStyles.node.test.ts keeps
 * them equal), and the game screen waits for the whole finale, the last wave included, before the
 * end-of-game dialog opens. Everything comes from the duration tokens: with
 * prefers-reduced-motion there is no slow motion, no wave and nothing to wait for.
 */
import { prefersReducedMotion } from '../components/useMediaQuery'
import { readDurationToken } from '../components/usePresence'

export const MATE_SLOW_MOTION = 2.5
export const MATE_WAVE_STRETCH = 1.4
/** The last of the finale's three waves starts this many --dur-medium after the first. */
export const MATE_LAST_WAVE_STEP = 2

/** How long the mating move takes to land, in ms (0 with reduced motion). */
export function mateSlideMs(): number {
  if (prefersReducedMotion()) return 0
  return readDurationToken('--dur-move', 180) * MATE_SLOW_MOTION
}

/** From the mating move to the end of the last wave on the mated King, in ms (0 with reduced motion). */
export function mateFinaleMs(): number {
  if (prefersReducedMotion()) return 0
  // The check wave's duration, as in BoardView.css (--board-dur-wave).
  const wave =
    readDurationToken('--dur-slow', 520) + readDurationToken('--dur-medium', 280) + readDurationToken('--dur-instant', 80)
  const lastWaveDelay = readDurationToken('--dur-medium', 280) * MATE_LAST_WAVE_STEP
  return mateSlideMs() + lastWaveDelay + wave * MATE_WAVE_STRETCH
}
