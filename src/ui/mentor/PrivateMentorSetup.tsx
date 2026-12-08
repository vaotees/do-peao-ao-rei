/**
 * Start of a two-player game on one device: each player picks their own mentor in private.
 *   1. Shared step (both players look): "Cortina entre os turnos" (on by default).
 *   2. "Brancas, escolha seu mentor (só você vê)".
 *   3. "Passe o aparelho para as Pretas": a neutral handover screen.
 *   4. "Pretas, escolha seu mentor (só você vê)".
 * Privacy: a private step shows only that player's settings; the other player's panel is not
 * in the DOM, and the handover screen looks the same whatever White chose. There is no way back
 * from the handover or from Black's step into White's choice. The result goes to `onComplete`
 * (save each seat separately). Between friends the game screen passes no `initialSettings`, so
 * both steps start from the default: a step prefilled with what a color chose last time would
 * show it to whoever plays that color now (friends swap colors).
 */
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { Color } from '../../game/types'
import type { MentorSettings } from '../../mentor/settings'
import { DEFAULT_MENTOR_SETTINGS } from '../../mentor/storage'
import { MentorIcon } from './MentorIcon'
import { MentorSettingsPanel } from './MentorSettingsPanel'
import './PrivateMentorSetup.css'

export interface PrivateMentorSetupResult {
  /** Show the curtain between turns. */
  curtain: boolean
  settings: Record<Color, MentorSettings>
}

export interface PrivateMentorSetupProps {
  /**
   * Where each player's step starts (default: full help). Only shown on that player's own step.
   * Give it only when the step is surely seen by the same person who made the choice.
   */
  initialSettings?: Partial<Record<Color, MentorSettings>>
  initialCurtain?: boolean
  onComplete: (result: PrivateMentorSetupResult) => void
  /** "Voltar" on the first step (back to the game setup). */
  onCancel?: () => void
  className?: string
}

type Step = 'shared' | 'w' | 'handover' | 'b'

const STEP_NUMBER: Record<Step, number> = { shared: 1, w: 2, handover: 3, b: 4 }

export function PrivateMentorSetup({
  initialSettings,
  initialCurtain = true,
  onComplete,
  onCancel,
  className,
}: PrivateMentorSetupProps) {
  const [step, setStep] = useState<Step>('shared')
  const [curtain, setCurtain] = useState(initialCurtain)
  const [white, setWhite] = useState<MentorSettings>(() => ({ ...(initialSettings?.w ?? DEFAULT_MENTOR_SETTINGS) }))
  const [black, setBlack] = useState<MentorSettings>(() => ({ ...(initialSettings?.b ?? DEFAULT_MENTOR_SETTINGS) }))
  const headingRef = useRef<HTMLHeadingElement>(null)
  const curtainLabelId = useId()
  const curtainHintId = useId()

  // Each new step is announced by moving focus to its heading. Not on mount (the hosting screen
  // owns the initial focus): comparing with the step last shown also holds under StrictMode,
  // which runs mount effects twice.
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    headingRef.current?.focus()
  }, [step])

  const eyebrow = (
    <p className="private-setup-eyebrow">
      <span className="private-setup-step">Passo {STEP_NUMBER[step]} de 4</span>
      {(step === 'w' || step === 'b') && (
        <>
          <span aria-hidden="true">·</span>
          <MentorIcon name="lock" size={12} />
          <span>Só você vê</span>
        </>
      )}
    </p>
  )

  return (
    <section className={className ? `private-setup ${className}` : 'private-setup'} data-step={step}>
      {step === 'shared' && (
        <div key="shared" className="private-setup-step-body">
          {eyebrow}
          <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
            Dois jogadores, um aparelho
          </h2>
          <p className="private-setup-lead">
            Cada um escolhe o próprio mentor numa tela só sua. Ninguém fica sabendo da ajuda do outro.
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={curtain}
            aria-labelledby={curtainLabelId}
            aria-describedby={curtainHintId}
            className="private-setup-switch"
            onClick={() => setCurtain(!curtain)}
          >
            <span className="private-setup-switch-text">
              <span id={curtainLabelId} className="private-setup-switch-label">
                Cortina entre os turnos
              </span>
              <span id={curtainHintId} className="private-setup-switch-hint">
                Esconde o tabuleiro entre as jogadas, para cada um ver só a própria ajuda. Desligue só se os dois
                quiserem.
              </span>
            </span>
            <span className="mentor-switch" aria-hidden="true" />
          </button>
          <div className="private-setup-actions">
            {onCancel && (
              <button type="button" className="btn" onClick={onCancel}>
                Voltar
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setStep('w')}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {step === 'w' && (
        <div key="w" className="private-setup-step-body">
          {eyebrow}
          <PrivateStepTitle color="w" headingRef={headingRef} />
          <MentorSettingsPanel value={white} onChange={setWhite} title={null} />
          <div className="private-setup-actions">
            <button type="button" className="btn" onClick={() => setStep('shared')}>
              Voltar
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setStep('handover')}>
              Pronto
            </button>
          </div>
        </div>
      )}

      {step === 'handover' && (
        <div key="handover" className="private-setup-step-body private-setup-handover">
          {eyebrow}
          <span className="private-setup-handover-icon" aria-hidden="true">
            <MentorIcon name="handover" size={44} />
          </span>
          <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
            Passe o aparelho para as {COLOR_NAME_PT.b}
          </h2>
          <p className="private-setup-lead">Quando estiver com o aparelho, toque em Continuar.</p>
          <div className="private-setup-actions">
            <button type="button" className="btn btn-primary" onClick={() => setStep('b')}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {step === 'b' && (
        <div key="b" className="private-setup-step-body">
          {eyebrow}
          <PrivateStepTitle color="b" headingRef={headingRef} />
          <MentorSettingsPanel value={black} onChange={setBlack} title={null} />
          <div className="private-setup-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onComplete({ curtain, settings: { w: { ...white }, b: { ...black } } })}
            >
              Começar a partida
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function PrivateStepTitle({ color, headingRef }: { color: Color; headingRef: RefObject<HTMLHeadingElement | null> }) {
  return (
    <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
      {COLOR_NAME_PT[color]}, escolha seu mentor <span className="mentor-settings-private">(só você vê)</span>
    </h2>
  )
}
