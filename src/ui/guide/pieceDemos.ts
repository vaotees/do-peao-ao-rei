/**
 * The six mini-board demos of "Como as peças andam".
 *
 * Every reachable square comes from chess.js, never from rules of our own: each demo is a real
 * position (kings included, placed outside the window), and the mini-board shows a window of the
 * board around the piece. This file only decides what to show and in which order to light it.
 */
import { Chess } from 'chess.js'
import { piecesOf } from '../../game/chessGame'
import type { BoardPiece, Color, PieceSymbol, Square } from '../../game/types'

export interface DemoTarget {
  square: Square
  /** Moving there captures a piece. */
  capture: boolean
}

export interface PieceDemo {
  type: PieceSymbol
  color: Color
  /** Files shown, left to right (White's view). */
  files: readonly string[]
  /** Ranks shown, top to bottom. */
  ranks: readonly number[]
  /** Square of the piece being shown. */
  origin: Square
  /** Every piece inside the window, the shown piece included. */
  pieces: readonly BoardPiece[]
  /** Reachable squares inside the window, in lighting order: clockwise from the top, nearest first. */
  targets: readonly DemoTarget[]
  /** The glides of the animation: the squares the piece passes through, ending on a target. */
  trips: readonly (readonly Square[])[]
  /**
   * chess.js lets the piece go back from every trip's end to its square, so the animation glides
   * it back. False for the Pawn (it never moves backward): it reappears on its square instead.
   */
  movesBack: boolean
}

export interface DemoSetup {
  fen: string
  origin: Square
  files: string
  ranks: readonly number[]
  /** Destinations of the glides (each must be reachable). */
  trips: readonly Square[]
}

const SEVEN_RANKS = [7, 6, 5, 4, 3, 2, 1] as const
const FIVE_RANKS_FROM_6 = [6, 5, 4, 3, 2] as const

/** Kings sit outside the windows so the positions are legal without getting in the way. */
export const DEMO_SETUPS: Readonly<Record<PieceSymbol, DemoSetup>> = {
  k: { fen: '7k/8/8/8/3K4/8/8/8 w - - 0 1', origin: 'd4', files: 'bcdef', ranks: FIVE_RANKS_FROM_6, trips: ['e5'] },
  q: { fen: '7K/8/8/8/3Q4/8/8/7k w - - 0 1', origin: 'd4', files: 'abcdefg', ranks: SEVEN_RANKS, trips: ['d7', 'g1'] },
  r: { fen: '7K/8/8/8/3R4/8/8/7k w - - 0 1', origin: 'd4', files: 'abcdefg', ranks: SEVEN_RANKS, trips: ['d7', 'a4'] },
  b: { fen: '7K/8/8/8/3B4/8/8/7k w - - 0 1', origin: 'd4', files: 'abcdefg', ranks: SEVEN_RANKS, trips: ['g7', 'a1'] },
  // The Knight is boxed in by its own Pawns, and still jumps out.
  n: {
    fen: '7k/8/8/3P4/2PNP3/3P4/8/7K w - - 0 1',
    origin: 'd4',
    files: 'bcdef',
    ranks: FIVE_RANKS_FROM_6,
    trips: ['e6', 'b3'],
  },
  // A Pawn that has not moved yet (one or two squares) and a capture on the diagonal.
  p: { fen: '7k/8/8/8/8/5n2/4P3/K7 w - - 0 1', origin: 'e2', files: 'cdefg', ranks: [5, 4, 3, 2, 1], trips: ['e4', 'f3'] },
}

export const DEMO_ORDER: readonly PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p']

const fileIndex = (square: Square) => square.charCodeAt(0) - 97
const rankOf = (square: Square) => Number(square[1])

/** Column and row of a square inside the demo's window (row 0 at the top). */
export function demoCell(demo: Pick<PieceDemo, 'files' | 'ranks'>, square: Square): { col: number; row: number } {
  return { col: demo.files.indexOf(square[0]), row: demo.ranks.indexOf(rankOf(square)) }
}

/** a1 is dark, as on every chess board. */
export function isDarkSquare(square: Square): boolean {
  return (fileIndex(square) + rankOf(square)) % 2 === 1
}

/** Clockwise from straight ahead (0) to the upper left (just under 2π). */
function bearing(from: Square, to: Square): number {
  const angle = Math.atan2(fileIndex(to) - fileIndex(from), rankOf(to) - rankOf(from))
  return angle < 0 ? angle + 2 * Math.PI : angle
}

function distance(from: Square, to: Square): number {
  return Math.max(Math.abs(fileIndex(to) - fileIndex(from)), Math.abs(rankOf(to) - rankOf(from)))
}

/** The corner of a Knight's L: two squares straight first, then one to the side. */
function knightCorner(from: Square, to: Square): Square {
  const longVertical = Math.abs(rankOf(to) - rankOf(from)) > Math.abs(fileIndex(to) - fileIndex(from))
  return (longVertical ? `${from[0]}${to[1]}` : `${to[0]}${from[1]}`) as Square
}

export function buildPieceDemo(type: PieceSymbol, setup: DemoSetup = DEMO_SETUPS[type]): PieceDemo {
  const chess = new Chess(setup.fen)
  const files = [...setup.files]
  const inWindow = (square: Square) => files.includes(square[0]) && setup.ranks.includes(rankOf(square))
  const piece = chess.get(setup.origin)
  if (!piece || piece.type !== type) throw new Error(`Demo ${type}: no such piece on ${setup.origin}`)

  const moves = chess.moves({ square: setup.origin, verbose: true })
  const targets = [...new Set(moves.map((move) => move.to))]
    .filter(inWindow)
    .map((square) => ({ square, capture: moves.some((move) => move.to === square && move.captured !== undefined) }))
    .sort(
      (a, b) =>
        bearing(setup.origin, a.square) - bearing(setup.origin, b.square) ||
        distance(setup.origin, a.square) - distance(setup.origin, b.square),
    )

  const trips = setup.trips.map((destination) => {
    if (!targets.some((target) => target.square === destination)) {
      throw new Error(`Demo ${type}: ${destination} is not reachable from ${setup.origin}`)
    }
    return type === 'n' ? [knightCorner(setup.origin, destination), destination] : [destination]
  })

  // Could the piece go back from there? chess.js answers, with the piece moved to the destination.
  const movesBackFrom = (destination: Square) => {
    const there = new Chess(setup.fen)
    there.remove(setup.origin)
    there.put(piece, destination)
    return there.moves({ square: destination, verbose: true }).some((move) => move.to === setup.origin)
  }

  return {
    type,
    color: piece.color,
    files,
    ranks: setup.ranks,
    origin: setup.origin,
    pieces: piecesOf(chess).filter((p) => inWindow(p.square)),
    targets,
    trips,
    movesBack: setup.trips.every(movesBackFrom),
  }
}

/** The six demos, built once (chess.js is fast; this is a few dozen moves in all). */
export const PIECE_DEMOS: Readonly<Record<PieceSymbol, PieceDemo>> = {
  k: buildPieceDemo('k'),
  q: buildPieceDemo('q'),
  r: buildPieceDemo('r'),
  b: buildPieceDemo('b'),
  n: buildPieceDemo('n'),
  p: buildPieceDemo('p'),
}
