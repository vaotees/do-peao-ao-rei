/**
 * How many half-moves "Desfazer" takes back.
 * - Two friends on the same device: one half-move (the last move, whoever played it).
 * - Against the computer: back to the human's turn, taking back the human's last move and
 *   everything played after it. That is 2 plies after the computer replied, and 1 ply while the
 *   computer is still thinking or when the human's own move ended the game. 0 (nothing to undo)
 *   while the human has not moved yet, e.g. when the computer opened as White.
 */
import type { Color, MoveRecord } from './types'

export function undoPlies(history: readonly MoveRecord[], humanColor: Color | null): number {
  if (humanColor === null) return history.length > 0 ? 1 : 0
  for (let index = history.length - 1; index >= 0; index--) {
    if (history[index].color === humanColor) return history.length - index
  }
  return 0
}
