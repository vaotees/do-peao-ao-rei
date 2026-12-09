/**
 * "Nova partida": chooses the opponent of the next game (OpponentSetup) and starts it. Opens with
 * the current game's configuration preselected. When a game is being played, the dialog itself
 * says so (ENDS_GAME_NOTE, "A partida atual vai terminar."): there is no separate confirmation
 * step.
 *
 * The title and the "Cancelar" / "Começar" buttons always stay in view; on short screens only the
 * options scroll between them, and a soft fade on an edge shows there is more to see.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { GameConfig } from '../../game/config'
import { Dialog } from '../components/Dialog'
import { ENDS_GAME_NOTE } from '../game/gameText'
import { OpponentSetup } from './OpponentSetup'
import './NewGameDialog.css'

export interface NewGameDialogProps {
  open: boolean
  /** Preselected every time the dialog opens: the configuration of the game on screen. */
  config: GameConfig
  /** A game is being played: starting another one ends it. */
  inProgress: boolean
  onStart: (config: GameConfig) => void
  /** "Cancelar", Esc or a click outside. */
  onClose: () => void
  finalFocusRef?: RefObject<HTMLElement | null>
}

export function NewGameDialog({ open, config, inProgress, onStart, onClose, finalFocusRef }: NewGameDialogProps) {
  const [draft, setDraft] = useState(config)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setDraft(config)
  }
  const firstFieldRef = useRef<HTMLInputElement>(null)
  const [scrollRef, edges] = useScrollEdges()

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Nova partida"
      description={inProgress ? ENDS_GAME_NOTE : undefined}
      className="new-game-dialog"
      initialFocusRef={firstFieldRef}
      finalFocusRef={finalFocusRef}
      actions={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onStart(draft)}>
            Começar
          </button>
        </>
      }
    >
      <div
        ref={scrollRef}
        className="new-game-scroll"
        data-more-above={edges.above || undefined}
        data-more-below={edges.below || undefined}
      >
        <OpponentSetup value={draft} onChange={setDraft} firstFieldRef={firstFieldRef} />
      </div>
    </Dialog>
  )
}

interface ScrollEdges {
  above: boolean
  below: boolean
}

/**
 * Whether a scroll box hides content above or below what it shows. Follows scrolling and size
 * changes of the box and of its content (picking "Amigo" hides the computer's options).
 */
function useScrollEdges() {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [edges, setEdges] = useState<ScrollEdges>({ above: false, below: false })
  useEffect(() => {
    if (!element) return
    const update = () => {
      const above = element.scrollTop > 1
      const below = element.scrollTop + element.clientHeight < element.scrollHeight - 1
      setEdges((current) => (current.above === above && current.below === below ? current : { above, below }))
    }
    update()
    element.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(element)
    if (element.firstElementChild) observer?.observe(element.firstElementChild)
    return () => {
      element.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [element])
  return [setElement, edges] as const
}
