/** Pure parsers for the UCI protocol lines Stockfish prints. */
import type { Score } from './types'

export interface InfoLine {
  depth: number
  multipv: number
  score: Score
  bound: 'lower' | 'upper' | null
  pv: string[]
}

/** Parses "info depth 12 ... multipv 1 score cp 31 ... pv e2e4 c7c5". Returns null for lines without a score. */
export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith('info ')) return null
  const tokens = line.trim().split(/\s+/)
  let depth: number | undefined
  let multipv = 1
  let score: Score | undefined
  let bound: InfoLine['bound'] = null
  let pv: string[] = []
  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === 'string') return null
    if (token === 'depth') depth = Number(tokens[++i])
    else if (token === 'multipv') multipv = Number(tokens[++i])
    else if (token === 'score') {
      const kind = tokens[++i]
      const value = Number(tokens[++i])
      if (kind === 'cp') score = { kind: 'cp', value }
      else if (kind === 'mate') score = { kind: 'mate', moves: value }
      const next = tokens[i + 1]
      if (next === 'lowerbound' || next === 'upperbound') {
        bound = next === 'lowerbound' ? 'lower' : 'upper'
        i++
      }
    } else if (token === 'pv') {
      pv = tokens.slice(i + 1)
      break
    }
  }
  if (depth === undefined || Number.isNaN(depth) || !score || Number.isNaN(score.kind === 'cp' ? score.value : score.moves)) {
    return null
  }
  return { depth, multipv, score, bound, pv }
}

/** Parses "bestmove e2e4 ponder c7c5" / "bestmove (none)". Returns undefined for other lines. */
export function parseBestMove(line: string): { move: string | null; ponder: string | null } | undefined {
  if (!line.startsWith('bestmove')) return undefined
  const tokens = line.trim().split(/\s+/)
  const move = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null
  const ponderIndex = tokens.indexOf('ponder')
  const ponder = ponderIndex > 0 ? (tokens[ponderIndex + 1] ?? null) : null
  return { move, ponder }
}
