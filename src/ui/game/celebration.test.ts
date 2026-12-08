import { describe, expect, it } from 'vitest'
import type { GameResult } from '../../game/types'
import { celebratesWin, endOfGameSound } from './celebration'
import type { Perspective } from './gameText'

const mate = (winner: 'w' | 'b'): GameResult => ({ winner, reason: 'checkmate' })
const DRAWS: GameResult[] = [
  { winner: null, reason: 'stalemate' },
  { winner: null, reason: 'threefold-repetition' },
  { winner: null, reason: 'fifty-move-rule' },
  { winner: null, reason: 'insufficient-material' },
]
const HUMAN_WHITE: Perspective = { human: 'w', opponentName: 'Calmo' }
const HUMAN_BLACK: Perspective = { human: 'b', opponentName: 'Afiado' }

describe('celebration', () => {
  it('against the computer, celebrates only the human winning', () => {
    expect(celebratesWin(mate('w'), HUMAN_WHITE)).toBe(true)
    expect(celebratesWin(mate('b'), HUMAN_BLACK)).toBe(true)
    expect(celebratesWin(mate('b'), HUMAN_WHITE)).toBe(false)
    expect(celebratesWin(mate('w'), HUMAN_BLACK)).toBe(false)
    expect(endOfGameSound(mate('w'), HUMAN_WHITE)).toBe('win')
    expect(endOfGameSound(mate('b'), HUMAN_WHITE)).toBe('end')
  })

  it('between friends, celebrates the winner of a checkmate, whoever it is', () => {
    expect(celebratesWin(mate('w'), null)).toBe(true)
    expect(celebratesWin(mate('b'), null)).toBe(true)
    expect(endOfGameSound(mate('b'), null)).toBe('win')
  })

  it('never celebrates a draw: it ends with the calm sound', () => {
    for (const draw of DRAWS) {
      for (const perspective of [null, HUMAN_WHITE, HUMAN_BLACK]) {
        expect(celebratesWin(draw, perspective)).toBe(false)
        expect(endOfGameSound(draw, perspective)).toBe('end')
      }
    }
  })
})
