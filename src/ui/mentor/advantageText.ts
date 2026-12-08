/**
 * Plain-Portuguese reading of the advantage thermometer. The bar receives White's share
 * (0..1, from whiteBarFraction); people get words, never a centipawn number.
 * Limits (distance of the share from the middle), with their rough engine equivalents on the
 * logistic curve: < 0.085 ≈ 60 cp (equal), < 0.2 ≈ 150 cp (small), < 0.38 ≈ 350 cp (clear),
 * < 0.49 ≈ 800 cp (big), beyond that (or a forced mate) decisive.
 */
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { Color } from '../../game/types'

export type AdvantageLevel = 'equal' | 'small' | 'clear' | 'big' | 'decisive'

export interface AdvantageReading {
  level: AdvantageLevel
  /** Side ahead, or null when the game is balanced. */
  side: Color | null
  /** "Equilibrado", "Vantagem pequena das Brancas"... */
  text: string
}

const LIMITS: readonly (readonly [number, AdvantageLevel])[] = [
  [0.085, 'equal'],
  [0.2, 'small'],
  [0.38, 'clear'],
  [0.49, 'big'],
]

const LEVEL_WORD: Record<Exclude<AdvantageLevel, 'equal'>, string> = {
  small: 'pequena',
  clear: 'clara',
  big: 'grande',
  decisive: 'decisiva',
}

/** Clamps anything (NaN included) into 0..1. */
export function clampShare(share: number): number {
  if (!Number.isFinite(share)) return 0.5
  return Math.min(1, Math.max(0, share))
}

export function describeAdvantage(whiteShare: number): AdvantageReading {
  const share = clampShare(whiteShare)
  const distance = Math.abs(share - 0.5)
  const level = LIMITS.find(([limit]) => distance < limit)?.[1] ?? 'decisive'
  if (level === 'equal') return { level, side: null, text: 'Equilibrado' }
  const side: Color = share > 0.5 ? 'w' : 'b'
  return { level, side, text: `Vantagem ${LEVEL_WORD[level]} das ${COLOR_NAME_PT[side]}` }
}
