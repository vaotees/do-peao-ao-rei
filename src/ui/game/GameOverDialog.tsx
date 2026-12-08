/**
 * End-of-game modal: the result, one sentence explaining why, "Jogar de novo" and "Ver
 * tabuleiro" (closes it to review the final position). The game screen adds "Ver meu resumo"
 * through `extraActions`; stage 4 can plug in more through `children` (celebration).
 * The emblem celebrates a winner with gold and sparkles, except the computer: when the human
 * loses, it shows the human's own King in a quiet ring, matching the kind words.
 */
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Color, GameResult } from '../../game/types'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { describeResult, type Perspective } from './gameText'
import './GameOverDialog.css'

export interface GameOverDialogProps {
  open: boolean
  result: GameResult | null
  /** Side to move in the final position (explains stalemate). */
  sideToMove: Color
  /** Against the computer: the texts speak to the human ("Você venceu!"). */
  perspective?: Perspective | null
  onPlayAgain: () => void
  /** "Ver tabuleiro", Esc or a click outside. */
  onClose: () => void
  /** Extra buttons, shown right after "Jogar de novo" (before "Ver tabuleiro"). */
  extraActions?: ReactNode
  /** Extra content under the reason. */
  children?: ReactNode
  /** Where the focus goes when it closes (default: the element focused before it opened). */
  finalFocusRef?: RefObject<HTMLElement | null>
}

export function GameOverDialog({
  open,
  result,
  sideToMove,
  perspective = null,
  onPlayAgain,
  onClose,
  extraActions,
  children,
  finalFocusRef,
}: GameOverDialogProps) {
  const playAgainRef = useRef<HTMLButtonElement>(null)
  // Keep showing the last result while the closing animation plays (the game may reset at once).
  const [shown, setShown] = useState(result ? { result, sideToMove, perspective } : null)
  if (result && (shown?.result !== result || shown.sideToMove !== sideToMove || shown.perspective !== perspective)) {
    setShown({ result, sideToMove, perspective })
  }

  if (!shown) return null
  const text = describeResult(shown.result, shown.sideToMove, shown.perspective)
  return (
    <Dialog
      open={open && result !== null}
      onClose={onClose}
      className="game-over"
      eyebrow="Fim de jogo"
      title={text.title}
      description={text.reason}
      media={<ResultEmblem result={shown.result} perspective={shown.perspective} />}
      initialFocusRef={playAgainRef}
      finalFocusRef={finalFocusRef}
      actions={
        <>
          <button ref={playAgainRef} type="button" className="btn btn-primary" onClick={onPlayAgain}>
            <Icon name="replay" />
            Jogar de novo
          </button>
          {extraActions}
          <button type="button" className="btn" onClick={onClose}>
            <Icon name="eye" />
            Ver tabuleiro
          </button>
        </>
      }
    >
      {children}
    </Dialog>
  )
}

function ResultEmblem({ result, perspective }: { result: GameResult; perspective: Perspective | null }) {
  if (result.winner && perspective && result.winner !== perspective.human) {
    return (
      <div className="game-over-emblem game-over-emblem--lost">
        <PieceGlyph type="k" color={perspective.human} className="game-over-king" />
      </div>
    )
  }
  if (result.winner) {
    return (
      <div className="game-over-emblem game-over-emblem--win">
        <PieceGlyph type="k" color={result.winner} className="game-over-king" />
      </div>
    )
  }
  return (
    <div className="game-over-emblem game-over-emblem--draw">
      <PieceGlyph type="k" color="w" className="game-over-king" />
      <PieceGlyph type="k" color="b" className="game-over-king" />
    </div>
  )
}
