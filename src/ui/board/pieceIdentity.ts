/**
 * Stable identity for the pieces drawn on the board, so that a move animates as the SAME
 * element sliding to its new square (instead of one piece vanishing and another appearing),
 * a captured piece can dissolve in place, and a restored piece can fade in.
 *
 * diffPieces() compares two pictures of the board (it knows no chess rules):
 *  1. a piece still on the same square with the same type and color keeps its id;
 *  2. a piece that appeared is matched to a vanished piece of the same color and type,
 *     nearest first (a normal move, both pieces of a castling, the capturing piece);
 *  3. a promotion is matched too: a pawn vanished from its 7th rank and a new piece of the
 *     same color appeared on the last rank, on the same or an adjacent file (and the reverse,
 *     for the undo of a promotion);
 *  4. pieces still unmatched get fresh ids (e.g. an undo restoring a captured piece);
 *  5. vanished pieces still unmatched are reported as removed, on the square where they
 *     were (a capture; the en passant pawn disappears from its own square).
 */
import type { BoardPiece, Color, PieceSymbol, Square } from '../../game/types'
import { fileIndex, rankIndex, squareDistance2 } from './geometry'

export interface TrackedPiece extends BoardPiece {
  /** Stable identity: the same physical piece keeps its id from one position to the next. */
  id: string
}

export interface PieceDiff {
  /**
   * Pieces now on the board in a STABLE order: surviving pieces keep their previous order and
   * new pieces are appended (so the DOM never reorders, which would cancel CSS transitions).
   * When nothing changed this is the previous array itself.
   */
  pieces: readonly TrackedPiece[]
  /** Pieces that left the board, at the square where they were last seen. */
  removed: readonly TrackedPiece[]
  /** Ids of pieces that changed square in this update, mapped to the square they came from. */
  moved: ReadonlyMap<string, Square>
  /** Ids of pieces that are new on the board. */
  added: ReadonlySet<string>
  /** Ids of pieces that kept their identity but changed type (promotion, or its undo). */
  transformed: ReadonlySet<string>
  /** False when the picture did not change at all. */
  changed: boolean
}

export type PieceIdFactory = (piece: BoardPiece) => string

/** First picture of the board: every piece gets a fresh id. */
export function trackPieces(pieces: readonly BoardPiece[], makeId: PieceIdFactory): TrackedPiece[] {
  return pieces.map((piece) => ({ square: piece.square, type: piece.type, color: piece.color, id: makeId(piece) }))
}

const PROMOTION_PIECES: ReadonlySet<PieceSymbol> = new Set<PieceSymbol>(['q', 'r', 'b', 'n'])

/** 0 = the color's own back rank … 7 = the promotion rank. */
function relativeRank(square: Square, color: Color): number {
  const rank = rankIndex(square)
  return color === 'w' ? rank : 7 - rank
}

function isSamePiece(before: BoardPiece, after: BoardPiece): boolean {
  return before.type === after.type && before.color === after.color
}

function isPromotionPair(before: BoardPiece, after: BoardPiece): boolean {
  if (before.color !== after.color) return false
  if (Math.abs(fileIndex(before.square) - fileIndex(after.square)) > 1) return false
  const from = relativeRank(before.square, before.color)
  const to = relativeRank(after.square, after.color)
  // A pawn on the 7th rank became a new piece on the 8th.
  if (before.type === 'p' && PROMOTION_PIECES.has(after.type)) return from === 6 && to === 7
  // Undo of a promotion: the promoted piece went back to being a pawn on the 7th rank.
  if (after.type === 'p' && PROMOTION_PIECES.has(before.type)) return from === 7 && to === 6
  return false
}

export function diffPieces(
  previous: readonly TrackedPiece[],
  next: readonly BoardPiece[],
  makeId: PieceIdFactory,
): PieceDiff {
  const nextIds: Array<string | undefined> = new Array(next.length)
  const previousUsed: boolean[] = new Array(previous.length).fill(false)
  const moved = new Map<string, Square>()
  const added = new Set<string>()
  const transformed = new Set<string>()

  // 1. Same square, same piece: nothing happened to it.
  const previousBySquare = new Map<Square, number>()
  previous.forEach((piece, index) => previousBySquare.set(piece.square, index))
  next.forEach((piece, i) => {
    const j = previousBySquare.get(piece.square)
    if (j === undefined || previousUsed[j] || !isSamePiece(previous[j], piece)) return
    nextIds[i] = previous[j].id
    previousUsed[j] = true
  })

  // Greedy nearest-first matching between pieces that appeared and pieces that vanished.
  const pairUp = (accept: (before: BoardPiece, after: BoardPiece) => boolean, onMatch?: (id: string) => void) => {
    const candidates: Array<{ j: number; i: number; distance: number }> = []
    next.forEach((after, i) => {
      if (nextIds[i] !== undefined) return
      previous.forEach((before, j) => {
        if (!previousUsed[j] && accept(before, after)) {
          candidates.push({ j, i, distance: squareDistance2(before.square, after.square) })
        }
      })
    })
    candidates.sort((a, b) => a.distance - b.distance || a.j - b.j || a.i - b.i)
    for (const { j, i } of candidates) {
      if (previousUsed[j] || nextIds[i] !== undefined) continue
      const before = previous[j]
      previousUsed[j] = true
      nextIds[i] = before.id
      if (before.square !== next[i].square) moved.set(before.id, before.square)
      onMatch?.(before.id)
    }
  }

  // 2. Moves (including both pieces of a castling and a capturing piece).
  pairUp(isSamePiece)
  // 3. Promotions and their undo.
  pairUp(isPromotionPair, (id) => transformed.add(id))

  // 4. Brand-new pieces.
  next.forEach((piece, i) => {
    if (nextIds[i] !== undefined) return
    const id = makeId(piece)
    nextIds[i] = id
    added.add(id)
  })

  // 5. Removed pieces.
  const removed = previous.filter((_, j) => !previousUsed[j])

  const changed = removed.length > 0 || added.size > 0 || moved.size > 0 || transformed.size > 0
  if (!changed) {
    return { pieces: previous, removed, moved, added, transformed, changed }
  }

  const nextIndexById = new Map<string, number>()
  nextIds.forEach((id, i) => nextIndexById.set(id as string, i))
  const pieces: TrackedPiece[] = []
  for (const before of previous) {
    const i = nextIndexById.get(before.id)
    if (i !== undefined) pieces.push({ square: next[i].square, type: next[i].type, color: next[i].color, id: before.id })
  }
  next.forEach((piece, i) => {
    const id = nextIds[i] as string
    if (added.has(id)) pieces.push({ square: piece.square, type: piece.type, color: piece.color, id })
  })
  return { pieces, removed, moved, added, transformed, changed }
}
