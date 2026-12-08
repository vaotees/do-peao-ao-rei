// @vitest-environment node
// (No DOM on purpose: the game core must also run in a Web Worker or on a server.)
/**
 * ChessGame controller: snapshots, history, undo/reset, notation input and the
 * legal-move helpers the board relies on.
 */
import { describe, expect, it } from 'vitest'
import { ChessGame, START_FEN } from './chessGame'
import type { MoveInput, MoveRecord, Square } from './types'

function play(game: ChessGame, moves: readonly string[]): MoveRecord[] {
  return moves.map((notation) => {
    const record = game.moveFromNotation(notation)
    if (!record) throw new Error(`Move "${notation}" was rejected in ${game.fen()}`)
    return record
  })
}

function mustMove(game: ChessGame, input: MoveInput): MoveRecord {
  const record = game.move(input)
  if (!record) throw new Error(`Move ${input.from}-${input.to} was rejected in ${game.fen()}`)
  return record
}

const PROMOTION_FEN = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'
const CAPTURE_PROMOTION_FEN = '3r4/4P3/8/k7/8/8/8/4K3 w - - 0 1'

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const
const ALL_SQUARES: Square[] = FILES.flatMap((file) =>
  [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => `${file}${rank}` as Square),
)

describe('snapshot()', () => {
  it('describes the initial position', () => {
    const snapshot = new ChessGame().snapshot()
    expect(snapshot).toMatchObject({
      fen: START_FEN,
      turn: 'w',
      history: [],
      lastMove: null,
      inCheck: false,
      checkSquare: null,
      result: null,
      capturedBy: { w: [], b: [] },
      materialBalance: 0,
    })
  })

  it('lists every piece with its square, type and color', () => {
    const { pieces } = new ChessGame().snapshot()
    expect(pieces).toHaveLength(32)
    expect(new Set(pieces.map((p) => p.square)).size).toBe(32)
    expect(pieces).toContainEqual({ square: 'e1', type: 'k', color: 'w' })
    expect(pieces).toContainEqual({ square: 'd8', type: 'q', color: 'b' })
    expect(pieces).toContainEqual({ square: 'g1', type: 'n', color: 'w' })
    expect(pieces).toContainEqual({ square: 'h7', type: 'p', color: 'b' })
    expect(pieces.filter((p) => p.color === 'w')).toHaveLength(16)
    expect(pieces.filter((p) => p.type === 'p')).toHaveLength(16)
  })

  it('follows the moves: turn, pieces, history and last move', () => {
    const game = new ChessGame()
    const record = mustMove(game, { from: 'e2', to: 'e4' })
    const snapshot = game.snapshot()
    expect(snapshot.turn).toBe('b')
    expect(snapshot.fen).toBe(game.fen())
    expect(snapshot.lastMove).toEqual(record)
    expect(snapshot.lastMove).toMatchObject({ from: 'e2', to: 'e4', san: 'e4', uci: 'e2e4' })
    expect(snapshot.history).toEqual([record])
    expect(snapshot.pieces).toContainEqual({ square: 'e4', type: 'p', color: 'w' })
    expect(snapshot.pieces.some((p) => p.square === 'e2')).toBe(false)
  })

  it('reports check and the square of the King in check', () => {
    const game = new ChessGame()
    play(game, ['e4', 'f6'])
    const record = mustMove(game, { from: 'd1', to: 'h5' })
    expect(record).toMatchObject({ san: 'Qh5+', check: true, checkmate: false })
    expect(game.snapshot()).toMatchObject({ inCheck: true, checkSquare: 'e8', result: null })

    mustMove(game, { from: 'g7', to: 'g6' })
    expect(game.snapshot()).toMatchObject({ inCheck: false, checkSquare: null })
  })

  it('finds the King in check wherever it stands', () => {
    const game = new ChessGame()
    play(game, ['f3', 'e5', 'Kf2', 'Qh4+'])
    expect(game.snapshot()).toMatchObject({ turn: 'w', inCheck: true, checkSquare: 'f2' })
  })

  it('lists the pieces captured by each color, most valuable first', () => {
    // White takes a pawn, a Knight, a Rook and then the Queen.
    const game = new ChessGame('r6k/1q6/n7/8/p7/8/8/Q3K3 w - - 0 1')
    play(game, ['Qxa4', 'Kg7', 'Qxa6', 'Kh7', 'Qxa8', 'Kg6', 'Qxb7'])
    expect(game.snapshot().capturedBy).toEqual({ w: ['q', 'r', 'n', 'p'], b: [] })
  })

  it('keeps equal pieces together when a Bishop and a Knight are both worth 3', () => {
    // White takes a Bishop, then a Knight, then another Bishop.
    const game = new ChessGame('k7/8/8/2b1n1b1/3Q4/8/8/K7 w - - 0 1')
    play(game, ['Qxc5', 'Kb7', 'Qxe5', 'Kc8', 'Qxg5'])
    expect(game.snapshot().capturedBy.w).toEqual(['b', 'b', 'n'])
  })

  it('counts captures for both colors and the material balance (White minus Black)', () => {
    const game = new ChessGame()
    play(game, ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2'])
    const snapshot = game.snapshot()
    expect(snapshot.capturedBy).toEqual({ w: ['q', 'p'], b: ['p', 'p'] })
    // White won a Queen and a pawn (10), Black won two pawns (2).
    expect(snapshot.materialBalance).toBe(8)
  })

  it('gives a negative balance when Black is ahead', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5', 'Qh5', 'Nf6', 'Qxh7', 'Rxh7'])
    expect(game.snapshot().materialBalance).toBe(-8)
    expect(game.snapshot().capturedBy).toEqual({ w: ['p'], b: ['q'] })
  })

  it('counts a promoted piece at its new value', () => {
    const game = new ChessGame(PROMOTION_FEN)
    expect(game.snapshot().materialBalance).toBe(1)
    mustMove(game, { from: 'e7', to: 'e8' })
    expect(game.snapshot().materialBalance).toBe(9)
  })

  it('stays the same picture after later moves and undos', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5'])
    const before = game.snapshot()
    const copy = structuredClone(before)
    play(game, ['Nf3', 'Nc6'])
    game.undo(3)
    expect(before).toEqual(copy)
  })

  it('hands out a history the UI may rearrange without corrupting the game', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5', 'Nf3'])
    // E.g. a move list that shows the latest move first.
    game.snapshot().history.reverse()
    expect(game.history().map((r) => r.san)).toEqual(['e4', 'e5', 'Nf3'])
    expect(game.snapshot().lastMove?.san).toBe('Nf3')
    expect(game.undo().map((r) => r.san)).toEqual(['Nf3'])
  })
})

describe('move records', () => {
  it('number plies and full moves the way the notation does', () => {
    const records = play(new ChessGame(), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'])
    expect(records.map((r) => [r.ply, r.moveNumber, r.color])).toEqual([
      [1, 1, 'w'],
      [2, 1, 'b'],
      [3, 2, 'w'],
      [4, 2, 'b'],
      [5, 3, 'w'],
    ])
  })

  it('take the move number from the FEN when Black moves first', () => {
    const game = new ChessGame('4k3/8/8/8/8/8/8/4K2R b K - 5 12')
    const records = play(game, ['Kd7', 'Rh7+', 'Ke6'])
    expect(records.map((r) => [r.ply, r.moveNumber, r.color])).toEqual([
      [1, 12, 'b'],
      [2, 13, 'w'],
      [3, 13, 'b'],
    ])
  })

  it('chain the FEN before and after each move', () => {
    const game = new ChessGame()
    const records = play(game, ['d4', 'd5', 'c4'])
    expect(records[0].fenBefore).toBe(START_FEN)
    expect(records[1].fenBefore).toBe(records[0].fenAfter)
    expect(records[2].fenBefore).toBe(records[1].fenAfter)
    expect(records[2].fenAfter).toBe(game.fen())
  })

  it('describe a quiet move without capture, castling or promotion details', () => {
    const [record] = play(new ChessGame(), ['Nf3'])
    expect(record).toEqual({
      ply: 1,
      moveNumber: 1,
      color: 'w',
      piece: 'n',
      from: 'g1',
      to: 'f3',
      san: 'Nf3',
      uci: 'g1f3',
      captured: undefined,
      capturedSquare: undefined,
      promotion: undefined,
      castle: undefined,
      enPassant: false,
      check: false,
      checkmate: false,
      fenBefore: START_FEN,
      fenAfter: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 1 1',
    })
  })

  it('place an ordinary capture on the destination square', () => {
    const records = play(new ChessGame(), ['e4', 'd5', 'exd5'])
    expect(records[2]).toMatchObject({ captured: 'p', capturedSquare: 'd5', enPassant: false })
  })
})

describe('undo()', () => {
  it('takes back the last half-move by default', () => {
    const game = new ChessGame()
    const [e4, e5] = play(game, ['e4', 'e5'])
    expect(game.undo()).toEqual([e5])
    expect(game.fen()).toBe(e4.fenAfter)
    expect(game.history()).toEqual([e4])
  })

  it('takes back n half-moves and returns them latest first', () => {
    const game = new ChessGame()
    const [e4, e5, nf3, nc6] = play(game, ['e4', 'e5', 'Nf3', 'Nc6'])
    expect(game.undo(2)).toEqual([nc6, nf3])
    expect(game.fen()).toBe(e5.fenAfter)
    expect(game.history()).toEqual([e4, e5])
    expect(game.snapshot()).toMatchObject({ turn: 'w', lastMove: e5, history: [e4, e5] })
  })

  it('restores captured pieces, capture lists and material', () => {
    const game = new ChessGame()
    play(game, ['e4', 'd5'])
    const before = game.snapshot()
    play(game, ['exd5', 'Qxd5'])
    expect(game.snapshot().capturedBy).toEqual({ w: ['p'], b: ['p'] })
    game.undo(2)
    expect(game.snapshot()).toEqual(before)
  })

  it('stops at the start of the game', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5'])
    expect(game.undo(10)).toHaveLength(2)
    expect(game.fen()).toBe(START_FEN)
    expect(game.snapshot()).toMatchObject({ history: [], lastMove: null })
    expect(game.undo()).toEqual([])
  })

  it('does nothing when asked for zero or a negative number of half-moves', () => {
    const game = new ChessGame()
    play(game, ['e4'])
    expect(game.undo(0)).toEqual([])
    expect(game.undo(-1)).toEqual([])
    expect(game.history()).toHaveLength(1)
  })

  it('keeps the numbering right for the moves played afterwards', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5', 'Nf3'])
    game.undo()
    const [record] = play(game, ['Nc3'])
    expect(record).toMatchObject({ ply: 3, moveNumber: 2, san: 'Nc3' })
    expect(game.history().map((r) => r.san)).toEqual(['e4', 'e5', 'Nc3'])
  })

  it('goes back to the starting FEN of a custom game, not to the standard position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const game = new ChessGame(fen)
    play(game, ['e4', 'Kd7'])
    game.undo(2)
    expect(game.fen()).toBe(fen)
  })

  it('reopens a finished game', () => {
    const game = new ChessGame()
    play(game, ['f3', 'e5', 'g4', 'Qh4#'])
    game.undo()
    expect(game.isGameOver()).toBe(false)
    expect(game.snapshot()).toMatchObject({ result: null, inCheck: false, turn: 'b' })
    expect(game.legalTargets('d8')).toContain('h4')
  })
})

describe('reset()', () => {
  it('goes back to the initial position and clears the history', () => {
    const game = new ChessGame()
    play(game, ['e4', 'e5', 'Nf3'])
    game.reset()
    expect(game.snapshot()).toEqual(new ChessGame().snapshot())
    expect(game.history()).toEqual([])
  })

  it('can start from a given FEN', () => {
    const game = new ChessGame()
    game.reset(PROMOTION_FEN)
    expect(game.fen()).toBe(PROMOTION_FEN)
    expect(game.history()).toEqual([])
    expect(game.isPromotion('e7', 'e8')).toBe(true)
  })

  it('without a FEN returns to the position the game was created with', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const game = new ChessGame(fen)
    play(game, ['e4'])
    game.reset()
    expect(game.fen()).toBe(fen)
    game.reset(START_FEN)
    game.reset()
    expect(game.fen()).toBe(fen)
  })

  it('makes a finished game playable again', () => {
    const game = new ChessGame()
    play(game, ['f3', 'e5', 'g4', 'Qh4#'])
    game.reset()
    expect(game.isGameOver()).toBe(false)
    expect(mustMove(game, { from: 'e2', to: 'e4' })).toMatchObject({ ply: 1, san: 'e4' })
  })

  it('forgets earlier repetitions', () => {
    const game = new ChessGame()
    play(game, ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'])
    game.reset()
    play(game, ['Nf3', 'Nf6', 'Ng1', 'Ng8'])
    expect(game.snapshot().result).toBeNull()
  })

  it('refuses an invalid FEN and keeps the current game', () => {
    const game = new ChessGame()
    play(game, ['e4'])
    const fen = game.fen()
    expect(() => game.reset('not a chess position')).toThrow()
    expect(game.fen()).toBe(fen)
    expect(game.history()).toHaveLength(1)
  })
})

describe('moveFromNotation()', () => {
  it('plays UCI moves, the format engines use', () => {
    const game = new ChessGame()
    expect(game.moveFromNotation('e2e4')).toMatchObject({ san: 'e4', uci: 'e2e4', from: 'e2', to: 'e4' })
    expect(game.moveFromNotation('g8f6')).toMatchObject({ san: 'Nf6', uci: 'g8f6' })
    expect(game.history()).toHaveLength(2)
  })

  it('plays UCI promotions and defaults to a Queen', () => {
    expect(new ChessGame(PROMOTION_FEN).moveFromNotation('e7e8q')).toMatchObject({
      san: 'e8=Q',
      promotion: 'q',
      uci: 'e7e8q',
    })
    expect(new ChessGame(PROMOTION_FEN).moveFromNotation('e7e8n')).toMatchObject({
      san: 'e8=N',
      promotion: 'n',
      uci: 'e7e8n',
    })
    expect(new ChessGame(PROMOTION_FEN).moveFromNotation('e7e8')).toMatchObject({ san: 'e8=Q', promotion: 'q' })
  })

  it.each(['e7-e8', 'e7e8Q', 'e7e8=Q', ' e7e8q ', 'e7e8\n'])(
    'never guesses a Knight for a coordinate promotion written as %j',
    (notation) => {
      expect(new ChessGame(PROMOTION_FEN).moveFromNotation(notation)).toMatchObject({ san: 'e8=Q', promotion: 'q' })
    },
  )

  it('understands coordinate captures with or without "x"', () => {
    expect(new ChessGame(CAPTURE_PROMOTION_FEN).moveFromNotation('e7xd8')).toMatchObject({ san: 'exd8=Q+' })
    expect(new ChessGame(CAPTURE_PROMOTION_FEN).moveFromNotation('e7d8r')).toMatchObject({ san: 'exd8=R' })
  })

  it('plays SAN moves', () => {
    const game = new ChessGame()
    expect(game.moveFromNotation('e4')).toMatchObject({ from: 'e2', to: 'e4' })
    expect(game.moveFromNotation('Nf6')).toMatchObject({ from: 'g8', to: 'f6' })
    expect(new ChessGame(CAPTURE_PROMOTION_FEN).moveFromNotation('exd8=N')).toMatchObject({
      captured: 'r',
      promotion: 'n',
    })
  })

  it('accepts SAN with or without the check mark', () => {
    const game = new ChessGame()
    play(game, ['e4', 'f6'])
    expect(game.moveFromNotation('Qh5')).toMatchObject({ san: 'Qh5+' })
    game.undo()
    expect(game.moveFromNotation('Qh5+')).toMatchObject({ san: 'Qh5+' })
  })

  it('does not guess when a SAN promotion leaves out the piece', () => {
    const game = new ChessGame(CAPTURE_PROMOTION_FEN)
    expect(game.moveFromNotation('exd8')).toBeNull()
    expect(game.history()).toEqual([])
  })

  it.each(['', 'e2e5', 'e7e5', 'Nf6', 'Cf3', 'hello', '0000', '(none)', 'z9z8', 'e2e4k'])(
    'rejects %j without touching the game',
    (notation) => {
      const game = new ChessGame()
      expect(game.moveFromNotation(notation)).toBeNull()
      expect(game.fen()).toBe(START_FEN)
      expect(game.history()).toEqual([])
    },
  )

  it('never plays a "null move" (a pass), which chess.js would accept as "--"', () => {
    const game = new ChessGame()
    expect(game.moveFromNotation('--')).toBeNull()
    expect(game.fen()).toBe(START_FEN)
    expect(game.history()).toEqual([])
    expect(game.snapshot().turn).toBe('w')
  })
})

describe('legal move helpers', () => {
  it('legalMoves() lists the 20 opening moves', () => {
    const moves = new ChessGame().legalMoves()
    expect(moves).toHaveLength(20)
    expect(moves.every((m) => m.piece === 'p' || m.piece === 'n')).toBe(true)
  })

  it('legalMoves(from) lists only the moves of that piece', () => {
    const moves = new ChessGame().legalMoves('g1')
    expect(moves.map((m) => m.san).sort()).toEqual(['Nf3', 'Nh3'])
    expect(moves[0]).toMatchObject({ from: 'g1', piece: 'n' })
  })

  it('legalTargets() collapses the four promotion choices into one square', () => {
    const game = new ChessGame('3r1n2/4P3/8/8/8/8/k7/4K3 w - - 0 1')
    expect(game.legalMoves('e7')).toHaveLength(12)
    expect([...game.legalTargets('e7')].sort()).toEqual(['d8', 'e8', 'f8'])
  })

  it('legalTargets() is empty for an empty square and for the side not to move', () => {
    const game = new ChessGame()
    expect(game.legalTargets('e4')).toEqual([])
    expect(game.legalTargets('e7')).toEqual([])
    expect([...game.legalTargets('e2')].sort()).toEqual(['e3', 'e4'])
  })

  it('isLegal() checks a single move', () => {
    const game = new ChessGame()
    expect(game.isLegal({ from: 'e2', to: 'e4' })).toBe(true)
    expect(game.isLegal({ from: 'g1', to: 'f3' })).toBe(true)
    expect(game.isLegal({ from: 'e2', to: 'e5' })).toBe(false)
    expect(game.isLegal({ from: 'e7', to: 'e5' })).toBe(false) // Black is not to move
    expect(game.isLegal({ from: 'e4', to: 'e5' })).toBe(false) // empty square
  })

  it('isLegal() accepts a promotion with or without the chosen piece', () => {
    const game = new ChessGame(PROMOTION_FEN)
    expect(game.isLegal({ from: 'e7', to: 'e8' })).toBe(true)
    expect(game.isLegal({ from: 'e7', to: 'e8', promotion: 'n' })).toBe(true)
    expect(game.isLegal({ from: 'e7', to: 'e8', promotion: 'q' })).toBe(true)
    expect(game.isLegal({ from: 'e7', to: 'd8' })).toBe(false)
  })

  it.each([
    { name: 'the initial position', fen: START_FEN, squares: ['e2', 'g1', 'e1', 'a1', 'e7', 'e4'] },
    { name: 'a promotion with captures', fen: '3r1n2/4P3/8/8/8/8/k7/4K3 w - - 0 1', squares: ['e7', 'e1'] },
    {
      name: 'a castling position',
      fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1',
      squares: ['e8', 'a8', 'h8', 'e1'],
    },
    {
      name: 'an en passant chance',
      fen: 'rnbqkbnr/1pp1pppp/p7/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
      squares: ['e5', 'd1', 'f1', 'd5'],
    },
  ] satisfies { name: string; fen: string; squares: Square[] }[])(
    'isLegal() and legalTargets() agree with move() in $name, for every destination',
    ({ fen, squares }) => {
      const probe = new ChessGame(fen)
      const player = new ChessGame(fen)
      const mismatches: string[] = []
      let legalCount = 0
      for (const from of squares) {
        const targets = probe.legalTargets(from)
        for (const to of ALL_SQUARES) {
          const legal = probe.isLegal({ from, to })
          const played = player.move({ from, to }) !== null
          if (played) player.undo()
          if (legal !== played || legal !== targets.includes(to)) mismatches.push(`${from}-${to}`)
          if (legal) legalCount++
        }
      }
      expect(mismatches).toEqual([])
      expect(legalCount).toBeGreaterThan(0)
      expect(player.fen()).toBe(fen)
    },
    // Exhaustive (hundreds of chess.js move generations): about 0.4 s here, but slow CI
    // runners or a busy machine can need more than the default 5 s.
    20_000,
  )

  it('an illegal move returns null and changes nothing', () => {
    const game = new ChessGame()
    play(game, ['e4'])
    const before = game.snapshot()
    const attempts: MoveInput[] = [
      { from: 'e2', to: 'e4' }, // empty square now
      { from: 'e7', to: 'e4' }, // pawns do not move like that
      { from: 'd1', to: 'h5' }, // it is Black's turn
      { from: 'f8', to: 'b4' }, // blocked by its own pawn
      { from: 'a7', to: 'a7' }, // not a move at all
    ]
    for (const input of attempts) expect(game.move(input)).toBeNull()
    expect(game.snapshot()).toEqual(before)
  })
})

describe('clonePosition()', () => {
  it('gives an independent chess.js board on the same position', () => {
    const game = new ChessGame()
    play(game, ['e4'])
    const clone = game.clonePosition()
    expect(clone.fen()).toBe(game.fen())
    clone.move('e5')
    expect(game.fen()).not.toBe(clone.fen())
    expect(game.history()).toHaveLength(1)
  })

  it('starts without history: nothing to undo and no memory of repetitions', () => {
    const game = new ChessGame()
    play(game, ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'])
    const clone = game.clonePosition()
    expect(clone.history()).toEqual([])
    clone.move('Ng8')
    expect(clone.isThreefoldRepetition()).toBe(false)
    play(game, ['Ng8'])
    expect(game.snapshot().result?.reason).toBe('threefold-repetition')
  })
})
