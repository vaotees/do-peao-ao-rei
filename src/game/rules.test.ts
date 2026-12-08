// @vitest-environment node
// (No DOM on purpose: the game core must also run in a Web Worker or on a server.)
/**
 * Chess rules as seen through ChessGame. chess.js is the single source of truth for the
 * rules; these tests pin the behaviors the teaching UI depends on: castling, en passant,
 * promotion, check, checkmate, stalemate and every draw the snapshot can report.
 */
import { describe, expect, it } from 'vitest'
import { ChessGame } from './chessGame'
import type { CastleSide, Color, MoveInput, MoveRecord, PieceSymbol, Square } from './types'

/** Plays moves given in SAN or UCI and fails loudly when one of them is rejected. */
function play(game: ChessGame, moves: readonly string[]): MoveRecord[] {
  return moves.map((notation) => {
    const record = game.moveFromNotation(notation)
    if (!record) throw new Error(`Move "${notation}" was rejected in ${game.fen()}`)
    return record
  })
}

/** Plays a coordinate move (as the board does) and fails loudly when it is rejected. */
function mustMove(game: ChessGame, input: MoveInput): MoveRecord {
  const record = game.move(input)
  if (!record) throw new Error(`Move ${input.from}-${input.to} was rejected in ${game.fen()}`)
  return record
}

function pieceAt(game: ChessGame, square: Square): { type: PieceSymbol; color: Color } | null {
  const piece = game.snapshot().pieces.find((p) => p.square === square)
  return piece ? { type: piece.type, color: piece.color } : null
}

/** A single field of the current FEN: 2 = castling rights, 3 = en passant, 4 = half-move clock. */
const fenField = (game: ChessGame, index: number) => game.fen().split(' ')[index]

describe('castling', () => {
  const BOARD = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R'

  interface CastlingCase {
    name: string
    color: Color
    side: CastleSide
    king: { from: Square; to: Square }
    rook: { from: Square; to: Square }
    san: string
    rightsAfter: string
  }

  const CASES: CastlingCase[] = [
    {
      name: 'White kingside',
      color: 'w',
      side: 'king',
      king: { from: 'e1', to: 'g1' },
      rook: { from: 'h1', to: 'f1' },
      san: 'O-O',
      rightsAfter: 'kq',
    },
    {
      name: 'White queenside',
      color: 'w',
      side: 'queen',
      king: { from: 'e1', to: 'c1' },
      rook: { from: 'a1', to: 'd1' },
      san: 'O-O-O',
      rightsAfter: 'kq',
    },
    {
      name: 'Black kingside',
      color: 'b',
      side: 'king',
      king: { from: 'e8', to: 'g8' },
      rook: { from: 'h8', to: 'f8' },
      san: 'O-O',
      rightsAfter: 'KQ',
    },
    {
      name: 'Black queenside',
      color: 'b',
      side: 'queen',
      king: { from: 'e8', to: 'c8' },
      rook: { from: 'a8', to: 'd8' },
      san: 'O-O-O',
      rightsAfter: 'KQ',
    },
  ]

  it.each(CASES)('$name: the king jumps two squares and the rook lands beside it', (c) => {
    const game = new ChessGame(`${BOARD} ${c.color} KQkq - 0 1`)
    expect(game.legalTargets(c.king.from)).toContain(c.king.to)

    const record = mustMove(game, c.king)
    expect(record).toMatchObject({
      castle: c.side,
      san: c.san,
      piece: 'k',
      color: c.color,
      from: c.king.from,
      to: c.king.to,
      enPassant: false,
    })
    expect(record.captured).toBeUndefined()
    expect(pieceAt(game, c.king.to)).toEqual({ type: 'k', color: c.color })
    expect(pieceAt(game, c.rook.to)).toEqual({ type: 'r', color: c.color })
    expect(pieceAt(game, c.king.from)).toBeNull()
    expect(pieceAt(game, c.rook.from)).toBeNull()
    expect(fenField(game, 2)).toBe(c.rightsAfter)
  })

  it.each(CASES)('$name: also accepted as SAN and as UCI (king two squares)', (c) => {
    const fen = `${BOARD} ${c.color} KQkq - 0 1`
    const bySan = new ChessGame(fen).moveFromNotation(c.san)
    const byUci = new ChessGame(fen).moveFromNotation(`${c.king.from}${c.king.to}`)
    expect(bySan?.castle).toBe(c.side)
    expect(byUci?.castle).toBe(c.side)
    expect(byUci?.fenAfter).toBe(bySan?.fenAfter)
  })

  it('undo puts the king and the rook back and restores the castling rights', () => {
    const game = new ChessGame(`${BOARD} w KQkq - 0 1`)
    const fen = game.fen()
    mustMove(game, { from: 'e1', to: 'g1' })
    game.undo()
    expect(game.fen()).toBe(fen)
    expect(pieceAt(game, 'e1')).toEqual({ type: 'k', color: 'w' })
    expect(pieceAt(game, 'h1')).toEqual({ type: 'r', color: 'w' })
    expect(game.legalTargets('e1')).toEqual(expect.arrayContaining(['g1', 'c1']))
  })

  it('is not allowed through an attacked square', () => {
    // The black Rook on f8 controls f1, the square the white King would cross.
    const game = new ChessGame('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(game.legalTargets('e1')).not.toContain('g1')
    expect(game.isLegal({ from: 'e1', to: 'g1' })).toBe(false)
    expect(game.move({ from: 'e1', to: 'g1' })).toBeNull()
    expect(game.moveFromNotation('O-O')).toBeNull()
    // The other side is still fine.
    expect(mustMove(game, { from: 'e1', to: 'c1' }).castle).toBe('queen')
  })

  it('is not allowed through an attacked square for Black either', () => {
    // The white Rook on d1 controls d8.
    const game = new ChessGame('r3k2r/8/8/8/8/8/8/3RK3 b kq - 0 1')
    expect(game.legalTargets('e8')).not.toContain('c8')
    expect(game.legalTargets('e8')).toContain('g8')
  })

  it('is not allowed out of check', () => {
    const game = new ChessGame('4r1k1/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(game.snapshot().inCheck).toBe(true)
    expect(game.legalTargets('e1')).not.toContain('g1')
    expect(game.legalTargets('e1')).not.toContain('c1')
  })

  it('is not allowed into check', () => {
    // The black Rook on g8 controls g1, where the King would land.
    const game = new ChessGame('4k1r1/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(game.legalTargets('e1')).not.toContain('g1')
    expect(game.legalTargets('e1')).toContain('c1')
  })

  it('is allowed when only the Rook crosses an attacked square (b1)', () => {
    const game = new ChessGame('1r2k3/8/8/8/8/8/8/R3K2R w KQ - 0 1')
    expect(game.legalTargets('e1')).toEqual(expect.arrayContaining(['g1', 'c1']))
    expect(mustMove(game, { from: 'e1', to: 'c1' }).castle).toBe('queen')
  })

  it('is not allowed while a piece stands in between', () => {
    const game = new ChessGame('r3k2r/8/8/8/8/8/8/RN2K2R w KQkq - 0 1')
    expect(game.legalTargets('e1')).not.toContain('c1')
    expect(game.legalTargets('e1')).toContain('g1')
  })

  it('is lost for good once the King has moved, even if it comes back', () => {
    const game = new ChessGame(`${BOARD} w KQkq - 0 1`)
    play(game, ['Kf1', 'a6', 'Ke1', 'a5'])
    expect(fenField(game, 2)).toBe('kq')
    expect(game.legalTargets('e1')).not.toContain('g1')
    expect(game.legalTargets('e1')).not.toContain('c1')
    expect(game.move({ from: 'e1', to: 'g1' })).toBeNull()
    expect(game.moveFromNotation('O-O-O')).toBeNull()
  })

  it('is lost on one side once that Rook has moved', () => {
    const game = new ChessGame(`${BOARD} w KQkq - 0 1`)
    play(game, ['Rg1', 'a6', 'Rh1', 'a5'])
    expect(fenField(game, 2)).toBe('Qkq')
    expect(game.legalTargets('e1')).not.toContain('g1')
    expect(game.legalTargets('e1')).toContain('c1')
  })
})

describe('en passant', () => {
  it('captures the pawn that has just made a double step, removing it from its own square', () => {
    const game = new ChessGame()
    play(game, ['e4', 'a6', 'e5', 'd5'])
    expect(fenField(game, 3)).toBe('d6')
    expect(game.legalTargets('e5')).toEqual(expect.arrayContaining(['d6', 'e6']))

    const record = mustMove(game, { from: 'e5', to: 'd6' })
    expect(record).toMatchObject({
      san: 'exd6',
      color: 'w',
      piece: 'p',
      from: 'e5',
      to: 'd6',
      enPassant: true,
      captured: 'p',
      capturedSquare: 'd5',
    })
    expect(pieceAt(game, 'd5')).toBeNull()
    expect(pieceAt(game, 'd6')).toEqual({ type: 'p', color: 'w' })
    expect(game.snapshot().capturedBy.w).toEqual(['p'])
  })

  it('works for Black too', () => {
    const game = new ChessGame()
    play(game, ['a3', 'd5', 'a4', 'd4', 'e4'])
    const record = mustMove(game, { from: 'd4', to: 'e3' })
    expect(record).toMatchObject({
      san: 'dxe3',
      color: 'b',
      enPassant: true,
      captured: 'p',
      capturedSquare: 'e4',
    })
    expect(pieceAt(game, 'e4')).toBeNull()
    expect(game.snapshot().capturedBy.b).toEqual(['p'])
  })

  it('is only available right after the double step', () => {
    const game = new ChessGame()
    play(game, ['e4', 'a6', 'e5', 'd5', 'h3', 'h6'])
    expect(game.legalTargets('e5')).toEqual(['e6'])
    expect(game.isLegal({ from: 'e5', to: 'd6' })).toBe(false)
    expect(game.move({ from: 'e5', to: 'd6' })).toBeNull()
    expect(game.history()).toHaveLength(6)
  })

  it('is not available when the pawn arrived with two single steps', () => {
    const game = new ChessGame()
    play(game, ['e4', 'd6', 'e5', 'd5'])
    expect(game.legalTargets('e5')).toEqual(['e6'])
  })

  it('undo brings the captured pawn back to its square', () => {
    const game = new ChessGame()
    play(game, ['e4', 'a6', 'e5', 'd5', 'exd6'])
    game.undo()
    expect(pieceAt(game, 'd5')).toEqual({ type: 'p', color: 'b' })
    expect(pieceAt(game, 'e5')).toEqual({ type: 'p', color: 'w' })
    expect(pieceAt(game, 'd6')).toBeNull()
    expect(game.legalTargets('e5')).toContain('d6')
    expect(game.snapshot().capturedBy.w).toEqual([])
  })
})

describe('promotion', () => {
  const PROMOTION_FEN = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'

  it('is detected, so the UI can ask which piece to choose', () => {
    const game = new ChessGame(PROMOTION_FEN)
    expect(game.isPromotion('e7', 'e8')).toBe(true)
    expect(game.isPromotion('e1', 'e2')).toBe(false) // an ordinary King move
    expect(game.isPromotion('e7', 'd8')).toBe(false) // not a legal move here
  })

  it('becomes a Queen when no piece is chosen', () => {
    const game = new ChessGame(PROMOTION_FEN)
    const record = mustMove(game, { from: 'e7', to: 'e8' })
    expect(record).toMatchObject({ piece: 'p', promotion: 'q', san: 'e8=Q', uci: 'e7e8q' })
    expect(pieceAt(game, 'e8')).toEqual({ type: 'q', color: 'w' })
    expect(pieceAt(game, 'e7')).toBeNull()
  })

  it.each([
    { promotion: 'n', san: 'e8=N' },
    { promotion: 'b', san: 'e8=B' },
    { promotion: 'r', san: 'e8=R' },
    { promotion: 'q', san: 'e8=Q' },
  ] as const)('honors the chosen piece: $promotion gives $san', ({ promotion, san }) => {
    const game = new ChessGame(PROMOTION_FEN)
    const record = mustMove(game, { from: 'e7', to: 'e8', promotion })
    expect(record).toMatchObject({ promotion, san, uci: `e7e8${promotion}` })
    expect(pieceAt(game, 'e8')).toEqual({ type: promotion, color: 'w' })
  })

  it('can happen with a capture, giving check', () => {
    const game = new ChessGame('3r4/4P3/8/k7/8/8/8/4K3 w - - 0 1')
    const record = mustMove(game, { from: 'e7', to: 'd8' })
    expect(record).toMatchObject({
      san: 'exd8=Q+',
      captured: 'r',
      capturedSquare: 'd8',
      promotion: 'q',
      check: true,
      checkmate: false,
    })
    expect(game.snapshot().capturedBy.w).toEqual(['r'])
  })

  it('works for Black on the first rank', () => {
    const game = new ChessGame('4k3/8/8/8/8/8/p7/4K3 b - - 0 1')
    const record = mustMove(game, { from: 'a2', to: 'a1' })
    expect(record).toMatchObject({ san: 'a1=Q+', color: 'b', promotion: 'q', check: true })
    expect(pieceAt(game, 'a1')).toEqual({ type: 'q', color: 'b' })
    expect(game.snapshot().checkSquare).toBe('e1')
  })

  it('undo turns the new piece back into a pawn', () => {
    const game = new ChessGame(PROMOTION_FEN)
    mustMove(game, { from: 'e7', to: 'e8', promotion: 'n' })
    game.undo()
    expect(game.fen()).toBe(PROMOTION_FEN)
    expect(pieceAt(game, 'e7')).toEqual({ type: 'p', color: 'w' })
    expect(pieceAt(game, 'e8')).toBeNull()
  })
})

describe('check', () => {
  it('a pinned piece cannot move', () => {
    // The white Knight on e2 shields its King from the black Rook on e7.
    const game = new ChessGame('4k3/4r3/8/8/8/8/4N3/4K3 w - - 0 1')
    expect(game.legalTargets('e2')).toEqual([])
    expect(game.move({ from: 'e2', to: 'c3' })).toBeNull()
  })

  it('the King must get out of check and never steps onto an attacked square', () => {
    // The black Rook on a1 attacks the whole first rank.
    const game = new ChessGame('4k3/8/8/8/8/8/8/r3K3 w - - 0 1')
    expect(game.snapshot()).toMatchObject({ inCheck: true, checkSquare: 'e1', result: null })
    expect([...game.legalTargets('e1')].sort()).toEqual(['d2', 'e2', 'f2'])
  })
})

describe("Fool's Mate (1.f3 e5 2.g4 Qh4#)", () => {
  function foolsMate() {
    const game = new ChessGame()
    const records = [
      mustMove(game, { from: 'f2', to: 'f3' }),
      mustMove(game, { from: 'e7', to: 'e5' }),
      mustMove(game, { from: 'g2', to: 'g4' }),
      mustMove(game, { from: 'd8', to: 'h4' }),
    ]
    return { game, records }
  }

  it('records the mating move as "Qh4#"', () => {
    const { records } = foolsMate()
    expect(records.map((r) => r.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#'])
    expect(records[3]).toMatchObject({
      color: 'b',
      piece: 'q',
      ply: 4,
      moveNumber: 2,
      check: true,
      checkmate: true,
    })
  })

  it('ends the game with a win for Black by checkmate', () => {
    const { game } = foolsMate()
    const snapshot = game.snapshot()
    expect(snapshot.result).toEqual({ winner: 'b', reason: 'checkmate' })
    expect(snapshot).toMatchObject({ turn: 'w', inCheck: true, checkSquare: 'e1' })
    expect(game.isGameOver()).toBe(true)
  })

  it('leaves White without legal moves and refuses any further move', () => {
    const { game } = foolsMate()
    const fen = game.fen()
    expect(game.legalMoves()).toEqual([])
    expect(game.legalTargets('e1')).toEqual([])
    expect(game.isLegal({ from: 'e2', to: 'e4' })).toBe(false)
    expect(game.move({ from: 'e2', to: 'e4' })).toBeNull()
    expect(game.move({ from: 'e1', to: 'f2' })).toBeNull()
    expect(game.moveFromNotation('e4')).toBeNull()
    expect(game.moveFromNotation('e2e4')).toBeNull()
    expect(game.fen()).toBe(fen)
    expect(game.history()).toHaveLength(4)
  })

  it('is reached the same way through SAN', () => {
    const game = new ChessGame()
    const records = play(game, ['f3', 'e5', 'g4', 'Qh4#'])
    expect(records[3].san).toBe('Qh4#')
    expect(game.snapshot().result).toEqual({ winner: 'b', reason: 'checkmate' })
  })
})

describe('stalemate', () => {
  it('is a draw when the side to move is not in check and has no legal move', () => {
    const game = new ChessGame('k7/8/1Q6/8/8/8/8/7K b - - 0 1')
    const snapshot = game.snapshot()
    expect(snapshot.result).toEqual({ winner: null, reason: 'stalemate' })
    expect(snapshot).toMatchObject({ inCheck: false, checkSquare: null })
    expect(game.legalMoves()).toEqual([])
    expect(game.isGameOver()).toBe(true)
  })

  it('is detected right after the stalemating move', () => {
    const game = new ChessGame('k7/8/8/2Q5/8/8/8/7K w - - 0 1')
    const record = mustMove(game, { from: 'c5', to: 'b6' })
    expect(record).toMatchObject({ san: 'Qb6', check: false, checkmate: false })
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'stalemate' })
    expect(game.move({ from: 'a8', to: 'b8' })).toBeNull()
  })
})

describe('insufficient material', () => {
  it.each([
    { name: 'King vs King', fen: '8/8/8/4k3/8/8/8/4K3 w - - 0 1' },
    { name: 'King and Bishop vs King', fen: '8/8/8/4k3/8/8/8/2B1K3 w - - 0 1' },
    { name: 'King and Knight vs King', fen: '8/8/8/4k3/8/8/8/1N2K3 b - - 0 1' },
    { name: 'Bishops on squares of the same color', fen: '1b6/8/8/4k3/8/8/8/2B1K3 w - - 0 1' },
  ])('$name is a draw', ({ fen }) => {
    const game = new ChessGame(fen)
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'insufficient-material' })
    expect(game.isGameOver()).toBe(true)
  })

  it.each([
    { name: 'King and Rook vs King', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' },
    { name: 'King and pawn vs King', fen: '8/8/8/4k3/8/8/4P3/4K3 w - - 0 1' },
    { name: 'Bishops on squares of opposite colors', fen: '2b5/8/8/4k3/8/8/8/2B1K3 w - - 0 1' },
    { name: 'King and two Knights vs King', fen: '8/8/8/4k3/8/8/8/1NN1K3 w - - 0 1' },
  ])('$name goes on', ({ fen }) => {
    expect(new ChessGame(fen).snapshot().result).toBeNull()
  })

  it('ends the game as soon as the last pawn is captured', () => {
    const game = new ChessGame('8/8/8/4k3/8/8/3p4/2B1K3 w - - 0 1')
    expect(game.snapshot().result).toBeNull()
    mustMove(game, { from: 'e1', to: 'd2' })
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'insufficient-material' })
  })

  it('offers and accepts no more moves, although the Kings could still walk', () => {
    const game = new ChessGame('8/8/8/4k3/8/8/8/4K3 w - - 0 1')
    expect(game.legalMoves()).toEqual([])
    expect(game.legalTargets('e1')).toEqual([])
    expect(game.isLegal({ from: 'e1', to: 'e2' })).toBe(false)
    expect(game.move({ from: 'e1', to: 'e2' })).toBeNull()
    expect(game.moveFromNotation('Ke2')).toBeNull()
    expect(game.history()).toEqual([])
  })
})

describe('threefold repetition', () => {
  const SHUFFLE = ['Nf3', 'Nf6', 'Ng1', 'Ng8']

  it('is a draw when the same position appears for the third time', () => {
    const game = new ChessGame()
    play(game, SHUFFLE) // the initial position, for the 2nd time
    expect(game.snapshot().result).toBeNull()
    play(game, ['Nf3', 'Nf6', 'Ng1'])
    expect(game.snapshot().result).toBeNull()
    play(game, ['Ng8']) // ... and for the 3rd time
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'threefold-repetition' })
    expect(game.isGameOver()).toBe(true)
  })

  it('offers and accepts no more moves once drawn, in any notation', () => {
    const game = new ChessGame()
    play(game, [...SHUFFLE, ...SHUFFLE])
    expect(game.legalMoves()).toEqual([])
    expect(game.legalTargets('e2')).toEqual([])
    expect(game.isLegal({ from: 'e2', to: 'e4' })).toBe(false)
    expect(game.move({ from: 'e2', to: 'e4' })).toBeNull()
    expect(game.moveFromNotation('e2e4')).toBeNull()
    expect(game.moveFromNotation('e4')).toBeNull()
    expect(game.history()).toHaveLength(8)
  })

  it('is forgotten by undo and detected again when the move is replayed', () => {
    const game = new ChessGame()
    play(game, [...SHUFFLE, ...SHUFFLE])
    const [undone] = game.undo()
    expect(undone.san).toBe('Ng8')
    expect(game.snapshot().result).toBeNull()
    expect(game.isGameOver()).toBe(false)
    expect(game.legalTargets('f6')).toContain('g8')

    play(game, ['Ng8'])
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'threefold-repetition' })
  })

  it('lets the game go on along another path after an undo', () => {
    const game = new ChessGame()
    play(game, [...SHUFFLE, ...SHUFFLE])
    game.undo(2)
    play(game, ['e4'])
    expect(game.snapshot().result).toBeNull()
  })

  it('treats the same board with different castling rights as a different position', () => {
    const game = new ChessGame()
    // The Rooks step out and back: the board looks like the start, but kingside castling is gone.
    play(game, ['Nf3', 'Nf6', 'Rg1', 'Rg8', 'Rh1', 'Rh8', 'Ng1', 'Ng8'])
    // Each of these boards now shows up for the 3rd time, but only twice with the same rights.
    play(game, ['Nf3', 'Nf6'])
    expect(game.snapshot().result).toBeNull()
    play(game, ['Ng1', 'Ng8'])
    expect(game.snapshot().result).toBeNull()
    // A 3rd time with the same rights is a draw.
    play(game, ['Nf3', 'Nf6'])
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'threefold-repetition' })
  })
})

describe('fifty-move rule', () => {
  it('is a draw after 100 half-moves without a capture or a pawn move', () => {
    const game = new ChessGame('7k/8/8/8/8/8/8/R3K3 w - - 99 80')
    expect(game.snapshot().result).toBeNull()
    const record = mustMove(game, { from: 'a1', to: 'a2' })
    expect(record.fenAfter.split(' ')[4]).toBe('100')
    expect(game.snapshot().result).toEqual({ winner: null, reason: 'fifty-move-rule' })
    expect(game.move({ from: 'h8', to: 'g8' })).toBeNull()
  })

  it('restarts the count after a pawn move', () => {
    const game = new ChessGame('7k/8/8/8/8/8/1P6/R3K3 w - - 99 80')
    mustMove(game, { from: 'b2', to: 'b3' })
    expect(fenField(game, 4)).toBe('0')
    expect(game.snapshot().result).toBeNull()
  })

  it('restarts the count after a capture', () => {
    const game = new ChessGame('7k/8/8/8/8/8/n7/R3K3 w - - 99 80')
    mustMove(game, { from: 'a1', to: 'a2' })
    expect(fenField(game, 4)).toBe('0')
    expect(game.snapshot().result).toBeNull()
  })

  it('checkmate on the 100th half-move still wins the game', () => {
    const game = new ChessGame('7k/R7/6K1/8/8/8/8/8 w - - 99 80')
    const record = mustMove(game, { from: 'a7', to: 'a8' })
    expect(record).toMatchObject({ san: 'Ra8#', checkmate: true })
    expect(game.snapshot().result).toEqual({ winner: 'w', reason: 'checkmate' })
  })
})
