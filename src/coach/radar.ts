/**
 * Danger radar (private help). From the point of view of `me`, in a position where it is my turn:
 *  - danger: my pieces the opponent could win by capture if it were their move (attacked and
 *    insufficiently defended), computed with a null move. Also while I am in check: a Knight
 *    fork with check still shows the ring on the other piece it attacks;
 *  - opportunity: opponent pieces I can capture right now with a material gain.
 * A capture that lets the other side give checkmate in one is never a gain (a "poisoned" piece).
 * Pure function over chess.js: no engine needed, so it is instant.
 */
import { Chess } from 'chess.js'
import type { Color, Square } from '../game/types'
import { otherSideToMoveFen, winnablePieces, type EnPriseInfo } from './see'

export interface RadarResult {
  danger: EnPriseInfo[]
  opportunity: EnPriseInfo[]
}

export function computeRadar(fen: string, me: Color): RadarResult {
  const chess = new Chess(fen)
  const opponent: Color = me === 'w' ? 'b' : 'w'
  if (chess.isGameOver()) return { danger: [], opportunity: [] }
  // Opportunities only make sense when it is my move.
  const opportunity = chess.turn() === me ? winnablePieces(fen, opponent) : []
  const opponentToMoveFen = chess.turn() === opponent ? fen : otherSideToMoveFen(fen)
  const danger = opponentToMoveFen ? winnablePieces(opponentToMoveFen, me) : []
  return { danger, opportunity }
}

export function radarSquares(result: RadarResult): { danger: Square[]; opportunity: Square[] } {
  return { danger: result.danger.map((d) => d.square), opportunity: result.opportunity.map((o) => o.square) }
}
