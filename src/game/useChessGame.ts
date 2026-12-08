/** React binding for ChessGame: keeps an immutable snapshot in state for rendering. */
import { useCallback, useState } from 'react'
import { ChessGame } from './chessGame'
import type { GameSnapshot, MoveInput, MoveRecord, Square } from './types'

export interface ChessGameApi {
  snapshot: GameSnapshot
  /** The underlying controller (read-only use: legal moves, FEN, cloning for analysis). */
  game: ChessGame
  move: (input: MoveInput) => MoveRecord | null
  moveFromNotation: (notation: string) => MoveRecord | null
  undo: (plies?: number) => MoveRecord[]
  reset: (fen?: string) => void
  legalTargets: (from: Square) => Square[]
  isPromotion: (from: Square, to: Square) => boolean
}

export function useChessGame(initialFen?: string): ChessGameApi {
  const [game] = useState(() => new ChessGame(initialFen))
  const [snapshot, setSnapshot] = useState<GameSnapshot>(() => game.snapshot())

  const refresh = useCallback(() => setSnapshot(game.snapshot()), [game])

  const move = useCallback(
    (input: MoveInput) => {
      const record = game.move(input)
      if (record) refresh()
      return record
    },
    [game, refresh],
  )

  const moveFromNotation = useCallback(
    (notation: string) => {
      const record = game.moveFromNotation(notation)
      if (record) refresh()
      return record
    },
    [game, refresh],
  )

  const undo = useCallback(
    (plies = 1) => {
      const undone = game.undo(plies)
      if (undone.length) refresh()
      return undone
    },
    [game, refresh],
  )

  const reset = useCallback(
    (fen?: string) => {
      game.reset(fen)
      refresh()
    },
    [game, refresh],
  )

  const legalTargets = useCallback((from: Square) => game.legalTargets(from), [game])
  const isPromotion = useCallback((from: Square, to: Square) => game.isPromotion(from, to), [game])

  return { snapshot, game, move, moveFromNotation, undo, reset, legalTargets, isPromotion }
}
