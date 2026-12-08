/**
 * analyzeMove(fenBefore, move, engineEvaluation) -> MoveFacts.
 * Attacks, captures, checks and material come from chess.js; scores and best replies come
 * from the engine. The explainer turns these facts into words; it never adds facts of its own.
 */
import { Chess, type Move } from 'chess.js'
import { isMatedScore, scoreToCp } from '../engine/score'
import { PIECE_VALUE } from '../game/pieceInfo'
import type { Color, MoveInput, PieceSymbol, Square } from '../game/types'
import { passTurnFen, winnablePieces } from './see'
import type { EngineEvaluation, Fork, HangingPiece, MoveFacts, PieceRef, Refutation, Threat } from './types'

const CENTER: readonly Square[] = ['d4', 'e4', 'd5', 'e5']
const MINOR_START: Record<Color, readonly Square[]> = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] }
/** Development only counts in the opening. */
const OPENING_LAST_MOVE = 15
/** How many plies of the engine's reply line are replayed to estimate material loss. */
const PV_WINDOW = 4

const other = (color: Color): Color => (color === 'w' ? 'b' : 'w')

function playMove(chess: Chess, move: string | MoveInput): Move {
  if (typeof move !== 'string') {
    // chess.js ignores `promotion` for a move that does not promote, so a pawn reaching the
    // last rank without a chosen piece becomes a Queen (as in ChessGame.move) and everything
    // else is unaffected. No verbose move list: chess.js builds those in quadratic time.
    return chess.move({ from: move.from, to: move.to, promotion: move.promotion ?? 'q' })
  }
  const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(move)
  if (uci) return chess.move({ from: uci[1], to: uci[2], promotion: uci[3] })
  return chess.move(move)
}

/** Material balance (points) from `color`'s point of view. */
function materialFor(chess: Chess, color: Color): number {
  let total = 0
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) total += (cell.color === color ? 1 : -1) * PIECE_VALUE[cell.type]
    }
  }
  return total
}

function pieceAt(chess: Chess, square: Square): PieceRef | null {
  const cell = chess.get(square)
  return cell ? { piece: cell.type, color: cell.color, square } : null
}

function capturedSquareOf(move: Move): Square {
  return move.isEnPassant() ? ((move.to[0] + move.from[1]) as Square) : move.to
}

function findFork(after: Chess, mover: Color, to: Square, piece: PieceSymbol): Fork | undefined {
  const opponent = other(mover)
  const targets: PieceRef[] = []
  for (const row of after.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== opponent) continue
      if (!after.attackers(cell.square, mover).includes(to)) continue
      const isKing = cell.type === 'k'
      const moreValuable = PIECE_VALUE[cell.type] > PIECE_VALUE[piece]
      const undefended = after.attackers(cell.square, opponent).length === 0
      if (isKing || moreValuable || undefended) targets.push({ piece: cell.type, color: cell.color, square: cell.square })
    }
  }
  if (targets.length < 2) return undefined
  return { attacker: { piece, color: mover, square: to }, targets }
}

function findThreats(before: string, after: Chess, mover: Color, captured: Square | null): Threat[] {
  const opponent = other(mover)
  if (after.inCheck()) {
    const kingSquare = after.findPiece({ type: 'k', color: opponent })[0]
    const checker = kingSquare ? after.attackers(kingSquare, mover)[0] : undefined
    const attacker = checker ? pieceAt(after, checker) : null
    if (!kingSquare || !attacker) return []
    return [{ target: { piece: 'k', color: opponent, square: kingSquare }, attacker, gain: 0 }]
  }
  const nullFen = passTurnFen(after.fen())
  if (!nullFen) return []
  const previous = new Map(winnablePieces(before, opponent).map((w) => [w.square, w.gain]))
  return winnablePieces(nullFen, opponent)
    .filter((w) => w.square !== captured && w.gain > (previous.get(w.square) ?? 0))
    .map((w) => {
      const attacker = pieceAt(after, w.attacker) ?? { piece: 'p' as PieceSymbol, color: mover, square: w.attacker }
      return { target: { piece: w.piece, color: w.color, square: w.square }, attacker, gain: w.gain }
    })
}

function describeRefutation(after: Chess, uci: string): Refutation | undefined {
  const probe = new Chess(after.fen())
  let reply: Move
  try {
    reply = playMove(probe, uci)
  } catch {
    return undefined
  }
  const victim = other(reply.color)
  const square = reply.captured ? capturedSquareOf(reply) : null
  return {
    san: reply.san,
    uci: reply.lan,
    piece: reply.piece,
    capture:
      reply.captured && square
        ? { piece: reply.captured, color: victim, square, defended: after.attackers(square, victim).length > 0 }
        : undefined,
    givesCheck: probe.inCheck(),
    givesMate: probe.isCheckmate(),
  }
}

/** Material the mover loses along the engine line after the move (>= 0, points). */
function materialLossAlongPv(after: Chess, mover: Color, pv: readonly string[]): number | undefined {
  const replies = pv.slice(1)
  if (replies.length === 0) return undefined
  const probe = new Chess(after.fen())
  const baseline = materialFor(probe, mover)
  let plies = Math.min(PV_WINDOW, replies.length)
  // End after the mover's answer when possible, so recaptures are counted.
  if (plies % 2 === 1 && plies < replies.length) plies++
  for (let i = 0; i < plies; i++) {
    try {
      playMove(probe, replies[i])
    } catch {
      break
    }
  }
  return Math.max(0, baseline - materialFor(probe, mover))
}

export function analyzeMove(fenBefore: string, move: string | MoveInput, engine: EngineEvaluation = {}): MoveFacts {
  const chess = new Chess(fenBefore)
  const mover = chess.turn()
  const opponent = other(mover)
  const moveNumber = Number(fenBefore.split(' ')[5] ?? '1')
  const played = playMove(chess, move) // throws on an illegal move
  const after = chess

  const capture: PieceRef | undefined = played.captured
    ? { piece: played.captured, color: opponent, square: capturedSquareOf(played) }
    : undefined
  const castle = played.isKingsideCastle() ? 'king' : played.isQueensideCastle() ? 'queen' : undefined
  const development =
    (played.piece === 'n' || played.piece === 'b') &&
    MINOR_START[mover].includes(played.from) &&
    moveNumber <= OPENING_LAST_MOVE
  const centerSquares = CENTER.filter((square) => square === played.to || after.attackers(square, mover).includes(played.to))

  const materialGain =
    (played.captured ? PIECE_VALUE[played.captured] : 0) + (played.promotion ? PIECE_VALUE[played.promotion] - PIECE_VALUE.p : 0)

  // Every piece of the mover the opponent can win by capture now (static exchange)...
  const winnable = after.isGameOver() ? [] : winnablePieces(after.fen(), mover)
  const describe = (w: (typeof winnable)[number]): HangingPiece => ({
    piece: w.piece,
    color: w.color,
    square: w.square,
    gain: w.gain,
    attacker: w.attacker,
    attackerPiece: after.get(w.attacker)?.type ?? 'p',
    defended: after.attackers(w.square, mover).length > 0,
  })
  // ...but only a net loss makes a piece "hanging": taking back what the move just captured is a
  // trade (1.d4 d5 2.c4 e6 3.cxd5 exd5), not a piece left without defence.
  const hangingAfter = winnable.filter((w) => w.gain > materialGain).map(describe)
  const traded = materialGain > 0 ? winnable.find((w) => w.square === played.to && w.gain <= materialGain) : undefined
  const recapture = traded
    ? { gain: traded.gain, attacker: traded.attacker, attackerPiece: after.get(traded.attacker)?.type ?? 'p' }
    : undefined

  const nullBefore = passTurnFen(fenBefore)
  const wasInDanger = nullBefore ? winnablePieces(nullBefore, mover).some((d) => d.square === played.from) : false
  const rescued =
    wasInDanger && !winnable.some((w) => w.square === played.to)
      ? { piece: played.promotion ?? played.piece, color: mover, square: played.to }
      : undefined

  const facts: MoveFacts = {
    mover,
    san: played.san,
    uci: played.lan,
    piece: played.piece,
    from: played.from,
    to: played.to,
    capture,
    check: after.inCheck(),
    checkmate: after.isCheckmate(),
    stalemate: after.isStalemate(),
    draw: after.isDraw(),
    castle,
    promotion: played.promotion,
    development,
    centerSquares,
    fork: after.isCheckmate() ? undefined : findFork(after, mover, played.to, played.promotion ?? played.piece),
    threats: after.isGameOver() ? [] : findThreats(fenBefore, after, mover, capture?.square ?? null),
    rescued,
    hangingAfter,
    recapture,
    materialGain,
    expectedMaterialLoss: winnable.reduce((max, w) => Math.max(max, w.gain), 0),
  }

  if (engine.bestScore?.kind === 'mate' && engine.bestScore.moves > 0) {
    facts.bestMate = { inMoves: engine.bestScore.moves }
  }
  if (engine.moveScore) {
    if (isMatedScore(engine.moveScore) && !after.isCheckmate()) {
      facts.allowsMate = { inMoves: Math.max(1, Math.abs(engine.moveScore.kind === 'mate' ? engine.moveScore.moves : 1)) }
    } else if (engine.moveScore.kind === 'mate' && engine.moveScore.moves > 0) {
      facts.forcesMate = { inMoves: engine.moveScore.moves }
    }
    // Only between two evaluations in centipawns: a mate is never turned into points (the
    // missed or allowed mate has its own facts, bestMate and allowsMate).
    if (engine.bestScore?.kind === 'cp' && engine.moveScore.kind === 'cp') {
      facts.evalLossCp = Math.max(0, scoreToCp(engine.bestScore) - scoreToCp(engine.moveScore))
    }
  }
  if (engine.pv && engine.pv.length > 1 && engine.pv[0] === played.lan) {
    facts.refutation = describeRefutation(after, engine.pv[1])
    const pvLoss = materialLossAlongPv(after, mover, engine.pv)
    if (pvLoss !== undefined) facts.expectedMaterialLoss = pvLoss
  }
  // A checkmate in one reply is a rules fact: chess.js sees it even without the engine (it marks
  // a mating move with "#"), e.g. when the move was not analysed before it was played.
  if (!facts.allowsMate && !after.isGameOver()) {
    const mate = after.moves().find((san) => san.endsWith('#'))
    if (mate) {
      facts.allowsMate = { inMoves: 1 }
      if (!facts.refutation?.givesMate) facts.refutation = describeRefutation(after, mate)
    }
  }
  return facts
}
