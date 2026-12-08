// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ChessGame } from './chessGame'
import type { MoveRecord } from './types'
import { undoPlies } from './undo'

function historyOf(...moves: string[]): readonly MoveRecord[] {
  const game = new ChessGame()
  for (const move of moves) if (!game.moveFromNotation(move)) throw new Error(`illegal ${move}`)
  return game.history()
}

describe('undoPlies', () => {
  it('takes back one half-move between two friends', () => {
    expect(undoPlies([], null)).toBe(0)
    expect(undoPlies(historyOf('e4'), null)).toBe(1)
    expect(undoPlies(historyOf('e4', 'e5'), null)).toBe(1)
  })

  it('takes back the human move and the computer reply (human as White)', () => {
    expect(undoPlies([], 'w')).toBe(0)
    // The computer is still thinking: only the human's move.
    expect(undoPlies(historyOf('e4'), 'w')).toBe(1)
    // The computer replied: both moves.
    expect(undoPlies(historyOf('e4', 'e5'), 'w')).toBe(2)
    expect(undoPlies(historyOf('e4', 'e5', 'Nf3'), 'w')).toBe(1)
  })

  it('does nothing until the human (as Black) has moved', () => {
    expect(undoPlies([], 'b')).toBe(0)
    // The computer opened as White.
    expect(undoPlies(historyOf('e4'), 'b')).toBe(0)
    expect(undoPlies(historyOf('e4', 'e5'), 'b')).toBe(1)
    expect(undoPlies(historyOf('e4', 'e5', 'Nf3'), 'b')).toBe(2)
  })

  it("takes back only the human's move when it ended the game", () => {
    // The human (Black) mates: Fool's mate.
    expect(undoPlies(historyOf('f3', 'e5', 'g4', 'Qh4#'), 'b')).toBe(1)
    // The computer (Black) mates: back to before the human's last move.
    expect(undoPlies(historyOf('f3', 'e5', 'g4', 'Qh4#'), 'w')).toBe(2)
  })
})
