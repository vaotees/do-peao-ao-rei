/**
 * The position shown by the home screen's 3D board, and where each square sits on it.
 * The pieces come from chess.js (piecesOf), never from a hand-written list.
 */
import { Chess } from 'chess.js'
import { piecesOf } from '../../game/chessGame'
import type { BoardPiece } from '../../game/types'

/**
 * A quiet Italian Game middlegame: both kings castled, rooks facing each other on the open
 * d-file, every kind of piece on both sides, and room between them to see each one stand.
 */
export const HERO_FEN = '3r1rk1/ppp1qppp/1bn5/4p3/2B1P3/2P2N2/PP2QPPP/3R1RK1 w - - 0 12'

const FILES = 'abcdefgh'

/** Grid position of a square on the hero board (White at the bottom): column and row 0..7. */
export function heroCell(square: string): { col: number; row: number } {
  return { col: FILES.indexOf(square[0]), row: 8 - Number(square[1]) }
}

export function heroPieces(fen: string = HERO_FEN): BoardPiece[] {
  return piecesOf(new Chess(fen))
}
