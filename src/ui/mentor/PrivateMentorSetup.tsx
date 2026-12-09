/**
 * Start of a two-player game on one device: each player picks their own mentor in private.
 *   1. Shared step (both players look): "Cortina entre os turnos" (on by default). Its sentence
 *      follows the switch: on, nobody learns about the other's help; off, both see the help of
 *      whoever is on turn.
 *   2. "Passe o aparelho para as Brancas": a neutral handover screen.
 *   3. "Brancas, escolha seu mentor (só você vê)" ("(só você vê)" only with the curtain).
 *   4. "Passe o aparelho para as Pretas": the same neutral handover screen, for Black.
 *   5. "Pretas, escolha seu mentor (só você vê)", the same way.
 * Privacy: each private step comes right after its own handover, never right after a screen
 * both players look at. A private step shows only that player's settings; the other player's
 * panel is not in the DOM, and the handover screens look the same whatever anyone chose.
 * "Voltar" on White's step goes back to White's handover and throws White's choice away
 * (whoever takes the device there next may be the other player: friends swap colors), and on
 * White's handover to the shared step; there is no way back from Black's handover or Black's
 * step into White's choice. Without the curtain the help of whoever is on turn shows in front of
 * both during the game: the private steps still choose in private, but they promise no privacy
 * (no lock, no "Só você vê" in the label or the title) and their note says so instead
 * (MentorSettingsPanel `helpIsPrivate`). The result goes to `onComplete` (save each seat
 * separately). Between friends the game screen passes no `initialSettings`, so both steps start
 * from the default: a step prefilled with what a color chose last time would show it to whoever
 * plays that color now.
 *
 * The setup screen (SetupScreen) asks the curtain question on its own first step, together with
 * the opponent: it leaves the shared step out (`skipCurtainStep`, the result then carries
 * `initialCurtain`), so it starts with White's handover, and labels the other steps as its own
 * second step (`stepLabel`). There, "Voltar" on White's handover, Black's handover and Black's
 * step goes back to the host (`onCancel`), which throws both private choices away: still no way
 * back into White's choice. With a game in progress, the setup screen also gives the line
 * Black's step shows next to "Começar a partida" (`startNote`); the in-game private setup gives
 * none.
 */
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { COLOR_NAME_PT } from '../../game/pieceInfo'
import type { Color } from '../../game/types'
import type { MentorSettings } from '../../mentor/settings'
import { DEFAULT_MENTOR_SETTINGS } from '../../mentor/storage'
import { MentorIcon } from './MentorIcon'
import { MentorSettingsPanel } from './MentorSettingsPanel'
import { NO_CURTAIN_NOTE } from './mentorText'
import './PrivateMentorSetup.css'

export interface PrivateMentorSetupResult {
  /** Show the curtain between turns. */
  curtain: boolean
  settings: Record<Color, MentorSettings>
}

/** The steps, in order: the shared curtain question, then each player's handover and own step. */
export type PrivateSetupStep = 'shared' | 'handover-w' | 'w' | 'handover-b' | 'b'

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
   * every step but White's own (which goes back to White's handover).
   */
  onCancel?: () => void
  /** The host already asked about the curtain: start with White's handover. */
  skipCurtainStep?: boolean
  /** The step label above each title (default "Passo 1 de 5" to "Passo 5 de 5"). */
  stepLabel?: (step: PrivateSetupStep) => string
  /** A short line next to "Começar a partida" on the last step, in the attention tone. */
  startNote?: string
  className?: string
}

const STEP_NUMBER: Record<PrivateSetupStep, number> = { shared: 1, 'handover-w': 2, w: 3, 'handover-b': 4, b: 5 }

const defaultStepLabel = (step: PrivateSetupStep) => `Passo ${STEP_NUMBER[step]} de 5`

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
  const [step, setStep] = useState<PrivateSetupStep>(skipCurtainStep ? 'handover-w' : 'shared')
  const [curtain, setCurtain] = useState(initialCurtain)
  /** Where a player's step starts: their `initialSettings`, or the full mentor. */
  const startOf = (color: Color): MentorSettings => ({ ...(initialSettings?.[color] ?? DEFAULT_MENTOR_SETTINGS) })
  const [white, setWhite] = useState<MentorSettings>(() => startOf('w'))
  const [black, setBlack] = useState<MentorSettings>(() => startOf('b'))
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

  // "Voltar". Hosted by the setup screen, every step but White's own goes back to the host; alone,
  // the first step does, and White's handover goes back to it. White's step always goes back to
  // White's handover (never straight to a screen both players look at) and throws White's choice
  // away: the players may swap colors there, so White's step starts over for whoever comes back
  // to it. Nothing after White's step leads back into White's choice.
  const backToHost = skipCurtainStep && onCancel ? onCancel : null
  const backFromWhiteHandover = skipCurtainStep ? backToHost : () => setStep('shared')
  function backFromWhiteStep() {
    setWhite(startOf('w'))
    setStep('handover-w')
  }

  // The lock and "Só você vê" only while the help will be the player's alone during the game (the
  // curtain is on).
  const eyebrow = (
    <p className="private-setup-eyebrow">
      <span className="private-setup-step">{stepLabel(step)}</span>
      {curtain && (step === 'w' || step === 'b') && (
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
          {/* Follows the switch: without the curtain, the help is no secret during the game. */}
          <p className="private-setup-lead">
            Cada um escolhe o próprio mentor numa tela só sua.{' '}
            {curtain ? 'Ninguém fica sabendo da ajuda do outro.' : NO_CURTAIN_NOTE}
          </p>
          <CurtainSwitch checked={curtain} onChange={setCurtain} />
          <div className="private-setup-actions">
            {onCancel && backButton(onCancel)}
            <button type="button" className="btn btn-primary" onClick={() => setStep('handover-w')}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {step === 'handover-w' && (
        <HandoverStep
          key="handover-w"
          color="w"
          eyebrow={eyebrow}
          headingRef={headingRef}
          backButton={backFromWhiteHandover && backButton(backFromWhiteHandover)}
          onContinue={() => setStep('w')}
        />
      )}

      {step === 'w' && (
        <div key="w" className="private-setup-step-body">
          {eyebrow}
          <PrivateStepTitle color="w" headingRef={headingRef} helpIsPrivate={curtain} />
          <MentorSettingsPanel value={white} onChange={setWhite} title={null} helpIsPrivate={curtain} />
          <div className="private-setup-actions">
            {backButton(backFromWhiteStep)}
            <button type="button" className="btn btn-primary" onClick={() => setStep('handover-b')}>
              Pronto
            </button>
          </div>
        </div>
      )}

      {step === 'handover-b' && (
        <HandoverStep
          key="handover-b"
          color="b"
          eyebrow={eyebrow}
          headingRef={headingRef}
          backButton={backToHost && backButton(backToHost)}
          onContinue={() => setStep('b')}
        />
      )}

      {step === 'b' && (
        <div key="b" className="private-setup-step-body">
          {eyebrow}
          <PrivateStepTitle color="b" headingRef={headingRef} helpIsPrivate={curtain} />
          <MentorSettingsPanel value={black} onChange={setBlack} title={null} helpIsPrivate={curtain} />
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

interface PrivateStepTitleProps {
  color: Color
  headingRef: RefObject<HTMLHeadingElement | null>
  /** The help will show to this player alone (the curtain is on): the title says "(só você vê)". */
  helpIsPrivate: boolean
}

function PrivateStepTitle({ color, headingRef, helpIsPrivate }: PrivateStepTitleProps) {
  return (
    <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
      {COLOR_NAME_PT[color]}, escolha seu mentor
      {helpIsPrivate && (
        <>
          {' '}
          <span className="mentor-settings-private">(só você vê)</span>
        </>
      )}
    </h2>
  )
}

interface HandoverStepProps {
  /** Who gets the device: the player whose private step comes next. */
  color: Color
  eyebrow: ReactNode
  headingRef: RefObject<HTMLHeadingElement | null>
  /** "Voltar", when this handover has somewhere to go back to. */
  backButton: ReactNode
  onContinue: () => void
}

/**
 * "Passe o aparelho para as Brancas" (or Pretas): the neutral screen before each private step.
 * It shows nothing anyone chose, so it looks the same whatever the choices.
 */
function HandoverStep({ color, eyebrow, headingRef, backButton, onContinue }: HandoverStepProps) {
  return (
    <div className="private-setup-step-body private-setup-handover">
      {eyebrow}
      <span className="private-setup-handover-icon" aria-hidden="true">
        <MentorIcon name="handover" size={44} />
      </span>
      <h2 ref={headingRef} tabIndex={-1} className="private-setup-title">
        Passe o aparelho para as {COLOR_NAME_PT[color]}
      </h2>
      <p className="private-setup-lead">Quando estiver com o aparelho, toque em Continuar.</p>
      <div className="private-setup-actions">
        {backButton}
        <button type="button" className="btn btn-primary" onClick={onContinue}>
          Continuar
        </button>
      </div>
    </div>
  )
}
