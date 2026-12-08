import { describe, expect, it } from 'vitest'
import { DEFAULT_COMPUTER_GAME, FRIEND_GAME, type GameConfig } from '../game/config'
import { playRouteAction } from './useGameHost'

const AFIADO: GameConfig = { opponent: 'computer', personality: 'afiado', humanColor: 'b' }

describe('playRouteAction: which game "#/jogar?…" shows', () => {
  it('starts the game of the URL when there is none yet (a direct link, a reload)', () => {
    expect(playRouteAction(null, FRIEND_GAME, true, false)).toBe('create')
    expect(playRouteAction(null, AFIADO, false, false)).toBe('create')
  })

  it('keeps the game when the URL describes it, wherever the player comes from', () => {
    for (const fromAnotherScreen of [true, false]) {
      for (const inProgress of [true, false]) {
        expect(playRouteAction(AFIADO, { ...AFIADO }, fromAnotherScreen, inProgress)).toBe('keep')
      }
    }
  })

  it('never replaces a game in progress when coming back from another screen: the URL is put right', () => {
    expect(playRouteAction(AFIADO, FRIEND_GAME, true, true)).toBe('correct-url')
  })

  it('follows another configuration when nothing is in progress, or when the URL changed on the game screen', () => {
    expect(playRouteAction(AFIADO, FRIEND_GAME, true, false)).toBe('follow')
    expect(playRouteAction(DEFAULT_COMPUTER_GAME, AFIADO, false, true)).toBe('follow')
    expect(playRouteAction(FRIEND_GAME, DEFAULT_COMPUTER_GAME, false, false)).toBe('follow')
  })
})
