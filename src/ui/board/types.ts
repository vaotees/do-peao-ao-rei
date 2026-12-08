/**
 * Contract of the board renderer. BoardView is purely presentational and swappable
 * (a future 3D view must accept the same props): it knows nothing about chess rules,
 * it renders what it receives and reports the user's intents.
 */
import type { BoardPiece, Color, Square } from '../../game/types'

/** Traffic-light halo on a destination square (mentor "semáforo"). */
export type HaloKind = 'good' | 'ok' | 'bad' | 'pending'

/** Radar ring on a piece: my piece in danger, or an enemy piece I can win. */
export type RingKind = 'danger' | 'opportunity'

export interface BoardArrow {
  from: Square
  to: Square
  kind: 'hint'
}

/** Private mentor layers. Only ever filled for the player whose turn it is. */
export interface BoardOverlays {
  halos?: Partial<Record<Square, HaloKind>>
  rings?: Partial<Record<Square, RingKind>>
  arrows?: readonly BoardArrow[]
}

export interface BoardViewProps {
  pieces: readonly BoardPiece[]
  /** Color shown at the bottom. */
  orientation: Color
  selectedSquare: Square | null
  /** Destinations of the selected piece (rendered as dots, or rings on captures). */
  legalTargets: readonly Square[]
  lastMove: { from: Square; to: Square } | null
  /** Square of the king in check (triggers the red "check wave"). */
  checkSquare: Square | null
  /**
   * The game just ended in checkmate (the parent knows the rules): the last move lands in slow
   * motion and the wave on `checkSquare` is stronger and longer (finale.ts). Nothing of it with
   * prefers-reduced-motion.
   */
  checkmate?: boolean
  /** Color whose pieces the user may pick up now; null = board is read-only. */
  movableColor: Color | null
  overlays?: BoardOverlays
  /**
   * Click, tap, Enter or Space on a square. Escape reports the selected square again, so the
   * parent drops the selection as it does for a second click on the selected piece.
   */
  onSquareActivate: (square: Square) => void
  /** A completed drag-and-drop from → to. */
  onDragMove: (from: Square, to: Square) => void
  /** Accessible name of the board grid. */
  label?: string
  /**
   * Changing this value (for example at each new game) forgets the square the keyboard was on,
   * so the board's entry point goes back to the selected square or the bottom-left corner.
   */
  focusResetKey?: string | number
  className?: string
}
