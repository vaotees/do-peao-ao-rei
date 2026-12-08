/**
 * "Ver meu resumo": a player's private end-of-game summary (PrivateSummaryDialog).
 * - Against the computer: the human's own summary, at once.
 * - Two friends on one device: first whose summary it is ("Brancas" / "Pretas"), then a neutral
 *   handover screen with the curtain's look ("Resumo das Pretas", "Toque para ver"), the same
 *   whatever anyone chose, and only after that player's tap, the summary itself. One summary at
 *   a time, and never one without its handover.
 * The summary may take a moment (the last moves are judged first, see MentorSession.summary):
 * meanwhile its dialog says "Preparando seu resumo…".
 * The way in is the same for everyone whatever their settings, so the button itself reveals
 * nothing. Closing returns to the end of the game, with the focus on `finalFocusRef`.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { PrivateSummary, Seat } from '../../mentor/types'
import { Dialog } from '../components/Dialog'
import { Curtain } from '../mentor/Curtain'
import { PrivateSummaryDialog } from '../mentor/PrivateSummaryDialog'
import './SummaryFlow.css'

export interface SummaryFlowProps {
  /** Opening it starts the flow from the beginning. */
  open: boolean
  onClose: () => void
  /** The players on this device: the human against the computer, or both friends. */
  seats: readonly Seat[]
  getSummary: (seat: Seat) => Promise<PrivateSummary>
  finalFocusRef?: RefObject<HTMLElement | null>
}

type Step =
  | { kind: 'choose' }
  | { kind: 'handover'; seat: Seat }
  /** The player tapped (or is alone): the summary is being put together. */
  | { kind: 'loading'; seat: Seat }
  | { kind: 'summary'; seat: Seat; summary: PrivateSummary | null }

function firstStep(seats: readonly Seat[]): Step | null {
  if (seats.length === 0) return null
  return seats.length > 1 ? { kind: 'choose' } : { kind: 'loading', seat: seats[0] }
}

export function SummaryFlow({ open, onClose, seats, getSummary, finalFocusRef }: SummaryFlowProps) {
  const [step, setStep] = useState<Step | null>(null)
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    setStep(open ? firstStep(seats) : null)
  }
  // The player being handed the device: kept while the handover and the summary fade out.
  const [shownSeat, setShownSeat] = useState<Seat | null>(null)
  const stepSeat = step && step.kind !== 'choose' ? step.seat : null
  if (stepSeat && stepSeat !== shownSeat) setShownSeat(stepSeat)
  const firstChoiceRef = useRef<HTMLButtonElement>(null)
  const twoPlayers = seats.length > 1

  const loadingSeat = step?.kind === 'loading' ? step.seat : null
  useEffect(() => {
    if (!loadingSeat) return
    let current = true
    getSummary(loadingSeat)
      .catch(() => null)
      .then((summary) => {
        if (current) setStep({ kind: 'summary', seat: loadingSeat, summary })
      })
    return () => {
      current = false
    }
  }, [loadingSeat, getSummary])

  const colorName = shownSeat ? COLOR_NAME_PT[shownSeat.color] : ''
  return (
    <>
      {twoPlayers && (
        <Dialog
          open={step?.kind === 'choose'}
          onClose={onClose}
          className="summary-chooser"
          eyebrow="Ver meu resumo"
          title="De quem é o resumo?"
          description="Cada um vê só o próprio resumo, depois de receber o aparelho."
          initialFocusRef={firstChoiceRef}
          finalFocusRef={finalFocusRef}
          actions={
            <>
              {seats.map((seat, index) => (
                <button
                  key={seat.id}
                  ref={index === 0 ? firstChoiceRef : undefined}
                  type="button"
                  className="btn"
                  onClick={() => setStep({ kind: 'handover', seat })}
                >
                  {COLOR_NAME_PT[seat.color]}
                </button>
              ))}
              <button type="button" className="btn btn-ghost summary-chooser-cancel" onClick={onClose}>
                Cancelar
              </button>
            </>
          }
        />
      )}
      {twoPlayers && shownSeat && (
        <Curtain
          open={step?.kind === 'handover'}
          turn={shownSeat.color}
          title={`Resumo das ${colorName}`}
          verb="ver"
          note={`Só quem jogou com as ${colorName} deve ver.`}
          onContinue={() => {
            if (step?.kind === 'handover') setStep({ kind: 'loading', seat: step.seat })
          }}
          finalFocusRef={finalFocusRef}
        />
      )}
      {/* One dialog per player: nothing of another player's summary is ever kept in it. */}
      <PrivateSummaryDialog
        key={shownSeat?.id ?? 'none'}
        open={step?.kind === 'summary' || step?.kind === 'loading'}
        onClose={onClose}
        summary={step?.kind === 'summary' ? step.summary : null}
        loading={step?.kind === 'loading'}
        playerName={twoPlayers ? colorName : undefined}
        finalFocusRef={finalFocusRef}
      />
    </>
  )
}
