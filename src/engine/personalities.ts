/**
 * The computer's three personalities. Skill Level only affects the OPPONENT engine:
 * the private analysis (traffic light, hint, thermometer) always runs at full strength.
 */
import type { Engine } from './types'

export type PersonalityId = 'calmo' | 'equilibrado' | 'afiado'

export interface Personality {
  id: PersonalityId
  name: string
  /** One friendly line for the setup cards. */
  tagline: string
  /** Stockfish "Skill Level" (0..20). */
  skillLevel: number
  depth: number
  /** Hard cap on thinking time, so the interface never waits long. */
  movetimeMs: number
  /** Chance (0..1) of choosing at random among the top `randomTopN` moves. */
  randomChance: number
  randomTopN: number
  /** Minimum perceived thinking time, so replies don't feel instantaneous. */
  minThinkMs: number
}

export const PERSONALITIES: Record<PersonalityId, Personality> = {
  calmo: {
    id: 'calmo',
    name: 'Calmo',
    tagline: 'Joga sem pressa e às vezes se distrai. Ótimo para começar.',
    skillLevel: 0,
    depth: 3,
    movetimeMs: 150,
    randomChance: 0.35,
    randomTopN: 5,
    minThinkMs: 700,
  },
  equilibrado: {
    id: 'equilibrado',
    name: 'Equilibrado',
    tagline: 'Um adversário justo para quem já conhece os movimentos.',
    skillLevel: 5,
    depth: 8,
    movetimeMs: 400,
    randomChance: 0,
    randomTopN: 1,
    minThinkMs: 600,
  },
  afiado: {
    id: 'afiado',
    name: 'Afiado',
    tagline: 'Pensa mais e aproveita cada descuido. Para quando quiser um desafio.',
    skillLevel: 12,
    depth: 14,
    movetimeMs: 900,
    randomChance: 0,
    randomTopN: 1,
    minThinkMs: 500,
  },
}

export const PERSONALITY_ORDER: readonly PersonalityId[] = ['calmo', 'equilibrado', 'afiado']

export interface ChooseMoveOptions {
  /** Injectable random source (tests). */
  random?: () => number
  signal?: AbortSignal
}

/** Asks the opponent engine for a move in `fen` (UCI), following the personality. */
export async function chooseComputerMove(
  engine: Engine,
  fen: string,
  personality: Personality,
  options: ChooseMoveOptions = {},
): Promise<string | null> {
  const random = options.random ?? Math.random
  const wander = personality.randomChance > 0 && personality.randomTopN > 1 && random() < personality.randomChance
  const result = await engine.search(fen, {
    depth: personality.depth,
    movetimeMs: personality.movetimeMs,
    skillLevel: personality.skillLevel,
    multiPv: wander ? personality.randomTopN : 1,
    signal: options.signal,
  })
  if (wander) {
    const candidates = result.lines
      .slice(0, personality.randomTopN)
      .map((line) => line.pv[0])
      .filter((move): move is string => Boolean(move))
    if (candidates.length > 0) return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))]
  }
  return result.bestMove ?? null
}
