/**
 * The "semáforo": classifies candidate moves by comparing the engine score of each move with
 * the best score available in the position (all scores from the mover's point of view).
 *   red   (bad):  score <= best - 200 cp, or the move allows a forced mate that was avoidable
 *   green (good): score >= best - 50 cp
 *   amber (ok):   everything in between
 * When every move loses to a forced mate, no move is green: the ones that keep the longest
 * defence are amber and those that speed up the mate are red.
 */
import { isMatedScore, scoreToCp } from '../engine/score'
import type { PvLine, Score } from '../engine/types'

export type TrafficLight = 'good' | 'ok' | 'bad'

export const RED_LOSS_CP = 200
export const GREEN_LOSS_CP = 50

/** Decisive scores (mates) are compressed so they compare sensibly with large material scores. */
const DECISIVE = 10_000

function comparable(score: Score): number {
  if (score.kind === 'mate') {
    if (score.moves > 0) return DECISIVE - score.moves
    return -DECISIVE - score.moves // mate -3 -> -9997, mate 0 -> -10000
  }
  return Math.max(-(DECISIVE - 1000), Math.min(DECISIVE - 1000, score.value))
}

export function classifyMove(moveScore: Score, bestScore: Score): TrafficLight {
  const bestIsLost = isMatedScore(bestScore)
  if (isMatedScore(moveScore)) {
    if (!bestIsLost) return 'bad'
    // Lost anyway: only punish moves that make the mate come sooner.
    const bestMoves = bestScore.kind === 'mate' ? bestScore.moves : 0
    const moveMoves = moveScore.kind === 'mate' ? moveScore.moves : 0
    return moveMoves > bestMoves ? 'bad' : 'ok'
  }
  const loss = comparable(bestScore) - comparable(moveScore)
  if (loss <= GREEN_LOSS_CP) return 'good'
  if (loss >= RED_LOSS_CP) return 'bad'
  return 'ok'
}

/**
 * Classifies every analysed root move. `bestScore` is the cached best score of the position
 * (from the start-of-turn analysis); the best among `lines` is also considered, so a deeper
 * or shallower search never makes every move look bad.
 */
export function classifyLines(lines: readonly PvLine[], bestScore: Score | null): Map<string, TrafficLight> {
  const result = new Map<string, TrafficLight>()
  if (lines.length === 0) return result
  let best = bestScore ?? lines[0].score
  for (const line of lines) if (scoreToCp(line.score) > scoreToCp(best)) best = line.score
  for (const line of lines) {
    const move = line.pv[0]
    if (move) result.set(move, classifyMove(line.score, best))
  }
  return result
}
