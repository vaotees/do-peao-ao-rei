/**
 * Promotion choice: Dama, Torre, Bispo or Cavalo in the mover's color, with their point values.
 * Keyboard: arrows move between pieces, Enter/Space chooses, Esc (or "Cancelar") cancels.
 */
import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { PIECE_NAME_PT, PIECE_VALUE } from '../../game/pieceInfo'
import type { Color } from '../../game/types'
import { Dialog } from '../components/Dialog'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { pointsPt } from './gameText'
import { PROMOTION_PIECES, type PromotionPiece } from './useMoveSelection'
import './PromotionPicker.css'

export interface PromotionPickerProps {
  open: boolean
  /** Color of the pawn being promoted. */
  color: Color
  onChoose: (piece: PromotionPiece) => void
  onCancel: () => void
  /** Where the focus goes when it closes (default: the element focused before it opened). */
  finalFocusRef?: RefObject<HTMLElement | null>
}

const NEXT_KEYS = new Set(['ArrowRight', 'ArrowDown'])
const PREVIOUS_KEYS = new Set(['ArrowLeft', 'ArrowUp'])

export function PromotionPicker({ open, color, onChoose, onCancel, finalFocusRef }: PromotionPickerProps) {
  const firstChoiceRef = useRef<HTMLButtonElement>(null)
  // Keep the last color while the closing animation plays (the turn changes right after the move).
  const [shownColor, setShownColor] = useState(color)
  if (open && color !== shownColor) setShownColor(color)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    let next = -1
    if (NEXT_KEYS.has(event.key)) next = (index + 1) % buttons.length
    else if (PREVIOUS_KEYS.has(event.key)) next = (index - 1 + buttons.length) % buttons.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = buttons.length - 1
    if (next < 0) return
    event.preventDefault()
    buttons[next]?.focus()
  }

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      className="promotion"
      title="Seu Peão chegou ao outro lado!"
      // Facts only (names and points): advice belongs to the mentor, which each player may turn off.
      description="Escolha a peça que ele vai virar."
      initialFocusRef={firstChoiceRef}
      finalFocusRef={finalFocusRef}
      actions={
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancelar
        </button>
      }
    >
      <div className="promotion-choices" role="group" aria-label="Peças para escolher" onKeyDown={onKeyDown}>
        {PROMOTION_PIECES.map((piece, index) => (
          <button
            key={piece}
            ref={index === 0 ? firstChoiceRef : undefined}
            type="button"
            className="promotion-choice"
            onClick={() => onChoose(piece)}
          >
            <span className="promotion-glyph">
              <PieceGlyph type={piece} color={shownColor} />
            </span>
            <span className="promotion-name">{PIECE_NAME_PT[piece]}</span>{' '}
            <span className="promotion-value">{pointsPt(PIECE_VALUE[piece])}</span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}
