import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { piecesOf } from '../../game/chessGame'
import type { BoardPiece, Square } from '../../game/types'
import { diffPieces, trackPieces, type PieceIdFactory, type TrackedPiece } from './pieceIdentity'

function idFactory(): PieceIdFactory {
  let n = 0
  return (piece) => `${piece.color}${piece.type}#${++n}`
}

/** Plays `moves` (SAN) on top of `fen` and returns the board before and after. */
function boards(fen: string | undefined, moves: string[]): { before: BoardPiece[]; after: BoardPiece[] } {
  const chess = new Chess(fen)
  const before = piecesOf(chess)
  for (const move of moves) chess.move(move)
  return { before, after: piecesOf(chess) }
}

function idOn(pieces: readonly TrackedPiece[], square: Square): string | undefined {
  return pieces.find((piece) => piece.square === square)?.id
}

describe('diffPieces', () => {
  it('keeps every id on a normal move and slides the moved piece', () => {
    const { before, after } = boards(undefined, ['e4'])
    const tracked = trackPieces(before, idFactory())
    const pawn = idOn(tracked, 'e2')!
    const diff = diffPieces(tracked, after, idFactory())

    expect(diff.changed).toBe(true)
    expect(idOn(diff.pieces, 'e4')).toBe(pawn)
    expect(diff.moved.get(pawn)).toBe('e2')
    expect(diff.moved.size).toBe(1)
    expect(diff.removed).toEqual([])
    expect(diff.added.size).toBe(0)
    // Every other piece kept its id.
    expect(new Set(diff.pieces.map((piece) => piece.id))).toEqual(new Set(tracked.map((piece) => piece.id)))
  })

  it('keeps the previous order so the DOM never reorders', () => {
    const { before, after } = boards(undefined, ['Nf3'])
    const tracked = trackPieces(before, idFactory())
    const diff = diffPieces(tracked, after, idFactory())
    expect(diff.pieces.map((piece) => piece.id)).toEqual(tracked.map((piece) => piece.id))
  })

  it('captures: the capturer slides and the captured piece is removed on its square', () => {
    const chess = new Chess()
    chess.move('e4')
    chess.move('d5')
    const tracked = trackPieces(piecesOf(chess), idFactory())
    const capturer = idOn(tracked, 'e4')!
    const victim = idOn(tracked, 'd5')!
    chess.move('exd5')
    const diff = diffPieces(tracked, piecesOf(chess), idFactory())

    expect(diff.pieces).toHaveLength(31)
    expect(idOn(diff.pieces, 'd5')).toBe(capturer)
    expect(diff.moved.get(capturer)).toBe('e4')
    expect(diff.removed).toEqual([{ id: victim, square: 'd5', type: 'p', color: 'b' }])
  })

  it('castling moves both the king and the rook', () => {
    const fen = 'r3k2r/pppq1ppp/2npbn2/4p3/2B1P3/2NP1N2/PPP2PPP/R2QK2R w KQkq - 0 1'
    const { before, after } = boards(fen, ['O-O'])
    const tracked = trackPieces(before, idFactory())
    const king = idOn(tracked, 'e1')!
    const rook = idOn(tracked, 'h1')!
    const diff = diffPieces(tracked, after, idFactory())

    expect(idOn(diff.pieces, 'g1')).toBe(king)
    expect(idOn(diff.pieces, 'f1')).toBe(rook)
    expect(diff.moved.get(king)).toBe('e1')
    expect(diff.moved.get(rook)).toBe('h1')
    expect(diff.removed).toEqual([])
    expect(diff.added.size).toBe(0)
  })

  it('en passant removes the captured pawn from its own square', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3'
    const { before, after } = boards(fen, ['exd6'])
    const tracked = trackPieces(before, idFactory())
    const pawn = idOn(tracked, 'e5')!
    const victim = idOn(tracked, 'd5')!
    const diff = diffPieces(tracked, after, idFactory())

    expect(idOn(diff.pieces, 'd6')).toBe(pawn)
    expect(diff.moved.get(pawn)).toBe('e5')
    expect(diff.removed.map((piece) => [piece.id, piece.square])).toEqual([[victim, 'd5']])
  })

  it('promotion keeps the pawn identity, changes its type and removes the captured piece', () => {
    const fen = '6kr/6P1/8/8/8/8/8/4K3 w - - 0 1'
    const { before, after } = boards(fen, ['gxh8=Q+'])
    const tracked = trackPieces(before, idFactory())
    const pawn = idOn(tracked, 'g7')!
    const rook = idOn(tracked, 'h8')!
    const diff = diffPieces(tracked, after, idFactory())

    const queen = diff.pieces.find((piece) => piece.square === 'h8')!
    expect(queen).toMatchObject({ id: pawn, type: 'q', color: 'w' })
    expect(diff.transformed.has(pawn)).toBe(true)
    expect(diff.moved.get(pawn)).toBe('g7')
    expect(diff.removed.map((piece) => piece.id)).toEqual([rook])
    expect(diff.added.size).toBe(0)
  })

  it('promotion without capture (underpromotion to a knight) for black', () => {
    const fen = '4k3/8/8/8/8/8/p7/4K3 b - - 0 1'
    const { before, after } = boards(fen, ['a1=N'])
    const tracked = trackPieces(before, idFactory())
    const pawn = idOn(tracked, 'a2')!
    const diff = diffPieces(tracked, after, idFactory())

    expect(diff.pieces.find((piece) => piece.square === 'a1')).toMatchObject({ id: pawn, type: 'n', color: 'b' })
    expect(diff.transformed.has(pawn)).toBe(true)
  })

  it('undo of a capture slides the capturer back and brings the captured piece in as new', () => {
    const chess = new Chess()
    chess.move('e4')
    chess.move('d5')
    const beforeCapture = piecesOf(chess)
    chess.move('exd5')
    const afterCapture = piecesOf(chess)
    chess.undo()
    const afterUndo = piecesOf(chess)

    const ids = idFactory()
    const first = diffPieces(trackPieces(beforeCapture, ids), afterCapture, ids)
    const capturer = idOn(first.pieces, 'd5')!
    const undo = diffPieces(first.pieces, afterUndo, ids)

    expect(idOn(undo.pieces, 'e4')).toBe(capturer)
    expect(undo.moved.get(capturer)).toBe('d5')
    const restored = idOn(undo.pieces, 'd5')!
    expect(undo.added.has(restored)).toBe(true)
    expect(restored).not.toBe(first.removed[0].id)
    expect(undo.removed).toEqual([])
  })

  it('undo of a promotion turns the piece back into the same pawn', () => {
    const chess = new Chess('6kr/6P1/8/8/8/8/8/4K3 w - - 0 1')
    const before = piecesOf(chess)
    chess.move('gxh8=Q+')
    const promoted = piecesOf(chess)
    chess.undo()
    const restored = piecesOf(chess)

    const ids = idFactory()
    const forward = diffPieces(trackPieces(before, ids), promoted, ids)
    const queen = idOn(forward.pieces, 'h8')!
    const back = diffPieces(forward.pieces, restored, ids)

    expect(back.pieces.find((piece) => piece.square === 'g7')).toMatchObject({ id: queen, type: 'p' })
    expect(back.transformed.has(queen)).toBe(true)
    expect(back.added.size).toBe(1) // the black rook comes back
  })

  it('matches identical pieces nearest first', () => {
    const before: BoardPiece[] = [
      { square: 'a1', type: 'r', color: 'w' },
      { square: 'h1', type: 'r', color: 'w' },
    ]
    const after: BoardPiece[] = [
      { square: 'g1', type: 'r', color: 'w' },
      { square: 'b1', type: 'r', color: 'w' },
    ]
    const tracked = trackPieces(before, idFactory())
    const diff = diffPieces(tracked, after, idFactory())
    expect(idOn(diff.pieces, 'b1')).toBe(tracked[0].id)
    expect(idOn(diff.pieces, 'g1')).toBe(tracked[1].id)
  })

  it('returns the previous array when nothing changed (flipping the board keeps every id)', () => {
    const start = piecesOf(new Chess())
    const tracked = trackPieces(start, idFactory())
    // A flipped board receives the same pieces (maybe as a new array, in another order).
    const diff = diffPieces(tracked, [...start].reverse(), idFactory())
    expect(diff.changed).toBe(false)
    expect(diff.pieces).toBe(tracked)
  })

  it('does not confuse a pawn reaching the last rank of the other color with a promotion', () => {
    // A black pawn vanishing from a7 and a white queen appearing on a8 are unrelated.
    const before: BoardPiece[] = [{ square: 'a7', type: 'p', color: 'b' }]
    const after: BoardPiece[] = [{ square: 'a8', type: 'q', color: 'w' }]
    const tracked = trackPieces(before, idFactory())
    const diff = diffPieces(tracked, after, idFactory())
    expect(diff.removed.map((piece) => piece.id)).toEqual([tracked[0].id])
    expect(diff.added.size).toBe(1)
  })
})
