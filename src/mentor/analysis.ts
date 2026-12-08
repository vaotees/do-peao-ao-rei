/**
 * Engine-facing steps of the private mentor (useMentor.ts describes the whole pipeline).
 * Each function takes the ANALYSIS engine, a position and an AbortSignal, and returns plain data.
 * Scores are always from the point of view of the side to move in the analysed FEN. The analysis
 * engine always plays at full strength: nothing here ever sends a Skill Level.
 */
import { Chess, type Move } from 'chess.js'
import { passTurnFen, seeCapture } from '../coach/see'
import { classifyLines, type TrafficLight } from '../coach/trafficLight'
import type { EngineThreat } from '../coach/types'
import type { Engine, PvLine, Score, SearchOptions } from '../engine/types'
import type { MoveInput, Square } from '../game/types'
import type { HaloKind } from '../ui/board/types'

/** Start of the viewer's turn: best move and evaluation (cached by position). */
export const TURN_SEARCH = { depth: 12, movetimeMs: 800 } as const
/** One selected piece: all its moves at once (MultiPV + searchmoves). */
export const PIECE_SEARCH = { depth: 10, movetimeMs: 700 } as const
/** The opponent's threat: what they would play if they could move again (null move). */
export const THREAT_SEARCH = { depth: 8, movetimeMs: 400 } as const
/**
 * A move the seat already played, judged afterwards for its private summary (low priority, so it
 * is short: the start-of-turn analysis already knows the position's best move).
 */
export const PLAYED_SEARCH = { depth: 10, movetimeMs: 300 } as const

export interface TurnAnalysis {
  fen: string
  /** The engine's best move (UCI), or null when the side to move has none. */
  bestMove: string | null
  /** Best score (side to move's view), or null when unknown. */
  bestScore: Score | null
  /** Principal variation of the best move (pv[0] = bestMove). */
  pv: string[]
}

export interface PieceAnalysis {
  fen: string
  square: Square
  /** Legal moves of the piece (UCI, every promotion piece included). */
  moves: string[]
  /** Engine lines of those moves (one per analysed move). */
  lines: PvLine[]
  /** Traffic light of each analysed move (UCI). Moves the engine did not report are missing. */
  lights: Map<string, TrafficLight>
  /** Score the moves were compared with (the best move of the position, same search). */
  reference: Score | null
}

export type NarrationThreat = EngineThreat

/** Traffic lights of a set of moves of one position, judged in one search. */
export interface MovesAnalysis {
  /** Engine lines of the judged moves. */
  lines: PvLine[]
  lights: Map<string, TrafficLight>
  /** Score the moves were compared with (the position's best move, same search). */
  reference: Score | null
}

const UCI_MOVE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/

/** Plays a UCI move on `chess`; null when it is malformed or illegal. */
function playUci(chess: Chess, uci: string | null | undefined): Move | null {
  const parts = uci ? UCI_MOVE.exec(uci) : null
  if (!parts) return null
  try {
    return chess.move({ from: parts[1], to: parts[2], promotion: parts[3] ?? 'q' })
  } catch {
    return null
  }
}

/** The move in UCI if it is legal in `fen` (engines and fakes are not trusted blindly). */
export function legalUci(fen: string, uci: string | null | undefined): string | null {
  return playUci(new Chess(fen), uci)?.lan ?? null
}

/** A move entered on the board, in UCI (a promotion without a piece becomes a Queen). */
export function moveToUci(fen: string, move: MoveInput): string | null {
  try {
    return new Chess(fen).move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' }).lan
  } catch {
    return null
  }
}

/** Legal moves (UCI) of the piece on `square`, only if it belongs to the side to move. */
export function pieceMoves(fen: string, square: Square): string[] {
  const chess = new Chess(fen)
  const piece = chess.get(square)
  if (!piece || piece.color !== chess.turn() || chess.isGameOver()) return []
  return chess.moves({ square, verbose: true }).map((move) => move.lan)
}

/** "Thinking" halos on every destination of the piece while its analysis runs. */
export function pendingHalos(moves: readonly string[]): Partial<Record<Square, HaloKind>> {
  const halos: Partial<Record<Square, HaloKind>> = {}
  for (const uci of moves) halos[uci.slice(2, 4) as Square] = 'pending'
  return halos
}

const LIGHT_RANK: Record<TrafficLight, number> = { bad: 0, ok: 1, good: 2 }

/**
 * One halo per destination square. A pawn reaching the last rank has one line per promotion
 * piece: the square shows the best of them (the player picks the piece afterwards).
 */
export function halosOf(analysis: PieceAnalysis): Partial<Record<Square, HaloKind>> {
  const halos: Partial<Record<Square, TrafficLight>> = {}
  for (const [uci, light] of analysis.lights) {
    const to = uci.slice(2, 4) as Square
    const current = halos[to]
    if (current === undefined || LIGHT_RANK[light] > LIGHT_RANK[current]) halos[to] = light
  }
  return halos
}

/** Start-of-turn analysis: best move, best score and its line. */
export async function analyseTurn(engine: Engine, fen: string, signal?: AbortSignal): Promise<TurnAnalysis> {
  const result = await engine.search(fen, { ...TURN_SEARCH, multiPv: 1, signal })
  const bestMove = legalUci(fen, result.bestMove ?? result.lines[0]?.pv[0])
  const line = result.lines.find((l) => l.pv[0] === bestMove) ?? result.lines[0]
  const pv = bestMove && line?.pv[0] === bestMove ? [...line.pv] : bestMove ? [bestMove] : []
  return { fen, bestMove, bestScore: line?.score ?? null, pv }
}

/**
 * Traffic light of some moves of one position, in ONE search (MultiPV + searchmoves). The turn's
 * best move joins the search (when it is not one of `moves`) so the reference score comes from
 * the same search and depth as the moves it is compared with: the engine's own best move is then
 * never shown worse than the judged moves just because of a different depth.
 */
export async function analyseMoves(
  engine: Engine,
  fen: string,
  moves: readonly string[],
  turn: Pick<TurnAnalysis, 'bestMove' | 'bestScore'> | null,
  signal?: AbortSignal,
  limits: Pick<SearchOptions, 'depth' | 'movetimeMs'> = PIECE_SEARCH,
): Promise<MovesAnalysis> {
  if (moves.length === 0) return { lines: [], lights: new Map(), reference: turn?.bestScore ?? null }
  const own = new Set(moves)
  const anchor = turn?.bestMove && !own.has(turn.bestMove) ? turn.bestMove : null
  const searchMoves = anchor ? [...moves, anchor] : [...moves]
  const result = await engine.search(fen, { ...limits, multiPv: searchMoves.length, searchMoves, signal })
  const anchorLine = turn?.bestMove ? result.lines.find((l) => l.pv[0] === turn.bestMove) : undefined
  const reference = anchorLine?.score ?? turn?.bestScore ?? null
  const lights = new Map<string, TrafficLight>()
  for (const [uci, light] of classifyLines(result.lines, reference)) if (own.has(uci)) lights.set(uci, light)
  const lines = result.lines.filter((l) => own.has(l.pv[0]))
  return { lines, lights, reference }
}

/** Traffic light of every move of one piece, in ONE search (see analyseMoves). */
export async function analysePiece(
  engine: Engine,
  fen: string,
  square: Square,
  turn: TurnAnalysis | null,
  signal?: AbortSignal,
): Promise<PieceAnalysis> {
  const moves = pieceMoves(fen, square)
  const judged = await analyseMoves(engine, fen, moves, turn, signal)
  return { fen, square, moves, ...judged }
}

/**
 * What the opponent threatens after their move: the position is searched with the opponent to
 * move AGAIN (a null move). A forced mate becomes `mateIn`; otherwise the first move of their
 * line counts only if it is a capture that wins material by static exchange (`wins`).
 * Undefined when there is no threat, or when the viewer is in check (no null move then).
 */
export async function findThreat(engine: Engine, fen: string, signal?: AbortSignal): Promise<NarrationThreat | undefined> {
  const nullFen = passTurnFen(fen)
  if (!nullFen) return undefined
  const result = await engine.search(nullFen, { ...THREAT_SEARCH, multiPv: 1, signal })
  // The move the engine settled on comes first (the lines are only its MultiPV report); its
  // score counts only when a line belongs to that very move.
  const uci = result.bestMove ?? result.lines[0]?.pv[0]
  const line = result.lines.find((l) => l.pv[0] === uci)
  return describeThreat(nullFen, uci, line?.score)
}

/**
 * The checkmate in one that the side NOT to move in `fen` would have if it could move again
 * (a null move), found by chess.js alone: instant, no engine. Undefined when there is none, or
 * when the side to move is in check (no null move then).
 */
export function mateInOneThreat(fen: string): NarrationThreat | undefined {
  const nullFen = passTurnFen(fen)
  if (!nullFen) return undefined
  const mate = new Chess(nullFen).moves({ verbose: true }).find((move) => move.san.endsWith('#'))
  return mate ? describeThreat(nullFen, mate.lan, { kind: 'mate', moves: 1 }) : undefined
}

/** The checkmate in one the side to move would threaten after playing `uci` (see mateInOneThreat). */
export function mateThreatAfter(fen: string, uci: string): NarrationThreat | undefined {
  const chess = new Chess(fen)
  if (!playUci(chess, uci) || chess.isGameOver()) return undefined
  return mateInOneThreat(chess.fen())
}

/** Turns the null-move line into a threat (or nothing). Exported for tests. */
export function describeThreat(nullFen: string, uci: string | null | undefined, score: Score | undefined): NarrationThreat | undefined {
  const move = playUci(new Chess(nullFen), uci)
  if (!move) return undefined
  const square = move.isEnPassant() ? (`${move.to[0]}${move.from[1]}` as Square) : move.to
  const capture = move.captured ? { piece: move.captured, color: move.color === 'w' ? ('b' as const) : ('w' as const), square } : undefined
  const base = { san: move.san, uci: move.lan, piece: move.piece, ...(capture ? { capture } : {}) }
  if (score?.kind === 'mate' && score.moves > 0) return { ...base, mateIn: score.moves }
  const gain = capture ? seeCapture(nullFen, move.from, move.to) : 0
  if (capture && gain > 0) return { ...base, wins: capture, gain }
  return undefined
}
