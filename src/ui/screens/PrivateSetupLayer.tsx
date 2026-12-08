/**
 * Start of every game between two friends on one device: each player picks their own mentor in
 * private (PrivateMentorSetup), on an opaque layer over the game screen. The game screen hides
 * the board behind it and makes it inert, so nothing of the game can be seen or played meanwhile.
 *
 * Each private step starts from the same default (full help), never from what was saved for that
 * color last time: the seats are colors, not people, and friends often swap colors for the next
 * game, so a prefilled step would show each player the other's last choice. Only the curtain
 * switch, a choice both players make together, starts from the choice made last time on this
 * device. Mount it again (a new key) for every new game.
 */
import { useEffect, useRef, useState } from 'react'
import { PrivateMentorSetup, type PrivateMentorSetupResult } from '../mentor/PrivateMentorSetup'
import { readCurtainChoice } from './useHotSeat'
import './PrivateSetupLayer.css'

export interface PrivateSetupLayerProps {
  onComplete: (result: PrivateMentorSetupResult) => void
  /** "Voltar" on the first step: choose another way to play. */
  onCancel: () => void
}

export function PrivateSetupLayer({ onComplete, onCancel }: PrivateSetupLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  // Read once, when the setup opens. No initial mentor settings: each step starts from the default.
  const [initialCurtain] = useState(readCurtainChoice)

  // The setup takes the keyboard focus (its first heading): the game behind it is inert.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }, [])

  return (
    <div ref={ref} className="game-setup-layer">
      <PrivateMentorSetup
        className="game-setup"
        initialCurtain={initialCurtain}
        onComplete={onComplete}
        onCancel={onCancel}
      />
    </div>
  )
}
