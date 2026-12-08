// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { passTurnFen } from '../coach/see'
import type { Engine, PvLine, Score, SearchOptions, SearchResult } from '../engine/types'
import {
  PIECE_SEARCH,
  PLAYED_SEARCH,
  TURN_SEARCH,
  analyseMoves,
  analysePiece,
  analyseTurn,
  describeThreat,
  findThreat,
  halosOf,
  legalUci,
  mateInOneThreat,
  mateThreatAfter,
  moveToUci,
  pendingHalos,
  pieceMoves,
  type PieceAnalysis,
} from './analysis'

const cp = (value: number): Score => ({ kind: 'cp', value })
const mate = (moves: number): Score => ({ kind: 'mate', moves })

const QXF7_THREAT = { san: 'Qxf7#', uci: 'h5f7', piece: 'q', capture: { piece: 'p', color: 'b', square: 'f7' }, mateIn: 1 }

/** After 1.e4 e5: White to move. */
const E4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
/** White pawn on e7: e8 is free and the black rook on d8 can be captured. */
const PROMOTION = '3r4/4P3/8/8/8/8/k7/4K3 w - - 0 1'

/** Engine stub: answers each search from `lines` (filtered by searchmoves) and records the calls. */
function stubEngine(lines: Record<string, Score>, pvTail: Record<string, string[]> = {}) {
  const calls: Array<{ fen: string; options: SearchOptions }> = []
  const engine: Engine = {
    name: 'stub',
    status: () => 'ready',
    subscribeStatus: () => () => {},
    init: async () => {},
    newGame: async () => {},
    cancelAll: () => {},
    dispose: () => {},
    search: async (fen, options = {}): Promise<SearchResult> => {
      calls.push({ fen, options })
      const moves = options.searchMoves ?? Object.keys(lines).slice(0, options.multiPv ?? 1)
      const result: PvLine[] = moves
        .filter((m) => lines[m])
        .map((m) => ({ rank: 0, depth: 10, exact: true, score: lines[m], pv: [m, ...(pvTail[m] ?? [])] }))
      return { fen, bestMove: result[0]?.pv[0] ?? null, lines: result, depth: 10 }
    },
  }
  return { engine, calls }
}

describe('mentor analysis helpers', () => {
  it('lists the legal moves of one piece of the side to move, promotions included', () => {
    expect(pieceMoves(E4E5, 'f1').sort()).toEqual(['f1a6', 'f1b5', 'f1c4', 'f1d3', 'f1e2'])
    expect(pieceMoves(E4E5, 'e8')).toEqual([]) // not White's piece
    expect(pieceMoves(E4E5, 'e4')).toEqual([]) // blocked pawn
    expect(pieceMoves(PROMOTION, 'e7').sort()).toEqual(['e7d8b', 'e7d8n', 'e7d8q', 'e7d8r', 'e7e8b', 'e7e8n', 'e7e8q', 'e7e8r'])
  })

  it('converts board moves to UCI and checks engine moves', () => {
    expect(moveToUci(E4E5, { from: 'g1', to: 'f3' })).toBe('g1f3')
    expect(moveToUci(PROMOTION, { from: 'e7', to: 'e8' })).toBe('e7e8q')
    expect(moveToUci(PROMOTION, { from: 'e7', to: 'd8', promotion: 'n' })).toBe('e7d8n')
    expect(moveToUci(E4E5, { from: 'e1', to: 'e3' })).toBeNull()
    expect(legalUci(E4E5, 'g1f3')).toBe('g1f3')
    expect(legalUci(E4E5, 'e7e5')).toBeNull()
    expect(legalUci(E4E5, 'nonsense')).toBeNull()
  })

  it('shows pending halos on every destination, then the best promotion per square', () => {
    expect(pendingHalos(pieceMoves(PROMOTION, 'e7'))).toEqual({ e8: 'pending', d8: 'pending' })
    const analysis: PieceAnalysis = {
      fen: PROMOTION,
      square: 'e7',
      moves: [],
      lines: [],
      reference: cp(0),
      lights: new Map([
        ['e7e8q', 'bad'],
        ['e7e8n', 'good'],
        ['e7d8q', 'ok'],
        ['e7d8r', 'bad'],
      ]),
    }
    expect(halosOf(analysis)).toEqual({ e8: 'good', d8: 'ok' })
  })

  it('analyses the turn at full strength and keeps the best line', async () => {
    const { engine, calls } = stubEngine({ g1f3: cp(40) }, { g1f3: ['b8c6'] })
    const turn = await analyseTurn(engine, E4E5)
    expect(turn).toEqual({ fen: E4E5, bestMove: 'g1f3', bestScore: cp(40), pv: ['g1f3', 'b8c6'] })
    expect(calls[0].options).toMatchObject({ ...TURN_SEARCH, multiPv: 1 })
    expect(calls[0].options.skillLevel).toBeUndefined()
  })

  it('ignores an illegal engine move', async () => {
    const { engine } = stubEngine({ e7e5: cp(40) })
    expect(await analyseTurn(engine, E4E5)).toMatchObject({ bestMove: null })
  })

  it('classifies one piece in one search, against the best move of the position', async () => {
    const { engine, calls } = stubEngine({
      g1f3: cp(40),
      f1c4: cp(40),
      f1b5: cp(20),
      f1e2: cp(-15),
      f1d3: cp(-20),
      f1a6: cp(-260),
    })
    const turn = { fen: E4E5, bestMove: 'g1f3', bestScore: cp(55), pv: ['g1f3'] }
    const analysis = await analysePiece(engine, E4E5, 'f1', turn)
    // The best move joins the search: the reference comes from the same depth (40, not 55).
    expect(calls[0].options).toMatchObject({ ...PIECE_SEARCH, multiPv: 6 })
    expect(calls[0].options.searchMoves).toEqual([...pieceMoves(E4E5, 'f1'), 'g1f3'])
    expect(calls[0].options.skillLevel).toBeUndefined()
    expect(analysis.reference).toEqual(cp(40))
    expect(Object.fromEntries(analysis.lights)).toEqual({ f1c4: 'good', f1b5: 'good', f1e2: 'ok', f1d3: 'ok', f1a6: 'bad' })
    expect(analysis.lines.map((l) => l.pv[0])).not.toContain('g1f3')
    expect(halosOf(analysis)).toEqual({ c4: 'good', b5: 'good', e2: 'ok', d3: 'ok', a6: 'bad' })
  })

  it('does not search the best move twice when it belongs to the piece', async () => {
    const { engine, calls } = stubEngine({ g1f3: cp(40), g1h3: cp(-120), g1e2: cp(-30) })
    const analysis = await analysePiece(engine, E4E5, 'g1', { fen: E4E5, bestMove: 'g1f3', bestScore: cp(40), pv: ['g1f3'] })
    expect(calls[0].options.multiPv).toBe(3)
    expect(Object.fromEntries(analysis.lights)).toEqual({ g1f3: 'good', g1e2: 'ok', g1h3: 'ok' })
  })

  it('finds a mate threat with a null move', async () => {
    // 1.e4 e5 2.Bc4 Nc6 3.Qh5: Black to move, White threatens Qxf7#.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
    const { engine, calls } = stubEngine({ h5f7: mate(1) })
    expect(await findThreat(engine, fen)).toEqual({ san: 'Qxf7#', uci: 'h5f7', piece: 'q', capture: { piece: 'p', color: 'b', square: 'f7' }, mateIn: 1 })
    expect(calls[0].fen).toBe(passTurnFen(fen))
  })

  it("takes the threat from the engine's chosen move, not from the first line it reported", async () => {
    // Same position: the report's first line is Bxf7+ (no gain), but the engine settled on Qxf7#.
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
    const answer = (result: Omit<SearchResult, 'fen'>): Engine => ({
      ...stubEngine({}).engine,
      search: async (searched) => ({ ...result, fen: searched }),
    })
    const lines: PvLine[] = [
      { rank: 1, depth: 8, exact: true, score: cp(120), pv: ['c4f7', 'e8f7'] },
      { rank: 2, depth: 8, exact: true, score: mate(1), pv: ['h5f7'] },
    ]
    expect(await findThreat(answer({ bestMove: 'h5f7', lines, depth: 8 }), fen)).toEqual({ san: 'Qxf7#', uci: 'h5f7', piece: 'q', capture: { piece: 'p', color: 'b', square: 'f7' }, mateIn: 1 })
    // No chosen move reported: the first line still counts.
    expect(await findThreat(answer({ bestMove: null, lines: [lines[1]], depth: 8 }), fen)).toEqual({ san: 'Qxf7#', uci: 'h5f7', piece: 'q', capture: { piece: 'p', color: 'b', square: 'f7' }, mateIn: 1 })
  })

  it('reports a capture threat only when it wins material', () => {
    // White to move "again": the c3 knight is attacked by the b4 pawn (wins 3) and the h3 pawn
    // can take the g4 bishop.
    const nullFen = '4k3/8/8/8/1p4b1/2N4P/8/4K3 b - - 0 1'
    expect(describeThreat(nullFen, 'b4c3', cp(300))).toEqual({
      san: 'bxc3',
      uci: 'b4c3',
      piece: 'p',
      capture: { piece: 'n', color: 'w', square: 'c3' },
      wins: { piece: 'n', color: 'w', square: 'c3' },
      gain: 3,
    })
    expect(describeThreat(nullFen, 'e8d7', cp(0))).toBeUndefined()
    expect(describeThreat(nullFen, null, undefined)).toBeUndefined()
  })

  it('finds a checkmate in one with chess.js alone, without the engine', () => {
    // 1.e4 e5 2.Bc4 Nc6 3.Qh5: White threatens Qxf7#.
    const afterQh5 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3'
    expect(mateInOneThreat(afterQh5)).toEqual(QXF7_THREAT)
    expect(mateInOneThreat(E4E5)).toBeUndefined()
    // The hint's move: 1.e4 e5 2.Qh5 Nc6 3.Bc4 threatens the same mate.
    const beforeBc4 = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'
    expect(mateThreatAfter(beforeBc4, 'f1c4')).toEqual(QXF7_THREAT)
    expect(mateThreatAfter(beforeBc4, 'g1f3')).toBeUndefined() // without the Bishop on c4, Qxf7+ is no mate
    expect(mateThreatAfter(E4E5, 'e7e5')).toBeUndefined() // illegal move
  })

  it('judges played moves in one short search, against the position’s best move', async () => {
    const { engine, calls } = stubEngine({ g1f3: cp(40), f1a6: cp(-260) })
    const judged = await analyseMoves(engine, E4E5, ['f1a6'], { bestMove: 'g1f3', bestScore: cp(55) }, undefined, PLAYED_SEARCH)
    expect(calls[0].options).toMatchObject({ ...PLAYED_SEARCH, multiPv: 2, searchMoves: ['f1a6', 'g1f3'] })
    expect(Object.fromEntries(judged.lights)).toEqual({ f1a6: 'bad' })
    expect(judged.reference).toEqual(cp(40))
    expect(await analyseMoves(engine, E4E5, [], null)).toEqual({ lines: [], lights: new Map(), reference: null })
    expect(calls).toHaveLength(1)
  })

  it('does not search a threat when the viewer is in check', async () => {
    const { engine, calls } = stubEngine({})
    expect(await findThreat(engine, '4k3/8/8/8/8/8/8/4K2r w - - 0 1')).toBeUndefined()
    expect(calls).toEqual([])
  })
})
