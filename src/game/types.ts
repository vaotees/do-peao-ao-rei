/**
 * Shared game types. The game state described here is PUBLIC: it is what both players
 * (and, in the future online mode, the server) may see. It must never carry any
 * information about a player's private assistance (mentor settings, hints, warnings).
 */
import type { Color, PieceSymbol, Square } from 'chess.js'

export type { Color, PieceSymbol, Square }

export interface BoardPiece {
  square: Square
  type: PieceSymbol
  color: Color
}

/** A move as entered by a player (coordinates + optional promotion piece). */
export interface MoveInput {
  from: Square
  to: Square
  promotion?: Exclude<PieceSymbol, 'p' | 'k'>
}

export type CastleSide = 'king' | 'queen'

/** Public record of a move that was played. */
export interface MoveRecord {
  /** 1-based half-move index in the game. */
  ply: number
  /** Full-move number shown in notation (1. e4 e5 → both have moveNumber 1). */
  moveNumber: number
  color: Color
  piece: PieceSymbol
  from: Square
  to: Square
  /** SAN exactly as chess.js produces it (English letters K, Q, R, B, N). */
  san: string
  /** Long algebraic / UCI form, e.g. "e2e4", "e7e8q". */
  uci: string
  captured?: PieceSymbol
  /** Square of the captured piece (differs from `to` on en passant). */
  capturedSquare?: Square
  promotion?: PieceSymbol
  castle?: CastleSide
  enPassant: boolean
  check: boolean
  checkmate: boolean
  fenBefore: string
  fenAfter: string
}

export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold-repetition'
  | 'fifty-move-rule'
  | 'insufficient-material'

export interface GameResult {
  /** null = draw */
  winner: Color | null
  reason: GameEndReason
}

/** Immutable picture of the game used by the UI (renderer-agnostic). */
export interface GameSnapshot {
  fen: string
  turn: Color
  pieces: BoardPiece[]
  history: MoveRecord[]
  lastMove: MoveRecord | null
  inCheck: boolean
  /** Square of the king that is in check, if any. */
  checkSquare: Square | null
  result: GameResult | null
  /** Pieces captured BY each color, most valuable first (Bishops before Knights). */
  capturedBy: Record<Color, PieceSymbol[]>
  /** Material balance in points (white minus black). */
  materialBalance: number
}

export interface LegalMove {
  from: Square
  to: Square
  san: string
  piece: PieceSymbol
  captured?: PieceSymbol
  promotion?: PieceSymbol
}

export const otherColor = (color: Color): Color => (color === 'w' ? 'b' : 'w')
