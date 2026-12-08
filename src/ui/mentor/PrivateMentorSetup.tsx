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
 *
 * The setup screen (SetupScreen) asks the curtain question on its own first step, together with
 * the opponent: it leaves the shared step out (`skipCurtainStep`, the result then carries
 * `initialCurtain`) and labels the private steps as its own second step (`stepLabel`). There,
 * "Voltar" on any step (White's, the handover, Black's) goes back to the host (`onCancel`), which
 * throws both private choices away: still no way back into White's choice. With a game in
 * progress, the setup screen also gives the line Black's step shows next to "Começar a partida"
 * (`startNote`); the in-game private setup gives none.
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

/** The steps, in order: the shared curtain question, White, the handover, Black. */
export type PrivateSetupStep = 'shared' | 'w' | 'handover' | 'b'

export interface PrivateMentorSetupProps {
  /**
   * Where each player's step starts (default: full help). Only shown on that player's own step.
   * Give it only when the step is surely seen by the same person who made the choice.
   */
  initialSettings?: Partial<Record<Color, MentorSettings>>
  initialCurtain?: boolean
  onComplete: (result: PrivateMentorSetupResult) => void
  /**
   * "Voltar" on the first step (back to the game setup). With `skipCurtainStep`, "Voltar" on
   * every step.
   */
  onCancel?: () => void
  /** The host already asked about the curtain: start with White's private step. */
  skipCurtainStep?: boolean
  /** The step label above each title (default "Passo 1 de 4" to "Passo 4 de 4"). */
  stepLabel?: (step: PrivateSetupStep) => string
  /** A short line next to "Começar a partida" on the last step, in the attention tone. */
  startNote?: string
  className?: string
}

const STEP_NUMBER: Record<PrivateSetupStep, number> = { shared: 1, w: 2, handover: 3, b: 4 }

const defaultStepLabel = (step: PrivateSetupStep) => `Passo ${STEP_NUMBER[step]} de 4`

export function PrivateMentorSetup({
  initialSettings,
  initialCurtain = true,
  onComplete,
  onCancel,
  skipCurtainStep = false,
  stepLabel = defaultStepLabel,
  startNote,
  className,
}: PrivateMentorSetupProps) {
  const [step, setStep] = useState<PrivateSetupStep>(skipCurtainStep ? 'w' : 'shared')
  const [curtain, setCurtain] = useState(initialCurtain)
  const [white, setWhite] = useState<MentorSettings>(() => ({ ...(initialSettings?.w ?? DEFAULT_MENTOR_SETTINGS) }))
  const [black, setBlack] = useState<MentorSettings>(() => ({ ...(initialSettings?.b ?? DEFAULT_MENTOR_SETTINGS) }))
  const headingRef = useRef<HTMLHeadingElement>(null)
  const noteId = useId()

  // Each new step is announced by moving focus to its heading. Not on mount (the hosting screen
  // owns the initial focus): comparing with the step last shown also holds under StrictMode,
  // which runs mount effects twice.
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    headingRef.current?.focus()
  }, [step])

  // Hosted by the setup screen, every step goes back to it; alone, only the first one does.
  const backToHost = skipCurtainStep && onCancel ? onCancel : null

  const eyebrow = (
    <p className="private-setup-eyebrow">
      <span className="private-setup-step">{stepLabel(step)}</span>
      {(step === 'w' || step === 'b') && (
        <>
          <span aria-hidden="true">·</span>
          <MentorIcon name="lock" size={12} />
          <span>Só você vê</span>
        </>
      )}
    </p>
  )

  const backButton = (onBack: () => void) => (
    <button type="button" className="btn" onClick={onBack}>
      Voltar
    </button>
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
          <CurtainSwitch checked={curtain} onChange={setCurtain} />
          <div className="private-setup-actions">
            {onCancel && backButton(onCancel)}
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
            {backToHost ? backButton(backToHost) : !skipCurtainStep && backButton(() => setStep('shared'))}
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
            {backToHost && backButton(backToHost)}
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
            {startNote && (
              <p id={noteId} className="private-setup-note">
                {startNote}
              </p>
            )}
            {backToHost && backButton(backToHost)}
            <button
              type="button"
              className="btn btn-primary"
              aria-describedby={startNote ? noteId : undefined}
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

export interface CurtainSwitchProps {
  checked: boolean
  onChange: (on: boolean) => void
  className?: string
}

/**
 * "Cortina entre os turnos": a choice both friends make together (on by default), so it is
 * asked while both look at the screen, before the private steps.
 */
export function CurtainSwitch({ checked, onChange, className }: CurtainSwitchProps) {
  const labelId = useId()
  const hintId = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={hintId}
      className={className ? `private-setup-switch ${className}` : 'private-setup-switch'}
      onClick={() => onChange(!checked)}
    >
      <span className="private-setup-switch-text">
        <span id={labelId} className="private-setup-switch-label">
          Cortina entre os turnos
        </span>
        <span id={hintId} className="private-setup-switch-hint">
          Esconde o tabuleiro entre as jogadas, para cada um ver só a própria ajuda. Desligue só se os dois quiserem.
        </span>
      </span>
      <span className="mentor-switch" aria-hidden="true" />
    </button>
  )
}

function PrivateStepTitle({ color, headingRef }: { color: Color; headingRef: RefObject<HTMLHeadingElement | null> }) {
  return (
    <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
      {COLOR_NAME_PT[color]}, escolha seu mentor <span className="mentor-settings-private">(só você vê)</span>
    </h2>
  )
}
