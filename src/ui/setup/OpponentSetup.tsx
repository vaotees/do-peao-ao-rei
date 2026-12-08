/**
 * "Contra quem?": big cards for the opponent (Computador / Amigo no mesmo aparelho) and, for the
 * computer, its three personalities (Calmo first) and the human's color (Brancas / Pretas /
 * Sortear; "Sortear" is drawn when each game starts).
 *
 * Controlled and reusable: `value` is the configuration shown and every choice goes to
 * `onChange`. The "Nova partida" dialog hosts it today; stage 4's setup screen will host it as
 * its first step (before "Seu mentor (só você vê)"). While "Amigo" is picked, the computer's
 * options are remembered, so going back to "Computador" restores them.
 *
 * Every group is a native radio group (fieldset + legend): arrow keys move between the options and
 * screen readers announce "1 de 3, selecionado". The selected card also shows a check mark, so
 * the choice never depends on color alone. Each color option is described by its own note
 * ("O computador começa, com as Brancas."), so it is heard while moving between the options; the
 * note shown under the colors repeats the selected one and is hidden from screen readers.
 */
import { useId, useState, type ReactNode, type Ref } from 'react'
import { PERSONALITIES, PERSONALITY_ORDER, type PersonalityId } from '../../engine/personalities'
import {
  DEFAULT_COMPUTER_GAME,
  FRIEND_GAME,
  sameGameConfig,
  type ColorChoice,
  type ComputerGameConfig,
  type GameConfig,
} from '../../game/config'
import { Icon } from '../components/Icon'
import { PieceGlyph } from '../pieces/PieceGlyph'
import './OpponentSetup.css'

export interface OpponentSetupProps {
  value: GameConfig
  onChange: (config: GameConfig) => void
  /** Gets the checked "Contra quem?" radio, e.g. to focus it when a dialog opens. */
  firstFieldRef?: Ref<HTMLInputElement>
  className?: string
}

const COLOR_OPTIONS: readonly { value: ColorChoice; label: string }[] = [
  { value: 'w', label: 'Brancas' },
  { value: 'b', label: 'Pretas' },
  { value: 'random', label: 'Sortear' },
]

const COLOR_NOTE: Record<ColorChoice, string> = {
  w: 'As Brancas começam: o primeiro lance é seu.',
  b: 'O computador começa, com as Brancas.',
  random: 'A cor é sorteada a cada partida.',
}

export function OpponentSetup({ value, onChange, firstFieldRef, className }: OpponentSetupProps) {
  const groupId = useId()
  // The computer's options survive a detour through "Amigo".
  const [lastComputer, setLastComputer] = useState<ComputerGameConfig>(
    value.opponent === 'computer' ? value : DEFAULT_COMPUTER_GAME,
  )
  if (value.opponent === 'computer' && !sameGameConfig(value, lastComputer)) setLastComputer(value)
  const computer = value.opponent === 'computer' ? value : null

  const setPersonality = (personality: PersonalityId) => onChange({ ...lastComputer, personality })
  const setColor = (humanColor: ColorChoice) => onChange({ ...lastComputer, humanColor })

  return (
    <div className={className ? `opponent-setup ${className}` : 'opponent-setup'}>
      <fieldset className="setup-group">
        <legend className="setup-legend setup-legend--main">Contra quem?</legend>
        <div className="setup-opponents">
          <SetupOption
            name={`${groupId}-opponent`}
            checked={computer !== null}
            onSelect={() => onChange(lastComputer)}
            inputRef={computer !== null ? firstFieldRef : undefined}
            className="setup-card"
            visual={<Icon name="computer" size={22} />}
            title="Computador"
            text="Treine no seu ritmo, quando quiser."
          />
          <SetupOption
            name={`${groupId}-opponent`}
            checked={computer === null}
            onSelect={() => onChange(FRIEND_GAME)}
            inputRef={computer === null ? firstFieldRef : undefined}
            className="setup-card"
            visual={<Icon name="users" size={22} />}
            title="Amigo no mesmo aparelho"
            text="Vocês se revezam a cada lance."
          />
        </div>
      </fieldset>

      {computer && (
        <>
          <fieldset className="setup-group">
            <legend className="setup-legend">Personalidade do computador</legend>
            <div className="setup-personalities">
              {PERSONALITY_ORDER.map((id, index) => (
                <SetupOption
                  key={id}
                  name={`${groupId}-personality`}
                  checked={computer.personality === id}
                  onSelect={() => setPersonality(id)}
                  className="setup-row"
                  visual={<StrengthBars level={index + 1} />}
                  title={PERSONALITIES[id].name}
                  text={PERSONALITIES[id].tagline}
                />
              ))}
            </div>
          </fieldset>

          <fieldset className="setup-group">
            <legend className="setup-legend">Você joga com</legend>
            <div className="setup-colors">
              {COLOR_OPTIONS.map((option) => (
                <SetupOption
                  key={option.value}
                  name={`${groupId}-color`}
                  checked={computer.humanColor === option.value}
                  onSelect={() => setColor(option.value)}
                  className="setup-segment"
                  visual={<ColorVisual choice={option.value} />}
                  title={option.label}
                  description={COLOR_NOTE[option.value]}
                />
              ))}
            </div>
            <p className="setup-note" aria-hidden="true">
              {COLOR_NOTE[computer.humanColor]}
            </p>
          </fieldset>
        </>
      )}
    </div>
  )
}

interface SetupOptionProps {
  name: string
  checked: boolean
  onSelect: () => void
  inputRef?: Ref<HTMLInputElement>
  className: string
  visual: ReactNode
  title: string
  /** A line under the title, which also describes the radio. */
  text?: string
  /** Describes the radio without showing it (the screen shows it elsewhere). */
  description?: string
}

/**
 * One radio option drawn as a card: a visually hidden native radio inside its label. The radio is
 * named by the title alone ("Afiado") and described by the line under it (or `description`).
 */
function SetupOption({ name, checked, onSelect, inputRef, className, visual, title, text, description }: SetupOptionProps) {
  const titleId = useId()
  const textId = useId()
  const descriptionId = useId()
  const describedBy = [text && textId, description && descriptionId].filter(Boolean).join(' ')
  return (
    <label className={`setup-option ${className}${checked ? ' is-selected' : ''}`}>
      <input
        ref={inputRef}
        type="radio"
        className="setup-input"
        name={name}
        checked={checked}
        onChange={onSelect}
        aria-labelledby={titleId}
        aria-describedby={describedBy || undefined}
      />
      <span className="setup-visual" aria-hidden="true">
        {visual}
      </span>
      <span className="setup-texts">
        <span id={titleId} className="setup-title">
          {title}
        </span>
        {text && (
          <span id={textId} className="setup-text">
            {text}
          </span>
        )}
        {description && (
          <span id={descriptionId} className="visually-hidden">
            {description}
          </span>
        )}
      </span>
      <span className="setup-check" aria-hidden="true">
        <Icon name="check" size={14} />
      </span>
    </label>
  )
}

/** Three small bars of growing height, like a signal meter: how strong the computer plays. */
function StrengthBars({ level }: { level: number }) {
  return (
    <span className="setup-strength">
      {[1, 2, 3].map((bar) => (
        <span key={bar} className={bar <= level ? 'is-on' : undefined} />
      ))}
    </span>
  )
}

function ColorVisual({ choice }: { choice: ColorChoice }) {
  if (choice === 'random') return <Icon name="dice" size={24} />
  return <PieceGlyph type="k" color={choice} className="setup-king" />
}
