/**
 * Selection controller for the board: turns clicks, taps, keyboard activations and drags into
 * moves. It knows the rules only through the game API (chess.js underneath) and keeps no
 * position of its own: any new snapshot (a move, an undo, a new game) resets the selection.
 *
 * Extension points for the next stages:
 * - `playerColors`: colors the people on this device may move (stage 2: only the human's color).
 * - `disabled`: freezes input (computer thinking, curtain between turns).
 * - `beforeMove`: intercepts a move right before it is played (stage 3: the mentor's warning).
 *   Return true to play it, false to cancel it (the piece stays selected so the player can pick
 *   another move), or a Promise: input is locked meanwhile and `pendingMove` tells the screen
 *   which move is waiting for an answer. A rejected promise or a throwing handler lets the move
 *   through: the mentor advises, it never blocks the game.
 * - `onMove`: called after a move was played (sounds, narration, the computer's reply).
 */
import { useLayoutEffect, useRef, useState } from 'react'
import type { ChessGameApi } from '../../game/useChessGame'
import type { Color, GameSnapshot, MoveInput, MoveRecord, Square } from '../../game/types'

export type PromotionPiece = NonNullable<MoveInput['promotion']>

/** Promotion choices, strongest first. */
export const PROMOTION_PIECES: readonly PromotionPiece[] = ['q', 'r', 'b', 'n']

export interface PendingPromotion {
  from: Square
  to: Square
  /** Color of the pawn being promoted. */
  color: Color
}

export type BeforeMoveHandler = (input: MoveInput) => boolean | Promise<boolean>

export interface MoveSelectionOptions {
  /** Colors the people on this device may move. Default: both (2 players on the same device). */
  playerColors?: readonly Color[]
  /** Freezes all input (no selection, no moves). */
  disabled?: boolean
  /** Last word before a move is played (see the module comment). */
  beforeMove?: BeforeMoveHandler
  /** Called after a move was played. */
  onMove?: (record: MoveRecord) => void
}

export interface MoveSelection {
  selectedSquare: Square | null
  /** Destinations of the selected piece (empty while input is locked). */
  legalTargets: readonly Square[]
  /** Color whose pieces may be picked up now; null = board is read-only. */
  movableColor: Color | null
  /** A pawn move waiting for the promotion piece (the picker is open). */
  pendingPromotion: PendingPromotion | null
  /** A move waiting for an async `beforeMove` answer. */
  pendingMove: MoveInput | null
  onSquareActivate: (square: Square) => void
  onDragMove: (from: Square, to: Square) => void
  choosePromotion: (piece: PromotionPiece) => void
  cancelPromotion: () => void
  /** Drops the selection, an open promotion choice and any move waiting for `beforeMove`. */
  clearSelection: () => void
}

/**
 * The part of the game API the controller needs (easy to wrap, e.g. vs the computer).
 * `game` is optional: when present, async answers are also checked against the live position.
 */
export type MoveSelectionGame = Pick<ChessGameApi, 'snapshot' | 'move' | 'legalTargets' | 'isPromotion'> &
  Partial<Pick<ChessGameApi, 'game'>>

const BOTH_COLORS: readonly Color[] = ['w', 'b']
const NO_TARGETS: readonly Square[] = []

interface SelectionState {
  /** Position this state belongs to; a different snapshot means "nothing selected". */
  snapshot: GameSnapshot
  selected: Square | null
  targets: readonly Square[]
  promotion: PendingPromotion | null
  pending: MoveInput | null
}

function idle(snapshot: GameSnapshot): SelectionState {
  return { snapshot, selected: null, targets: NO_TARGETS, promotion: null, pending: null }
}

function pieceAt(snapshot: GameSnapshot, square: Square) {
  return snapshot.pieces.find((piece) => piece.square === square)
}

export function useMoveSelection(api: MoveSelectionGame, options: MoveSelectionOptions = {}): MoveSelection {
  const { snapshot } = api
  const { playerColors = BOTH_COLORS, disabled = false } = options

  const [stored, setStored] = useState<SelectionState>(() => idle(snapshot))
  const state = stored.snapshot === snapshot ? stored : idle(snapshot)

  // Async beforeMove answers are matched against the latest render and request.
  const requestId = useRef(0)
  const latest = useRef({ api, options })
  useLayoutEffect(() => {
    latest.current = { api, options }
  })

  const gameOver = snapshot.result !== null
  const locked = disabled || gameOver || state.promotion !== null || state.pending !== null
  const movableColor = !locked && playerColors.includes(snapshot.turn) ? snapshot.turn : null

  function select(square: Square) {
    setStored({ snapshot, selected: square, targets: api.legalTargets(square), promotion: null, pending: null })
  }

  function clear() {
    setStored(idle(snapshot))
  }

  function play(current: MoveSelectionGame, input: MoveInput, onMove?: (record: MoveRecord) => void) {
    const record = current.move(input)
    // On success the snapshot changes and the selection resets by itself; on failure, clear it.
    setStored(idle(current.snapshot))
    if (record) onMove?.(record)
  }

  function keepPieceSelected(current: MoveSelectionGame, from: Square) {
    setStored({
      snapshot: current.snapshot,
      selected: from,
      targets: current.legalTargets(from),
      promotion: null,
      pending: null,
    })
  }

  function commit(input: MoveInput) {
    const { beforeMove, onMove } = options
    if (!beforeMove) {
      play(api, input, onMove)
      return
    }
    let verdict: boolean | Promise<boolean>
    try {
      verdict = beforeMove(input)
    } catch {
      verdict = true
    }
    if (typeof verdict === 'boolean') {
      if (verdict) play(api, input, onMove)
      else keepPieceSelected(api, input.from)
      return
    }

    const id = ++requestId.current
    const startSnapshot = snapshot
    setStored({ snapshot, selected: input.from, targets: NO_TARGETS, promotion: null, pending: input })
    Promise.resolve(verdict)
      .then(
        (answer) => answer !== false,
        () => true,
      )
      .then((approved) => {
        if (requestId.current !== id) return
        const now = latest.current
        // The position changed meanwhile (undo, new game...): the answer no longer applies.
        if (now.api.snapshot !== startSnapshot) return
        if (now.api.game && now.api.game.fen() !== startSnapshot.fen) return
        if (approved) play(now.api, input, now.options.onMove)
        else keepPieceSelected(now.api, input.from)
      })
  }

  function attempt(from: Square, to: Square) {
    if (api.isPromotion(from, to)) {
      setStored({ snapshot, selected: from, targets: NO_TARGETS, promotion: { from, to, color: snapshot.turn }, pending: null })
      return
    }
    commit({ from, to })
  }

  function onSquareActivate(square: Square) {
    if (movableColor === null) {
      if (state.selected !== null && state.promotion === null && state.pending === null) clear()
      return
    }
    const piece = pieceAt(snapshot, square)
    const isOwnPiece = piece !== undefined && piece.color === movableColor
    if (state.selected === null) {
      if (isOwnPiece) select(square)
      return
    }
    if (square === state.selected) clear()
    else if (state.targets.includes(square)) attempt(state.selected, square)
    else if (isOwnPiece) select(square)
    else clear()
  }

  function onDragMove(from: Square, to: Square) {
    if (movableColor === null) return
    const piece = pieceAt(snapshot, from)
    if (!piece || piece.color !== movableColor) clear()
    else if (from === to) select(from)
    else if (api.legalTargets(from).includes(to)) attempt(from, to)
    else clear()
  }

  function choosePromotion(piece: PromotionPiece) {
    const promotion = state.promotion
    if (!promotion) return
    commit({ from: promotion.from, to: promotion.to, promotion: piece })
  }

  function cancelPromotion() {
    if (state.promotion) keepPieceSelected(api, state.promotion.from)
  }

  function clearSelection() {
    requestId.current++
    clear()
  }

  return {
    selectedSquare: disabled || gameOver ? null : state.selected,
    legalTargets: movableColor !== null && state.selected !== null ? state.targets : NO_TARGETS,
    movableColor,
    pendingPromotion: state.promotion,
    pendingMove: state.pending,
    onSquareActivate,
    onDragMove,
    choosePromotion,
    cancelPromotion,
    clearSelection,
  }
}
