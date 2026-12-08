/**
 * Static Exchange Evaluation (SEE) built on chess.js LEGAL moves, so pins, x-rays and
 * king safety are handled by the rules engine itself (we never reimplement rules).
 * Values are in points (Pawn 1, Knight/Bishop 3, Rook 5, Queen 9).
 *
 * Performance: chess.js builds every verbose move with a full legal-move generation (for its
 * SAN), so `moves({ verbose: true })` is quadratic. These helpers never ask for verbose move
 * lists: they find candidate capturers with `attackers()` (cheap attack tables) and let
 * `move()` decide legality (a pinned piece or an unsafe King capture simply throws).
 */
import { Chess, type Move } from 'chess.js'
import { PIECE_VALUE } from '../game/pieceInfo'
import type { Color, PieceSymbol, Square } from '../game/types'

/** Ordering value: the king recaptures last (it can only do so when the square is safe). */
const ORDER_VALUE: Record<PieceSymbol, number> = { ...PIECE_VALUE, k: 100 }

function promotionGain(move: Move): number {
  return move.promotion ? PIECE_VALUE[move.promotion] - PIECE_VALUE.p : 0
}

/** Squares of the side to move's pieces attacking `square`, least valuable first (King last). */
function attackersByValue(chess: Chess, square: Square): Square[] {
  const side = chess.turn()
  const value = (from: Square) => ORDER_VALUE[chess.get(from)?.type ?? 'k']
  return chess.attackers(square, side).sort((a, b) => value(a) - value(b))
}

/**
 * Plays the least valuable LEGAL capture onto `square` (pawns promote to a Queen) and returns
 * it, or null when the side to move has none. Never an en passant capture: `square` is occupied.
 */
function playLeastValuableCapture(chess: Chess, square: Square): Move | null {
  for (const from of attackersByValue(chess, square)) {
    try {
      return chess.move({ from, to: square, promotion: 'q' })
    } catch {
      // Illegal (pinned piece, King walking into check): try the next attacker.
    }
  }
  return null
}

/**
 * Net material (points) won by the side to move if it plays the capture `from` → `to` and both
 * sides then keep recapturing on `to` with their least valuable piece while it pays off.
 * Returns 0 if the move is not a legal capture.
 */
export function seeCapture(fen: string, from: Square, to: Square): number {
  const chess = new Chess(fen)
  let first: Move
  try {
    first = chess.move({ from, to, promotion: 'q' })
  } catch {
    return 0
  }
  if (!first.captured) return 0
  const gains: number[] = [PIECE_VALUE[first.captured] + promotionGain(first)]
  let onSquareValue = PIECE_VALUE[first.promotion ?? first.piece]
  const square = first.to
  for (let guard = 0; guard < 32; guard++) {
    const recapture = playLeastValuableCapture(chess, square)
    if (!recapture) break
    gains.push(onSquareValue + promotionGain(recapture) - gains[gains.length - 1])
    onSquareValue = PIECE_VALUE[recapture.promotion ?? recapture.piece]
  }
  for (let i = gains.length - 1; i > 0; i--) gains[i - 1] = Math.min(gains[i - 1], -gains[i])
  return gains[0]
}

/**
 * True when playing the capture `from` → `to` lets the other side answer with a checkmate in one.
 * Such a piece is "poisoned": winning it loses the game, so it is never offered as a gain.
 * Cheap on purpose: one legal move generation; chess.js marks a mating move with "#".
 */
export function captureAllowsMate(fen: string, from: Square, to: Square): boolean {
  const chess = new Chess(fen)
  try {
    chess.move({ from, to, promotion: 'q' })
  } catch {
    return false
  }
  return chess.moves().some((san) => san.endsWith('#'))
}

/**
 * Best SEE among the legal captures of the side to move onto `square` (0 if none or none pays).
 * A capture that allows a checkmate in one reply does not count (see captureAllowsMate).
 */
export function bestCaptureGain(fen: string, square: Square): { gain: number; from: Square | null } {
  const chess = new Chess(fen)
  const target = chess.get(square)
  const none = { gain: 0, from: null as Square | null }
  if (!target || target.color === chess.turn()) return none
  const options = chess
    .attackers(square, chess.turn())
    // 0 when the capture is illegal (pinned piece, unsafe King capture).
    .map((from) => ({ from, gain: seeCapture(fen, from, square), value: ORDER_VALUE[chess.get(from)?.type ?? 'k'] }))
    .filter((option) => option.gain > 0)
    // Best gain first; on ties, the least valuable attacker (the most natural capture to describe).
    .sort((a, b) => b.gain - a.gain || a.value - b.value)
  const safe = options.find((option) => !captureAllowsMate(fen, option.from, square))
  return safe ? { gain: safe.gain, from: safe.from } : none
}

/**
 * FEN of the same position with the other side to move (a "null move"), used to ask
 * "what could the opponent take if it were their turn?". Returns null when the side to move
 * is in check (a null move would be illegal, and engines must never see such a position).
 */
export function passTurnFen(fen: string): string | null {
  const chess = new Chess(fen)
  if (chess.inCheck()) return null
  try {
    chess.setTurn(chess.turn() === 'w' ? 'b' : 'w')
  } catch {
    return null
  }
  return chess.fen()
}

/**
 * Like passTurnFen, but also when the side to move is in check (e.g. a Knight fork with check):
 * only for chess.js static exchanges (radar), never for an engine. Kings are never victims there,
 * so the other pieces' exchanges stay meaningful. Null if chess.js cannot load the result.
 */
export function otherSideToMoveFen(fen: string): string | null {
  const normal = passTurnFen(fen)
  if (normal) return normal
  const fields = fen.split(' ')
  if (fields.length < 4) return null
  fields[1] = fields[1] === 'w' ? 'b' : 'w'
  fields[3] = '-'
  const flipped = fields.join(' ')
  try {
    return new Chess(flipped).fen()
  } catch {
    return null
  }
}

export interface EnPriseInfo {
  square: Square
  piece: PieceSymbol
  color: Color
  /** Points the attacker wins by capturing (SEE > 0). */
  gain: number
  /** Square of the attacker that wins it. */
  attacker: Square
}

/**
 * Pieces of `victim` color that the OTHER side can win right now by capture (SEE > 0, and the
 * capture does not allow a checkmate in one), given a FEN where that other side is to move.
 */
export function winnablePieces(fenWithAttackerToMove: string, victim: Color): EnPriseInfo[] {
  const chess = new Chess(fenWithAttackerToMove)
  const attacker = chess.turn()
  const result: EnPriseInfo[] = []
  if (attacker === victim) return result
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== victim || cell.type === 'k') continue
      // Cheap filter first: most pieces are not attacked at all.
      if (chess.attackers(cell.square, attacker).length === 0) continue
      const { gain, from } = bestCaptureGain(fenWithAttackerToMove, cell.square)
      if (gain > 0 && from) result.push({ square: cell.square, piece: cell.type, color: cell.color, gain, attacker: from })
    }
  }
  return result.sort((a, b) => b.gain - a.gain)
}
