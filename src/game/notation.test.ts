// @vitest-environment node
// (No DOM on purpose: the game core must also run in a Web Worker or on a server.)
/**
 * Portuguese notation shown on screen: Rei = R, Dama = D, Torre = T, Bispo = B, Cavalo = C,
 * pawns without a letter. Internally everything stays in chess.js SAN (K, Q, R, B, N).
 */
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { ChessGame } from './chessGame'
import { toNotationRows, toPortugueseSan } from './notation'
import type { MoveRecord } from './types'

function playAll(game: ChessGame, moves: readonly string[]): MoveRecord[] {
  return moves.map((notation) => {
    const record = game.moveFromNotation(notation)
    if (!record) throw new Error(`Move "${notation}" was rejected in ${game.fen()}`)
    return record
  })
}

describe('toPortugueseSan', () => {
  it.each([
    ['Ke2', 'Re2'],
    ['Qd1', 'Dd1'],
    ['Rd1', 'Td1'],
    ['Bc4', 'Bc4'],
    ['Nf3', 'Cf3'],
  ])('translates the piece letter: %s -> %s', (san, pt) => {
    expect(toPortugueseSan(san)).toBe(pt)
  })

  it.each([
    ['Nbd7', 'Cbd7'],
    ['Nfd7', 'Cfd7'],
    ['R1e2', 'T1e2'],
    ['R3e2', 'T3e2'],
    ['Rad1', 'Tad1'],
    ['Qee1', 'Dee1'],
    ['Q1e1', 'D1e1'],
    ['Qh4e1', 'Dh4e1'],
  ])('keeps the disambiguation: %s -> %s', (san, pt) => {
    expect(toPortugueseSan(san)).toBe(pt)
  })

  it.each([
    ['Nxe5', 'Cxe5'],
    ['Qxd8', 'Dxd8'],
    ['Rxe2', 'Txe2'],
    // King takes: "R" must not be translated a second time into "T".
    ['Kxe2', 'Rxe2'],
    ['Bxb7', 'Bxb7'],
    ['exd5', 'exd5'],
    // The b-file stays a lowercase file, it is not the Bishop.
    ['bxc3', 'bxc3'],
  ])('keeps captures: %s -> %s', (san, pt) => {
    expect(toPortugueseSan(san)).toBe(pt)
  })

  it.each([
    ['Bb5+', 'Bb5+'],
    ['Nf6+', 'Cf6+'],
    ['Rh7+', 'Th7+'],
    ['Qh4#', 'Dh4#'],
    ['Qxf7#', 'Dxf7#'],
    ['Rxe8#', 'Txe8#'],
  ])('keeps check and mate marks: %s -> %s', (san, pt) => {
    expect(toPortugueseSan(san)).toBe(pt)
  })

  it.each([
    ['exd8=Q+', 'exd8=D+'],
    ['e8=Q', 'e8=D'],
    ['e8=R', 'e8=T'],
    ['e8=B', 'e8=B'],
    ['e8=N', 'e8=C'],
    ['bxa8=N', 'bxa8=C'],
    ['a1=Q#', 'a1=D#'],
  ])('translates the promotion piece: %s -> %s', (san, pt) => {
    expect(toPortugueseSan(san)).toBe(pt)
  })

  it.each(['O-O', 'O-O-O', 'O-O+', 'O-O-O#'])('leaves castling unchanged: %s', (san) => {
    expect(toPortugueseSan(san)).toBe(san)
  })

  it.each(['e4', 'd5', 'h3', 'a6', 'exd6', 'gxh8'])('leaves pawn moves unchanged: %s', (san) => {
    expect(toPortugueseSan(san)).toBe(san)
  })

  it('translates every SAN chess.js produces into Portuguese letters only', () => {
    const positions = [
      undefined, // initial position
      'r3k2r/pppqpppp/2n5/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1',
      'rnbqkb1r/ppp1pppp/3p1n2/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 1 3',
      '1k6/8/8/8/4Q2Q/8/8/K6Q w - - 0 1',
      '3r1n2/4P3/8/8/8/8/k7/4K3 w - - 0 1',
      'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
    ]
    for (const fen of positions) {
      const sans = new Chess(fen).moves()
      const translated = sans.map(toPortugueseSan)
      for (const [i, pt] of translated.entries()) {
        expect(pt).toMatch(/^(?:[RDTBC]?[a-h]?[1-8]?x?[a-h][1-8](?:=[DTBC])?|O-O(?:-O)?)[+#]?$/)
        expect(pt).toHaveLength(sans[i].length)
      }
      // Two different moves never look the same on screen.
      expect(new Set(translated).size).toBe(sans.length)
    }
  })
})

describe('toNotationRows', () => {
  it('returns no rows for an empty history', () => {
    expect(toNotationRows([])).toEqual([])
  })

  it('pairs White and Black moves into numbered rows, in Portuguese', () => {
    const history = playAll(new ChessGame(), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'])
    expect(toNotationRows(history)).toEqual([
      { moveNumber: 1, white: { ply: 1, san: 'e4' }, black: { ply: 2, san: 'e5' } },
      { moveNumber: 2, white: { ply: 3, san: 'Cf3' }, black: { ply: 4, san: 'Cc6' } },
      { moveNumber: 3, white: { ply: 5, san: 'Bb5' }, black: { ply: 6, san: 'a6' } },
    ])
  })

  it('leaves the last row without a Black move when the count is odd', () => {
    const history = playAll(new ChessGame(), ['e4', 'e5', 'Nf3'])
    const rows = toNotationRows(history)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toEqual({ moveNumber: 2, white: { ply: 3, san: 'Cf3' } })
    expect(rows[1].black).toBeUndefined()
  })

  it('starts with a Black-only row when the game begins with Black to move', () => {
    const game = new ChessGame('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
    const history = playAll(game, ['e5', 'Nf3', 'Nc6'])
    const rows = toNotationRows(history)
    expect(rows).toEqual([
      { moveNumber: 1, black: { ply: 1, san: 'e5' } },
      { moveNumber: 2, white: { ply: 2, san: 'Cf3' }, black: { ply: 3, san: 'Cc6' } },
    ])
    expect(rows[0].white).toBeUndefined()
  })

  it('follows the move number of the starting position', () => {
    const game = new ChessGame('4k3/8/8/8/8/8/8/4K2R b K - 5 12')
    const history = playAll(game, ['Kd7', 'Rh7+', 'Ke6'])
    expect(toNotationRows(history)).toEqual([
      { moveNumber: 12, black: { ply: 1, san: 'Rd7' } },
      { moveNumber: 13, white: { ply: 2, san: 'Th7+' }, black: { ply: 3, san: 'Re6' } },
    ])
  })

  it('shows castling, promotion and mate in Portuguese', () => {
    const castling = playAll(new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), ['O-O', 'O-O-O'])
    expect(toNotationRows(castling)).toEqual([
      { moveNumber: 1, white: { ply: 1, san: 'O-O' }, black: { ply: 2, san: 'O-O-O' } },
    ])
    const promotion = playAll(new ChessGame('3r4/4P3/8/k7/8/8/8/4K3 w - - 0 1'), ['exd8=N'])
    expect(toNotationRows(promotion)[0].white?.san).toBe('exd8=C')
    const foolsMate = playAll(new ChessGame(), ['f3', 'e5', 'g4', 'Qh4#'])
    expect(toNotationRows(foolsMate)[1]).toEqual({
      moveNumber: 2,
      white: { ply: 3, san: 'g4' },
      black: { ply: 4, san: 'Dh4#' },
    })
  })

  it('does not modify the history it receives', () => {
    const history = playAll(new ChessGame(), ['e4', 'e5', 'Nf3'])
    const copy = structuredClone(history)
    toNotationRows(history)
    expect(history).toEqual(copy)
  })
})
