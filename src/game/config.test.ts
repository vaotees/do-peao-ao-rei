// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_COMPUTER_GAME,
  FRIEND_GAME,
  parseGameConfig,
  resolveHumanColor,
  sameGameConfig,
  serializeGameConfig,
  type GameConfig,
} from './config'

describe('parseGameConfig', () => {
  it('reads a game with a friend', () => {
    expect(parseGameConfig('contra=amigo')).toEqual({ opponent: 'friend' })
  })

  it('reads a game against the computer', () => {
    expect(parseGameConfig('contra=computador&nivel=calmo&cor=brancas')).toEqual({
      opponent: 'computer',
      personality: 'calmo',
      humanColor: 'w',
    })
    expect(parseGameConfig('contra=computador&nivel=afiado&cor=pretas')).toEqual({
      opponent: 'computer',
      personality: 'afiado',
      humanColor: 'b',
    })
    expect(parseGameConfig('contra=computador&nivel=equilibrado&cor=sortear')).toEqual({
      opponent: 'computer',
      personality: 'equilibrado',
      humanColor: 'random',
    })
  })

  it('falls back to a friend game when "contra" is missing or unknown (stage 1 behavior)', () => {
    expect(parseGameConfig('')).toEqual(FRIEND_GAME)
    expect(parseGameConfig('nivel=afiado&cor=pretas')).toEqual(FRIEND_GAME)
    expect(parseGameConfig('contra=robo')).toEqual(FRIEND_GAME)
    expect(parseGameConfig('contra=')).toEqual(FRIEND_GAME)
  })

  it('gives a computer game the setup defaults for a missing or unknown level or color', () => {
    expect(parseGameConfig('contra=computador')).toEqual(DEFAULT_COMPUTER_GAME)
    expect(parseGameConfig('contra=computador&nivel=mestre&cor=verdes')).toEqual(DEFAULT_COMPUTER_GAME)
    expect(parseGameConfig('contra=computador&cor=pretas')).toEqual({ ...DEFAULT_COMPUTER_GAME, humanColor: 'b' })
  })

  it('ignores case, accents, spaces, a leading "?" and unrelated keys', () => {
    expect(parseGameConfig('?Contra=Computador&N%C3%ADvel=AFIADO&cor=%20Pretas%20&x=1')).toEqual({
      opponent: 'computer',
      personality: 'afiado',
      humanColor: 'b',
    })
  })

  it('accepts URLSearchParams and keeps the first value of a repeated key', () => {
    const params = new URLSearchParams('contra=computador&nivel=equilibrado&nivel=afiado')
    expect(parseGameConfig(params)).toMatchObject({ personality: 'equilibrado' })
  })
})

describe('serializeGameConfig', () => {
  it('writes the route query', () => {
    expect(serializeGameConfig(FRIEND_GAME)).toBe('contra=amigo')
    expect(serializeGameConfig({ opponent: 'computer', personality: 'calmo', humanColor: 'w' })).toBe(
      'contra=computador&nivel=calmo&cor=brancas',
    )
    expect(serializeGameConfig({ opponent: 'computer', personality: 'afiado', humanColor: 'random' })).toBe(
      'contra=computador&nivel=afiado&cor=sortear',
    )
  })

  it('round-trips every configuration', () => {
    const configs: GameConfig[] = [FRIEND_GAME]
    for (const personality of ['calmo', 'equilibrado', 'afiado'] as const) {
      for (const humanColor of ['w', 'b', 'random'] as const) configs.push({ opponent: 'computer', personality, humanColor })
    }
    for (const config of configs) expect(parseGameConfig(serializeGameConfig(config))).toEqual(config)
  })

  it('compares configurations', () => {
    expect(sameGameConfig(FRIEND_GAME, { opponent: 'friend' })).toBe(true)
    expect(sameGameConfig(DEFAULT_COMPUTER_GAME, { ...DEFAULT_COMPUTER_GAME })).toBe(true)
    expect(sameGameConfig(DEFAULT_COMPUTER_GAME, { ...DEFAULT_COMPUTER_GAME, humanColor: 'random' })).toBe(false)
    expect(sameGameConfig(DEFAULT_COMPUTER_GAME, FRIEND_GAME)).toBe(false)
  })
})

describe('resolveHumanColor', () => {
  it('is null with a friend (both colors play on this device)', () => {
    expect(resolveHumanColor(FRIEND_GAME)).toBeNull()
  })

  it('keeps a chosen color', () => {
    expect(resolveHumanColor({ ...DEFAULT_COMPUTER_GAME, humanColor: 'b' }, () => 0)).toBe('b')
    expect(resolveHumanColor({ ...DEFAULT_COMPUTER_GAME, humanColor: 'w' }, () => 0.99)).toBe('w')
  })

  it('draws "Sortear" every time it is called', () => {
    const random = { ...DEFAULT_COMPUTER_GAME, humanColor: 'random' as const }
    expect(resolveHumanColor(random, () => 0.2)).toBe('w')
    expect(resolveHumanColor(random, () => 0.7)).toBe('b')
  })
})
