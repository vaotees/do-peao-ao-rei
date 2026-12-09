/**
 * Hot-seat handover curtain: "Vez das Pretas — toque para continuar". A full-screen, fully
 * opaque cover (z-index --z-curtain; soft ambient lights, no see-through) so nothing of the board
 * or of anyone's help can be read behind it; the page behind is inert. Focus moves onto it and screen readers hear
 * "Vez das Pretas". A click, a tap, Enter or Space anywhere lifts it; Esc does not (the cover
 * protects privacy, so only a deliberate gesture lifts it).
 *
 * The first moments after it appears are ignored (`armDelayMs`), so a quick double tap of the
 * player who just moved cannot lift it and show them the next player's help.
 * Show the next player's help only after `onContinue`.
 *
 * The same cover hands the device over for other private moments: `title`, `verb` and `note`
 * change its words ("Resumo das Pretas", "Toque para ver"), never its look.
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { Color } from '../../game/types'
import { ModalLayer } from '../components/ModalLayer'
import { useMediaQuery } from '../components/useMediaQuery'
import { PieceGlyph } from '../pieces/PieceGlyph'
import './Curtain.css'

export interface CurtainProps {
  open: boolean
  /** The side whose turn it is now. */
  turn: Color
  onContinue: () => void
  /** Taps and keys are ignored for this long after opening (ms). */
  armDelayMs?: number
  /** Focus target after the curtain lifts (default: what had focus before). */
  finalFocusRef?: RefObject<HTMLElement | null>
  /** Big title (default: "Vez das Brancas" / "Vez das Pretas", from `turn`). */
  title?: string
  /** What a tap does, in "Toque para …" (default: "continuar"). */
  verb?: string
  /** Small line at the bottom (default: the help of each player stays hidden). */
  note?: string
}

const DEFAULT_ARM_DELAY_MS = 450
const DEFAULT_NOTE = 'As ajudas de cada jogador ficam escondidas.'

export function Curtain({
  open,
  turn,
  onContinue,
  armDelayMs = DEFAULT_ARM_DELAY_MS,
  finalFocusRef,
  title,
  verb = 'continuar',
  note = DEFAULT_NOTE,
}: CurtainProps) {
  const titleId = useId()
  const hintId = useId()
  const noteId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const coarsePointer = useMediaQuery('(pointer: coarse)')
  // Keep the side (and the words) on screen while the curtain fades out.
  const [shownTurn, setShownTurn] = useState(turn)
  if (open && turn !== shownTurn) setShownTurn(turn)
  const [shownTitle, setShownTitle] = useState(title)
  if (open && title !== shownTitle) setShownTitle(title)

  // One "continue" per opening, armed a moment after it opens (set before the first paint).
  const openedAt = useRef(0)
  const lifted = useRef(false)
  useLayoutEffect(() => {
    if (!open) return
    openedAt.current = Date.now()
    lifted.current = false
  }, [open])

  function lift() {
    if (!open || lifted.current || Date.now() - openedAt.current < armDelayMs) return
    lifted.current = true
    onContinue()
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    // Handled here, with the native click suppressed, so each key press counts once.
    event.preventDefault()
    if (!event.repeat) lift()
  }

  const hint = coarsePointer ? `Toque para ${verb}` : `Clique ou aperte Enter para ${verb}`
  return (
    <ModalLayer
      open={open}
      onClose={lift}
      placement="center"
      labelledBy={titleId}
      describedBy={`${hintId} ${noteId}`}
      dismissible={false}
      initialFocusRef={buttonRef}
      finalFocusRef={finalFocusRef}
      panelClassName="curtain"
    >
      <button
        ref={buttonRef}
        type="button"
        className="curtain-button"
        data-turn={shownTurn}
        aria-labelledby={titleId}
        aria-describedby={`${hintId} ${noteId}`}
        onClick={lift}
        onKeyDown={onKeyDown}
      >
        <span className="curtain-emblem" aria-hidden="true">
          <PieceGlyph type="k" color={shownTurn} className="curtain-king" />
        </span>
        <span id={titleId} className="curtain-title">
          {shownTitle ?? `Vez das ${COLOR_NAME_PT[shownTurn]}`}
        </span>
        <span id={hintId} className="curtain-hint">
          {hint}
        </span>
        <span id={noteId} className="curtain-note">
          {note}
        </span>
      </button>
    </ModalLayer>
  )
}
