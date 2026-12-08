/**
 * Private end-of-game summary of ONE seat ("Ver meu resumo"). It is built only from that seat's
 * own private records (traffic lights of the positions it analysed, the engine's best moves there,
 * the risky moves it took back) plus the public move history. Nothing here is ever shared: the
 * records live in the device's memory, per seat, and the summary is computed on demand.
 *
 * "Lances analisados" are the seat's played moves the engine judged: by the traffic light of the
 * piece (semáforo, avisos), or afterwards (MentorSession judges every move played in a position
 * the seat's mentor analysed, see playedMovesToJudge), or because it was the engine's best move.
 * So the ratio never depends on which moves happened to be judged before they were played.
 *
 * The summary also says which helps the seat used, so it never talks about a help that was off:
 * the warnings' lines only for a seat whose warnings were on at one of its turns, and the counts
 * only for a seat whose mentor analysed its turns.
 */
import { analyzeMove } from '../coach/analyzeMove'
import { TemplateExplainer } from '../coach/TemplateExplainer'
import type { TrafficLight } from '../coach/trafficLight'
import type { Explainer, GameLessonFacts, MentorMessage, MoveFacts } from '../coach/types'
import { PIECE_VALUE } from '../game/pieceInfo'
import type { Color, MoveRecord, Square } from '../game/types'
import type { PrivateSummary } from './types'

/** Positions remembered per seat (a long game has about a hundred). */
const MAX_POSITIONS = 400

/** One seat's private mentor records. Never stored in shared state. */
export interface SeatStats {
  /** Traffic light of the analysed moves, by position (FEN) and move (UCI). */
  lights: Map<string, Map<string, TrafficLight>>
  /** The engine's best move, by position (FEN). */
  best: Map<string, string>
  /** Risky moves taken back after a warning ("Escolher outro lance"), by position (FEN). */
  avoided: Map<string, Set<string>>
  /** Risky moves played anyway after a warning ("Jogar mesmo assim"), by position (FEN). */
  kept: Map<string, Set<string>>
  /** The seat's warnings were on at one of its turns in this game. */
  warningsOn: boolean
  /** The seat's mentor analysed its turns at some point of this game (a help that needs it was on). */
  analysisOn: boolean
}

export function createSeatStats(): SeatStats {
  return { lights: new Map(), best: new Map(), avoided: new Map(), kept: new Map(), warningsOn: false, analysisOn: false }
}

function remember<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key)
  map.set(key, value)
  if (map.size > MAX_POSITIONS) {
    const oldest = map.keys().next()
    if (!oldest.done) map.delete(oldest.value)
  }
}

export function recordLights(stats: SeatStats, fen: string, lights: ReadonlyMap<string, TrafficLight>): void {
  const merged = new Map(stats.lights.get(fen))
  for (const [uci, light] of lights) merged.set(uci, light)
  remember(stats.lights, fen, merged)
}

export function recordBestMove(stats: SeatStats, fen: string, uci: string): void {
  remember(stats.best, fen, uci)
}

function recordMove(map: Map<string, Set<string>>, fen: string, uci: string): void {
  const moves = new Set(map.get(fen))
  moves.add(uci)
  remember(map, fen, moves)
}

export function recordAvoided(stats: SeatStats, fen: string, uci: string): void {
  recordMove(stats.avoided, fen, uci)
}

export function recordKept(stats: SeatStats, fen: string, uci: string): void {
  recordMove(stats.kept, fen, uci)
}

/**
 * The seat's moves of the game as it stands that it played anyway after a warning (a move taken
 * back with "Desfazer" no longer counts).
 */
export function warningsKept(history: readonly MoveRecord[], player: Color, stats: SeatStats): number {
  let count = 0
  for (const record of history) {
    if (record.color === player && stats.kept.get(record.fenBefore)?.has(record.uci)) count++
  }
  return count
}

/** Quality of a move the seat played, when its private records know it. */
export function playedMoveLight(stats: SeatStats, record: MoveRecord): TrafficLight | undefined {
  const light = stats.lights.get(record.fenBefore)?.get(record.uci)
  if (light) return light
  return stats.best.get(record.fenBefore) === record.uci ? 'good' : undefined
}

/**
 * The seat's played moves that still need a verdict: played in a position where its own mentor
 * found the best move (so a help that uses the engine was on), not that best move, and not judged
 * yet. Most recent first. Nothing is listed for a seat whose mentor never analysed a position.
 */
export function playedMovesToJudge(history: readonly MoveRecord[], player: Color, stats: SeatStats): MoveRecord[] {
  const pending: MoveRecord[] = []
  for (let i = history.length - 1; i >= 0; i--) {
    const record = history[i]
    if (record.color !== player) continue
    const best = stats.best.get(record.fenBefore)
    if (!best || best === record.uci || stats.lights.get(record.fenBefore)?.has(record.uci)) continue
    pending.push(record)
  }
  return pending
}

export type FactsOf = (record: MoveRecord) => MoveFacts

const defaultFactsOf: FactsOf = (record) => analyzeMove(record.fenBefore, record.uci)

/**
 * Facts of one seat's game. Only the game as it stands counts: moves taken back no longer
 * appear in `history`, and a mistake avoided counts only while its position is still on the
 * game's line (the position before one of the player's moves, or the current one) and the
 * player did not play that very move from there after all.
 */
export function lessonFacts(
  history: readonly MoveRecord[],
  currentFen: string,
  player: Color,
  stats: SeatStats,
  factsOf: FactsOf = defaultFactsOf,
): GameLessonFacts {
  const facts: GameLessonFacts = {
    player,
    movesPlayed: 0,
    analysedMoves: 0,
    goodMoves: 0,
    mistakesAvoided: 0,
    piecesLost: [],
    forks: [],
    developedPieces: 0,
  }
  const line = new Set<string>([currentFen])
  /** What the player actually played from each position of the line. */
  const played = new Map<string, string>()
  const developedFrom = new Set<Square>()
  history.forEach((record, index) => {
    if (record.color !== player) return
    line.add(record.fenBefore)
    played.set(record.fenBefore, record.uci)
    facts.movesPlayed++
    const light = playedMoveLight(stats, record)
    if (light) {
      facts.analysedMoves++
      if (light === 'good') facts.goodMoves++
    }
    const move = factsOf(record)
    if (move.castle && !facts.castled) facts.castled = { moveNumber: record.moveNumber, side: move.castle }
    // Each Knight or Bishop counts once, even if it goes home and comes out again.
    if (move.development) developedFrom.add(record.from)
    if (move.checkmate) facts.gaveMate = { moveNumber: record.moveNumber, san: record.san, piece: record.promotion ?? record.piece, to: record.to }
    if (move.fork) {
      facts.forks.push({
        moveNumber: record.moveNumber,
        san: record.san,
        attacker: move.fork.attacker.piece,
        to: record.to,
        targets: move.fork.targets.map((t) => t.piece),
      })
    }
    const reply = history[index + 1]
    // The opponent's checkmate right after this move: that is the story, not the piece it took.
    if (reply?.checkmate) {
      facts.mated = {
        moveNumber: reply.moveNumber,
        piece: reply.promotion ?? reply.piece,
        to: reply.to,
        after: { moved: record.promotion ?? record.piece, to: record.to },
      }
      return
    }
    // A piece the move left hanging, taken by the very next move, with a net loss over the two
    // moves (an even trade is no lesson), and not a move the engine judged good (a sound
    // sacrifice, e.g. for a mating attack, is not a piece "left hanging").
    const lost = reply?.capturedSquare ? move.hangingAfter.find((h) => h.square === reply.capturedSquare) : undefined
    if (lost && light !== 'good' && PIECE_VALUE[lost.piece] > move.materialGain) {
      facts.piecesLost.push({
        moveNumber: record.moveNumber,
        san: record.san,
        moved: record.promotion ?? record.piece,
        to: record.to,
        piece: lost.piece,
        square: lost.square,
      })
    }
  })
  facts.developedPieces = developedFrom.size
  for (const [fen, moves] of stats.avoided) {
    if (!line.has(fen)) continue
    for (const uci of moves) if (played.get(fen) !== uci) facts.mistakesAvoided++
  }
  return facts
}

const fallbackExplainer = new TemplateExplainer()

/** The private summary of one seat, with its lesson of the day worded by the explainer. */
export async function buildSummary(
  history: readonly MoveRecord[],
  currentFen: string,
  player: Color,
  stats: SeatStats,
  explainer: Explainer,
  factsOf?: FactsOf,
): Promise<PrivateSummary> {
  const facts = lessonFacts(history, currentFen, player, stats, factsOf)
  let lesson: MentorMessage
  try {
    lesson = explainer.lesson ? await explainer.lesson(facts) : fallbackExplainer.lessonNow(facts)
  } catch {
    lesson = fallbackExplainer.lessonNow(facts)
  }
  return {
    goodMoves: facts.goodMoves,
    analysedMoves: facts.analysedMoves,
    mistakesAvoided: facts.mistakesAvoided,
    lesson: lesson.text,
    movesPlayed: facts.movesPlayed,
    lessonTerms: lesson.terms,
    warningsUsed: stats.warningsOn,
    warningsKept: warningsKept(history, player, stats),
    analysisUsed: stats.analysisOn,
  }
}
