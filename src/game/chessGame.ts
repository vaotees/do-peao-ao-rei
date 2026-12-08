/**
 * ChessGame: a small, framework-agnostic controller around chess.js.
 * chess.js is the single source of truth for ALL rules (legal moves, check, mate,
 * stalemate, castling, en passant, promotion and draws). This class only records the
 * public move history and produces immutable snapshots for the UI.
 */
import { Chess, type Move } from 'chess.js'
import { PIECE_VALUE } from './pieceInfo'
import type {
  BoardPiece,
  Color,
  GameResult,
  GameSnapshot,
  LegalMove,
  MoveInput,
  MoveRecord,
  PieceSymbol,
  Square,
} from './types'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

/**
 * Coordinate notation as engines write it (UCI: "e2e4", "e7e8q"), also tolerating the
 * common human variants "e2-e4", "e7xd8" and "e7e8=Q".
 */
const COORDINATE_MOVE = /^([a-h][1-8])[-x]?([a-h][1-8])=?([qrbnQRBN])?$/

/** Display order of captured pieces: most valuable first, Bishops before Knights (both 3). */
const CAPTURE_ORDER: readonly PieceSymbol[] = ['q', 'r', 'b', 'n', 'p', 'k']
const byCaptureOrder = (a: PieceSymbol, b: PieceSymbol) =>
  PIECE_VALUE[b] - PIECE_VALUE[a] || CAPTURE_ORDER.indexOf(a) - CAPTURE_ORDER.indexOf(b)

function toRecord(move: Move, ply: number, chessAfter: Chess): MoveRecord {
  const enPassant = move.isEnPassant()
  const castle = move.isKingsideCastle() ? 'king' : move.isQueensideCastle() ? 'queen' : undefined
  let capturedSquare: Square | undefined
  if (move.captured) {
    capturedSquare = enPassant ? ((move.to[0] + move.from[1]) as Square) : move.to
  }
  const fenBeforeParts = move.before.split(' ')
  return {
    ply,
    moveNumber: Number(fenBeforeParts[5] ?? '1'),
    color: move.color,
    piece: move.piece,
    from: move.from,
    to: move.to,
    san: move.san,
    uci: move.lan,
    captured: move.captured,
    capturedSquare,
    promotion: move.promotion,
    castle,
    enPassant,
    check: chessAfter.inCheck(),
    checkmate: chessAfter.isCheckmate(),
    fenBefore: move.before,
    fenAfter: move.after,
  }
}

/** Determines the game result from a chess.js position (null while the game goes on). */
export function resultOf(chess: Chess): GameResult | null {
  if (chess.isCheckmate()) return { winner: chess.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' }
  if (chess.isStalemate()) return { winner: null, reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'insufficient-material' }
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'threefold-repetition' }
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'fifty-move-rule' }
  return null
}

export function piecesOf(chess: Chess): BoardPiece[] {
  const pieces: BoardPiece[] = []
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) pieces.push({ square: cell.square, type: cell.type, color: cell.color })
    }
  }
  return pieces
}

function kingSquare(chess: Chess, color: Color): Square | null {
  return chess.findPiece({ type: 'k', color })[0] ?? null
}

export class ChessGame {
  private chess: Chess
  private records: MoveRecord[] = []
  private readonly startFen: string

  constructor(fen: string = START_FEN) {
    this.startFen = fen
    this.chess = new Chess(fen)
  }

  /** Current position in FEN. */
  fen(): string {
    return this.chess.fen()
  }

  turn(): Color {
    return this.chess.turn()
  }

  history(): readonly MoveRecord[] {
    return this.records
  }

  isGameOver(): boolean {
    return resultOf(this.chess) !== null
  }

  /** Legal moves, optionally only those of the piece on `from`. Empty once the game is over. */
  legalMoves(from?: Square): LegalMove[] {
    // chess.js keeps generating moves after a draw by repetition, by the fifty-move rule or
    // by insufficient material. The game is over then: offer nothing, as move() accepts nothing.
    if (this.isGameOver()) return []
    const moves = from ? this.chess.moves({ square: from, verbose: true }) : this.chess.moves({ verbose: true })
    return moves.map((m) => ({
      from: m.from,
      to: m.to,
      san: m.san,
      piece: m.piece,
      captured: m.captured,
      promotion: m.promotion,
    }))
  }

  /** Distinct destination squares for the piece on `from` (promotions collapse into one). */
  legalTargets(from: Square): Square[] {
    return [...new Set(this.legalMoves(from).map((m) => m.to))]
  }

  /** True when moving from → to is a legal pawn promotion (the UI must ask which piece). */
  isPromotion(from: Square, to: Square): boolean {
    return this.legalMoves(from).some((m) => m.to === to && m.promotion !== undefined)
  }

  /** True when move(input) would be accepted (a promotion without a piece counts as a Queen). */
  isLegal(input: MoveInput): boolean {
    return this.legalMoves(input.from).some(
      (m) => m.to === input.to && (m.promotion === undefined || m.promotion === (input.promotion ?? 'q')),
    )
  }

  /**
   * Plays a move. A promotion without a chosen piece becomes a Queen.
   * Returns the public record, or null when the move is illegal or the game is over.
   */
  move(input: MoveInput): MoveRecord | null {
    if (this.isGameOver()) return null
    const needsPromotion = this.isPromotion(input.from, input.to)
    let move: Move
    try {
      move = this.chess.move({
        from: input.from,
        to: input.to,
        promotion: needsPromotion ? (input.promotion ?? 'q') : undefined,
      })
    } catch {
      return null
    }
    return this.commit(move)
  }

  /**
   * Plays a move given in UCI ("e2e4", "e7e8q") — used for engine moves — or in SAN ("Nf3",
   * "exd8=Q+"). Coordinates without a promotion piece promote to a Queen, as in move().
   * Returns null for anything illegal or malformed, and once the game is over.
   */
  moveFromNotation(notation: string): MoveRecord | null {
    const text = notation.trim()
    const coordinates = COORDINATE_MOVE.exec(text)
    if (coordinates) {
      return this.move({
        from: coordinates[1] as Square,
        to: coordinates[2] as Square,
        promotion: coordinates[3]?.toLowerCase() as MoveInput['promotion'],
      })
    }
    if (this.isGameOver()) return null
    let move: Move
    try {
      // Strict SAN: chess.js' permissive parser guesses, e.g. it reads "exd8" or "e7-e8" as a
      // Knight promotion.
      move = this.chess.move(text, { strict: true })
    } catch {
      return null
    }
    if (move.from === move.to) {
      // chess.js plays "--" as a null move (a pass), which never happens in a real game.
      this.chess.undo()
      return null
    }
    return this.commit(move)
  }

  /** Appends the public record of a move chess.js has just played. */
  private commit(move: Move): MoveRecord {
    const record = toRecord(move, this.records.length + 1, this.chess)
    this.records = [...this.records, record]
    return record
  }

  /** Takes back up to `plies` half-moves. Returns the records that were undone (latest first). */
  undo(plies = 1): MoveRecord[] {
    const undone: MoveRecord[] = []
    for (let i = 0; i < plies && this.records.length > 0; i++) {
      const move = this.chess.undo()
      if (!move) break
      const record = this.records[this.records.length - 1]
      this.records = this.records.slice(0, -1)
      undone.push(record)
    }
    return undone
  }

  reset(fen: string = this.startFen): void {
    this.chess = new Chess(fen)
    this.records = []
  }

  /**
   * A fresh chess.js instance on the current position (for analysis without side effects).
   * It has no move history: repetition counts start over and its undo() has nothing to undo.
   */
  clonePosition(): Chess {
    return new Chess(this.chess.fen())
  }

  snapshot(): GameSnapshot {
    const chess = this.chess
    const turn = chess.turn()
    const inCheck = chess.inCheck()
    const capturedBy: Record<Color, PieceSymbol[]> = { w: [], b: [] }
    for (const record of this.records) {
      if (record.captured) capturedBy[record.color].push(record.captured)
    }
    // Same pieces always end up side by side (a Bishop and a Knight are worth the same).
    capturedBy.w.sort(byCaptureOrder)
    capturedBy.b.sort(byCaptureOrder)
    const pieces = piecesOf(chess)
    let materialBalance = 0
    for (const piece of pieces) materialBalance += (piece.color === 'w' ? 1 : -1) * PIECE_VALUE[piece.type]
    return {
      fen: chess.fen(),
      turn,
      pieces,
      // A copy: the UI may sort or reverse it without corrupting the game's own records.
      history: [...this.records],
      lastMove: this.records[this.records.length - 1] ?? null,
      inCheck,
      checkSquare: inCheck ? kingSquare(chess, turn) : null,
      result: resultOf(chess),
      capturedBy,
      materialBalance,
    }
  }
}
