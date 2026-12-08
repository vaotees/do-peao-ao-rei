/**
 * End-of-game modal: the result, one sentence explaining why, "Jogar de novo" and "Ver
 * tabuleiro" (closes it to review the final position). Stage 4 plugs in more through
 * `extraActions` ("Ver meu resumo") and `children` (celebration, summary teaser).
 */
import { useRef, useState, type ReactNode } from 'react'
import type { Color, GameResult } from '../../game/types'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { PieceGlyph } from '../pieces/PieceGlyph'
import { describeResult } from './gameText'
import './GameOverDialog.css'

export interface GameOverDialogProps {
  open: boolean
  result: GameResult | null
  /** Side to move in the final position (explains stalemate). */
  sideToMove: Color
  onPlayAgain: () => void
  /** "Ver tabuleiro", Esc or a click outside. */
  onClose: () => void
  /** Extra buttons, shown before the default ones. */
  extraActions?: ReactNode
  /** Extra content under the reason. */
  children?: ReactNode
}

export function GameOverDialog({
  open,
  result,
  sideToMove,
  onPlayAgain,
  onClose,
  extraActions,
  children,
}: GameOverDialogProps) {
  const playAgainRef = useRef<HTMLButtonElement>(null)
  // Keep showing the last result while the closing animation plays (the game may reset at once).
  const [shown, setShown] = useState(result ? { result, sideToMove } : null)
  if (result && (shown?.result !== result || shown.sideToMove !== sideToMove)) setShown({ result, sideToMove })

  if (!shown) return null
  const text = describeResult(shown.result, shown.sideToMove)
  return (
    <Dialog
      open={open && result !== null}
      onClose={onClose}
      className="game-over"
      eyebrow="Fim de jogo"
      title={text.title}
      description={text.reason}
      media={<ResultEmblem result={shown.result} />}
      initialFocusRef={playAgainRef}
      actions={
        <>
          {extraActions}
          <button ref={playAgainRef} type="button" className="btn btn-primary" onClick={onPlayAgain}>
            <Icon name="replay" />
            Jogar de novo
          </button>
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

function ResultEmblem({ result }: { result: GameResult }) {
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
