// @vitest-environment node
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { PieceSymbol, Square } from '../../game/types'
import { DEMO_ORDER, DEMO_SETUPS, PIECE_DEMOS, buildPieceDemo, demoCell, isDarkSquare } from './pieceDemos'

const squaresOf = (demo: { targets: readonly { square: Square }[] }) => demo.targets.map((target) => target.square)

describe('piece demos', () => {
  it('covers the six pieces, in the order of the guide', () => {
    expect(DEMO_ORDER).toEqual(['k', 'q', 'r', 'b', 'n', 'p'])
    for (const type of DEMO_ORDER) {
      const demo = PIECE_DEMOS[type]
      expect(demo.type).toBe(type)
      expect(demo.color).toBe('w')
      expect(demo.pieces.find((piece) => piece.square === demo.origin)?.type).toBe(type)
    }
  })

  it('lights exactly the squares chess.js allows, inside the window', () => {
    for (const type of DEMO_ORDER) {
      const setup = DEMO_SETUPS[type]
      const demo = PIECE_DEMOS[type]
      const legal = new Chess(setup.fen).moves({ square: setup.origin, verbose: true }).map((move) => move.to)
      const inWindow = legal.filter((square) => setup.files.includes(square[0]) && setup.ranks.includes(Number(square[1])))
      expect(new Set(squaresOf(demo)), type).toEqual(new Set(inWindow))
      expect(squaresOf(demo).length, type).toBe(new Set(squaresOf(demo)).size)
      for (const square of squaresOf(demo)) {
        const { col, row } = demoCell(demo, square)
        expect(col, `${type} ${square}`).toBeGreaterThanOrEqual(0)
        expect(row, `${type} ${square}`).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('shows every reachable square of the King, Knight and Pawn (nothing cut by the window)', () => {
    const counts: Partial<Record<PieceSymbol, number>> = { k: 8, n: 8, p: 3 }
    for (const [type, count] of Object.entries(counts) as [PieceSymbol, number][]) {
      const setup = DEMO_SETUPS[type]
      expect(new Chess(setup.fen).moves({ square: setup.origin }).length, type).toBe(count)
      expect(PIECE_DEMOS[type].targets, type).toHaveLength(count)
    }
    // The long-range pieces reach the edge of their 7 x 7 window.
    expect(PIECE_DEMOS.q.targets).toHaveLength(24)
    expect(PIECE_DEMOS.r.targets).toHaveLength(12)
    expect(PIECE_DEMOS.b.targets).toHaveLength(12)
  })

  it('lights the squares clockwise from straight ahead, nearest first', () => {
    expect(squaresOf(PIECE_DEMOS.k)).toEqual(['d5', 'e5', 'e4', 'e3', 'd3', 'c3', 'c4', 'c5'])
    expect(squaresOf(PIECE_DEMOS.r).slice(0, 4)).toEqual(['d5', 'd6', 'd7', 'e4'])
    expect(squaresOf(PIECE_DEMOS.p)).toEqual(['e3', 'e4', 'f3'])
  })

  it('marks captures: the Pawn takes the black Knight on f3, the Knight never takes its own Pawns', () => {
    expect(PIECE_DEMOS.p.targets.filter((target) => target.capture).map((target) => target.square)).toEqual(['f3'])
    expect(PIECE_DEMOS.p.pieces.find((piece) => piece.square === 'f3')).toMatchObject({ type: 'n', color: 'b' })
    expect(PIECE_DEMOS.n.targets.some((target) => target.capture)).toBe(false)
    // The Knight is boxed in by four Pawns and still jumps out.
    expect(PIECE_DEMOS.n.pieces.filter((piece) => piece.type === 'p').map((piece) => piece.square).sort()).toEqual([
      'c4',
      'd3',
      'd5',
      'e4',
    ])
  })

  it('glides to reachable squares; the Knight goes through the corner of its L', () => {
    expect(PIECE_DEMOS.k.trips).toEqual([['e5']])
    expect(PIECE_DEMOS.q.trips).toEqual([['d7'], ['g1']])
    expect(PIECE_DEMOS.n.trips).toEqual([
      ['d6', 'e6'],
      ['b4', 'b3'],
    ])
    expect(PIECE_DEMOS.p.trips).toEqual([['e4'], ['f3']])
    for (const type of DEMO_ORDER) {
      const demo = PIECE_DEMOS[type]
      for (const trip of demo.trips) expect(squaresOf(demo)).toContain(trip[trip.length - 1])
    }
  })

  it('asks chess.js whether each piece can go back: all of them can, except the Pawn', () => {
    for (const type of DEMO_ORDER) expect(PIECE_DEMOS[type].movesBack, type).toBe(type !== 'p')
  })

  it('refuses a demo that does not match the position', () => {
    const setup = DEMO_SETUPS.r
    expect(() => buildPieceDemo('q', setup)).toThrow(/no such piece/)
    expect(() => buildPieceDemo('r', { ...setup, trips: ['e5'] })).toThrow(/not reachable/)
  })

  it('places squares in the window and colors them like a real board', () => {
    expect(demoCell(PIECE_DEMOS.k, 'b6')).toEqual({ col: 0, row: 0 })
    expect(demoCell(PIECE_DEMOS.k, 'd4')).toEqual({ col: 2, row: 2 })
    expect(isDarkSquare('a1')).toBe(true)
    expect(isDarkSquare('h1')).toBe(false)
    expect(isDarkSquare('d4')).toBe(true)
    expect(isDarkSquare('e4')).toBe(false)
  })
})
