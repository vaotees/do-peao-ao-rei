/**
 * "Nova partida" (#/nova-partida): the game setup, in two steps with big cards.
 *   1. "Contra quem?" (OpponentSetup): Computador, preselected, or "Amigo no mesmo aparelho".
 *      Between friends, the shared "Cortina entre os turnos" switch shows here too: both players
 *      look at this step together. Switched off, a line under it says that without the curtain
 *      both see the help of whoever is on turn.
 *   2. "Seu mentor (só você vê)":
 *      - against the computer: the player's own mentor (seat 'solo'), from what was saved last;
 *      - between friends: each one's private step (PrivateMentorSetup without its curtain step),
 *        each after a neutral handover: "Passe o aparelho para as Brancas", White, "Passe o
 *        aparelho para as Pretas", then Black. Each starts from the full mentor, never from a
 *        saved choice (the seats are colors, not people).
 * "Começar a partida" saves the choices on this device only and asks the app for a NEW game
 * (it replaces a game in progress, even with the same configuration); between friends the game
 * then skips its own private setup. With a game in progress, the last step says so next to it,
 * with the in-game dialog's sentence (ENDS_GAME_NOTE): "A partida atual vai terminar."
 * "Voltar": step 2 to step 1 (between friends, from either handover or Black's step: this throws
 * both private choices away, so there is no way back into White's choice; White's step goes back
 * to White's handover and throws White's choice away, since whoever takes the device there may
 * be the other player), step 1 to the home screen.
 *
 * The step panels share the private setup's card styles (PrivateMentorSetup.css), so every
 * step-2 card and step 1 look alike.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { DEFAULT_COMPUTER_GAME, FRIEND_GAME, type ComputerGameConfig, type GameConfig } from '../../game/config'
import type { MentorSettings } from '../../mentor/settings'
import { getSeatSettings, setSeatSettings } from '../../mentor/settingsStore'
import { ENDS_GAME_NOTE } from '../game/gameText'
import { CurtainSwitch, PrivateMentorSetup, type PrivateMentorSetupResult, type PrivateSetupStep } from '../mentor/PrivateMentorSetup'
import { MentorIcon } from '../mentor/MentorIcon'
import { MentorSettingsPanel } from '../mentor/MentorSettingsPanel'
import { NO_CURTAIN_NOTE } from '../mentor/mentorText'
import { readCurtainChoice, savePrivateSetup } from '../screens/useHotSeat'
import { OpponentSetup } from './OpponentSetup'
import './SetupScreen.css'

/** Two friends already went through the private setup here: the game must not ask again. */
export interface PrivateSetupDone {
  /** Show the curtain between turns. */
  curtain: boolean
}

export interface SetupScreenProps {
  /** Preselected on step 1 (default: Calmo, Brancas). Computador is always the preselected opponent. */
  initialComputer?: ComputerGameConfig
  /**
   * A game is in progress: "Começar a partida" ends it, and the last step says so next to the
   * button. Decided by the app when this screen opens (it never changes under the player).
   */
  endsCurrentGame?: boolean
  /** "Voltar" on step 1. */
  onBack: () => void
  /**
   * "Começar a partida": the mentor choices are already saved on this device. Between friends,
   * `privateSetup` carries the curtain choice and means "the private setup is done".
   */
  onStart: (config: GameConfig, privateSetup?: PrivateSetupDone) => void
}

type Step = 1 | 2

export const SETUP_TITLE = 'Nova partida'

/** The private steps of two friends read as parts of step 2 (both handovers alike). */
const PRIVATE_STEP_LABEL: Record<PrivateSetupStep, string> = {
  shared: 'Passo 1 de 2',
  'handover-w': 'Passo 2 de 2',
  w: 'Passo 2 de 2 · Brancas',
  'handover-b': 'Passo 2 de 2',
  b: 'Passo 2 de 2 · Pretas',
}
const privateStepLabel = (step: PrivateSetupStep) => PRIVATE_STEP_LABEL[step]

export function SetupScreen({
  initialComputer = DEFAULT_COMPUTER_GAME,
  endsCurrentGame = false,
  onBack,
  onStart,
}: SetupScreenProps) {
  const [step, setStep] = useState<Step>(1)
  const [config, setConfig] = useState<GameConfig>(initialComputer)
  // Read once: the curtain choice made last time on this device (a shared choice, not a private one).
  const [curtain, setCurtain] = useState(readCurtainChoice)
  // The computer player's own mentor, from what this device saved; kept until the game starts.
  const [solo, setSolo] = useState<MentorSettings>(() => getSeatSettings('solo'))
  const titleId = useId()
  const noteId = useId()
  const screenRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const stepTwoRef = useRef<HTMLDivElement>(null)
  const friends = config.opponent === 'friend'

  // A new step starts at the top, with the focus on its heading (step 1: the screen's title).
  // Not on mount: the app moves the focus when it opens this screen.
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    if (screenRef.current) screenRef.current.scrollTop = 0
    const target = step === 1 ? titleRef.current : stepTwoRef.current?.querySelector<HTMLElement>('h2')
    target?.focus({ preventScroll: true })
  }, [step])

  function startAgainstComputer() {
    if (config.opponent !== 'computer') return
    setSeatSettings('solo', solo)
    onStart(config)
  }

  function startBetweenFriends(result: PrivateMentorSetupResult) {
    savePrivateSetup(result)
    onStart(FRIEND_GAME, { curtain: result.curtain })
  }

  return (
    <div ref={screenRef} className="setup-screen">
      <section className="setup-screen-page" aria-labelledby={titleId}>
        {/* Takes the focus when the app opens this screen (tabIndex -1: not in the Tab order). */}
        <h1 id={titleId} ref={titleRef} tabIndex={-1} className="setup-screen-title">
          {SETUP_TITLE}
        </h1>

        {/* Step 1 stays in the page while step 2 shows, so its choices (and the computer's
            options remembered during a detour through "Amigo") survive a "Voltar". */}
        <section className="private-setup setup-screen-panel" hidden={step !== 1}>
          <div className="private-setup-step-body">
            <p className="private-setup-eyebrow">
              <span className="private-setup-step">Passo 1 de 2</span>
            </p>
            <OpponentSetup value={config} onChange={setConfig} className="setup-screen-opponent" />
            {friends && <CurtainSwitch checked={curtain} onChange={setCurtain} />}
            {/* Under the switch, so turning it off never moves it: the help is no secret then. */}
            {friends && !curtain && <p className="private-setup-lead">{NO_CURTAIN_NOTE}</p>}
            <div className="private-setup-actions">
              <button type="button" className="btn" onClick={onBack}>
                Voltar
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setStep(2)}>
                Continuar
              </button>
            </div>
          </div>
        </section>

        {step === 2 && (
          <div ref={stepTwoRef} className="setup-screen-step-two">
            {friends ? (
              <PrivateMentorSetup
                skipCurtainStep
                initialCurtain={curtain}
                stepLabel={privateStepLabel}
                startNote={endsCurrentGame ? ENDS_GAME_NOTE : undefined}
                onCancel={() => setStep(1)}
                onComplete={startBetweenFriends}
                className="setup-screen-panel"
              />
            ) : (
              <section className="private-setup setup-screen-panel">
                <div className="private-setup-step-body">
                  <p className="private-setup-eyebrow">
                    <span className="private-setup-step">Passo 2 de 2</span>
                    <span aria-hidden="true">·</span>
                    <MentorIcon name="lock" size={12} />
                    <span>Só você vê</span>
                  </p>
                  <h2 tabIndex={-1} className="private-setup-title">
                    Seu mentor <span className="mentor-settings-private">(só você vê)</span>
                  </h2>
                  <MentorSettingsPanel value={solo} onChange={setSolo} title={null} />
                  <div className="private-setup-actions">
                    {endsCurrentGame && (
                      <p id={noteId} className="private-setup-note">
                        {ENDS_GAME_NOTE}
                      </p>
                    )}
                    <button type="button" className="btn" onClick={() => setStep(1)}>
                      Voltar
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      aria-describedby={endsCurrentGame ? noteId : undefined}
                      onClick={startAgainstComputer}
                    >
                      Começar a partida
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
