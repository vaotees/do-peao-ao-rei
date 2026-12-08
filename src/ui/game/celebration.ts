/**
 * How the end of a game sounds and whether it is celebrated (confetti), decided from the shared
 * result only, never from anyone's private help:
 * - against the computer, only the human's win is celebrated ('win' and confetti); a loss or a
 *   draw ends with the calm 'end' sound and nothing else;
 * - between two friends, a checkmate is celebrated for its winner (the result is shared by both
 *   players: it reveals nothing private); a draw ends with 'end'.
 */
import type { SoundName } from '../../audio/sounds'
import type { GameResult } from '../../game/types'
import type { Perspective } from './gameText'

export function celebratesWin(result: GameResult, perspective: Perspective | null): boolean {
  if (result.winner === null) return false
  return perspective ? result.winner === perspective.human : result.reason === 'checkmate'
}

/** The sound that follows the last move of a game. */
export function endOfGameSound(result: GameResult, perspective: Perspective | null): SoundName {
  return celebratesWin(result, perspective) ? 'win' : 'end'
}
