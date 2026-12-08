/** Helpers to compare and display engine scores. */
import type { Score } from './types'

export type Side = 'w' | 'b'

/** Centipawn value used for forced mates (larger than any material balance). */
export const MATE_CP = 100_000

/** Converts a score to a single comparable number (mates become ±MATE_CP adjusted by distance). */
export function scoreToCp(score: Score): number {
  if (score.kind === 'cp') return score.value
  if (score.moves > 0) return MATE_CP - score.moves
  if (score.moves < 0) return -MATE_CP - score.moves
  return -MATE_CP
}

/** The same score seen by the other side. */
export function negateScore(score: Score): Score {
  if (score.kind === 'cp') return { kind: 'cp', value: -score.value }
  // "mate 0" means the side to move is already checkmated: for the other side that is a won
  // position, the closest representable value being "mate in 1".
  return { kind: 'mate', moves: score.moves === 0 ? 1 : -score.moves }
}

/** Converts a side-to-move score into White's point of view. */
export function toWhitePerspective(score: Score, sideToMove: Side): Score {
  return sideToMove === 'w' ? score : negateScore(score)
}

/** True when the side to move is being mated (now or by force). */
export function isMatedScore(score: Score): boolean {
  return score.kind === 'mate' && score.moves <= 0
}

/**
 * Expected share of the "advantage bar" for White (0..1), using the usual logistic curve
 * (≈ +400 cp → 91%). Scores must be from White's perspective.
 */
export function whiteBarFraction(whiteScore: Score): number {
  if (whiteScore.kind === 'mate') {
    if (whiteScore.moves > 0) return 1
    return 0 // White gets mated (or already is: "mate 0")
  }
  const clamped = Math.max(-2000, Math.min(2000, whiteScore.value))
  return 1 / (1 + Math.pow(10, -clamped / 400))
}
