/**
 * Game configuration: who the person on this device plays against. It lives in the query of
 * the hash route, so reloading the page keeps it (the position itself is not kept):
 *   #/jogar?contra=amigo
 *   #/jogar?contra=computador&nivel=calmo&cor=brancas      (cor: brancas | pretas | sortear)
 *
 * Parsing never fails. A missing or unknown "contra" means two friends on the same device
 * (stage 1's game). "contra=computador" with a missing or unknown "nivel" or "cor" falls back
 * to the setup's preselection (Calmo, Brancas). Keys and values ignore case and accents.
 *
 * "Sortear" stays in the configuration ('random'): the color is drawn when each game starts
 * (resolveHumanColor), so "Jogar de novo" draws again.
 */
import { PERSONALITY_ORDER, type PersonalityId } from '../engine/personalities'
import type { Color } from './types'

/** The human's color as chosen on the setup screen: Brancas, Pretas or Sortear ('random'). */
export type ColorChoice = Color | 'random'

export interface FriendGameConfig {
  opponent: 'friend'
}

export interface ComputerGameConfig {
  opponent: 'computer'
  personality: PersonalityId
  /** The human's color; 'random' ("Sortear") is drawn again at every new game. */
  humanColor: ColorChoice
}

export type GameConfig = FriendGameConfig | ComputerGameConfig

export const FRIEND_GAME: FriendGameConfig = Object.freeze({ opponent: 'friend' })

/** What the setup preselects for a computer game: Calmo, playing White. */
export const DEFAULT_COMPUTER_GAME: ComputerGameConfig = Object.freeze({
  opponent: 'computer',
  personality: 'calmo',
  humanColor: 'w',
})

/** Query keys and values (Portuguese, as people may type them). */
const KEY = { opponent: 'contra', personality: 'nivel', color: 'cor' } as const
const OPPONENT_VALUE = { friend: 'amigo', computer: 'computador' } as const
const COLOR_VALUE: Record<ColorChoice, string> = { w: 'brancas', b: 'pretas', random: 'sortear' }

/** Lower case, trimmed, without accents ("Nível" → "nivel"). */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

function readParams(query: string | URLSearchParams): Map<string, string> {
  const params = typeof query === 'string' ? new URLSearchParams(query.replace(/^[#?]+/, '')) : query
  const values = new Map<string, string>()
  for (const [key, value] of params) {
    const folded = fold(key)
    if (!values.has(folded)) values.set(folded, fold(value))
  }
  return values
}

function isPersonalityId(value: string | undefined): value is PersonalityId {
  return value !== undefined && (PERSONALITY_ORDER as readonly string[]).includes(value)
}

function colorFrom(value: string | undefined): ColorChoice | null {
  const entry = (Object.entries(COLOR_VALUE) as [ColorChoice, string][]).find(([, text]) => text === value)
  return entry ? entry[0] : null
}

/** Reads a configuration from a route query ("contra=computador&nivel=afiado&cor=pretas"). */
export function parseGameConfig(query: string | URLSearchParams): GameConfig {
  const params = readParams(query)
  if (params.get(KEY.opponent) !== OPPONENT_VALUE.computer) return FRIEND_GAME
  const personality = params.get(KEY.personality)
  return {
    opponent: 'computer',
    personality: isPersonalityId(personality) ? personality : DEFAULT_COMPUTER_GAME.personality,
    humanColor: colorFrom(params.get(KEY.color)) ?? DEFAULT_COMPUTER_GAME.humanColor,
  }
}

/** The route query of a configuration, always in the same order (so it can be compared). */
export function serializeGameConfig(config: GameConfig): string {
  const params = new URLSearchParams()
  if (config.opponent === 'friend') {
    params.set(KEY.opponent, OPPONENT_VALUE.friend)
  } else {
    params.set(KEY.opponent, OPPONENT_VALUE.computer)
    params.set(KEY.personality, config.personality)
    params.set(KEY.color, COLOR_VALUE[config.humanColor])
  }
  return params.toString()
}

export function sameGameConfig(a: GameConfig, b: GameConfig): boolean {
  return serializeGameConfig(a) === serializeGameConfig(b)
}

/**
 * The human's color for a new game against the computer ("Sortear" draws it now), or null for
 * two friends on the same device (both colors are played here).
 */
export function resolveHumanColor(config: GameConfig, random: () => number = Math.random): Color | null {
  if (config.opponent !== 'computer') return null
  if (config.humanColor !== 'random') return config.humanColor
  return random() < 0.5 ? 'w' : 'b'
}
