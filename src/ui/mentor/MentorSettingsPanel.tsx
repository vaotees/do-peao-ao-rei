/**
 * "Seu mentor (só você vê)": one player's private help settings. A controlled component
 * (value + onChange), so the same panel serves the setup screen, each private step of the
 * hot-seat setup and the in-game settings sheet.
 * - Preset cards named by the intensity of help, never by the player's level: "Mentor
 *   completo", "Mentor discreto", "Sem mentor", plus "Personalizar".
 * - "Personalizar" shows one switch per feature, each with a one-line plain explanation.
 * - A closing note: "Ninguém mais vê suas escolhas." while the help shows to the viewer alone;
 *   between friends without the curtain (`helpIsPrivate` false), where the help of whoever is on
 *   turn shows in front of both, it says so instead, and the panel promises no privacy at all.
 * Native radio buttons give the cards arrow-key navigation; the switches are role="switch".
 */
import { useId, useState, type ReactNode } from 'react'
import {
  FEATURE_LABEL,
  MENTOR_FEATURES,
  PRESETS,
  PRESET_LABEL,
  presetOf,
  type MentorPresetId,
  type MentorSettings,
} from '../../mentor/settings'
import { Icon } from '../components/Icon'
import { MentorIcon } from './MentorIcon'
import {
  FEATURE_DESCRIPTION,
  NO_CURTAIN_NOTE,
  PRESET_DESCRIPTION,
  PRESET_ORDER,
  PRIVATE_NOTE,
  type PresetChoice,
} from './mentorText'
import './MentorSettingsPanel.css'

export interface MentorSettingsPanelProps {
  value: MentorSettings
  onChange: (next: MentorSettings) => void
  /**
   * Heading. Default "Seu mentor (só você vê)" ("Seu mentor" when the help is not private); null
   * when the container already has one.
   */
  title?: ReactNode | null
  titleLevel?: 2 | 3
  /**
   * The help shows to the viewer alone (default). False between two friends who turned the
   * curtain off: the help of whoever is on turn shows on the screen in front of both.
   */
  helpIsPrivate?: boolean
  className?: string
}

const PRIVATE_TITLE = (
  <>
    Seu mentor <span className="mentor-settings-private">(só você vê)</span>
  </>
)

/** Lit bars of the intensity mark on each preset card. */
const INTENSITY: Record<MentorPresetId, number> = { full: 3, discreet: 1, off: 0 }

export function MentorSettingsPanel({
  value,
  onChange,
  title: titleProp,
  titleLevel = 2,
  helpIsPrivate = true,
  className,
}: MentorSettingsPanelProps) {
  const title = titleProp === undefined ? (helpIsPrivate ? PRIVATE_TITLE : 'Seu mentor') : titleProp
  const baseId = useId()
  const detected = presetOf(value)
  // "Personalizar" stays chosen while its switches are used, even if they happen to match a preset.
  const [customMode, setCustomMode] = useState(detected === 'custom')
  if (detected === 'custom' && !customMode) setCustomMode(true)
  const selected: PresetChoice = customMode ? 'custom' : detected
  const Heading = titleLevel === 3 ? 'h3' : 'h2'

  function choose(choice: PresetChoice) {
    if (choice === 'custom') {
      setCustomMode(true)
      return
    }
    setCustomMode(false)
    onChange({ ...PRESETS[choice] })
  }

  return (
    <section
      className={className ? `mentor-settings ${className}` : 'mentor-settings'}
      aria-labelledby={title === null ? undefined : `${baseId}-title`}
      aria-label={title === null ? (helpIsPrivate ? 'Seu mentor (só você vê)' : 'Seu mentor') : undefined}
    >
      {title !== null && (
        <Heading id={`${baseId}-title`} className="mentor-settings-title">
          {title}
        </Heading>
      )}

      <fieldset className="mentor-presets">
        <legend className="mentor-settings-legend">Quanta ajuda você quer?</legend>
        <div className="mentor-presets-grid">
          {PRESET_ORDER.map((choice) => {
            const titleId = `${baseId}-${choice}-title`
            const descId = `${baseId}-${choice}-desc`
            return (
              <label key={choice} className="mentor-preset" data-checked={selected === choice || undefined}>
                <input
                  type="radio"
                  className="mentor-preset-input"
                  name={`${baseId}-preset`}
                  value={choice}
                  checked={selected === choice}
                  onChange={() => choose(choice)}
                  aria-labelledby={titleId}
                  aria-describedby={descId}
                />
                <span className="mentor-preset-mark" aria-hidden="true">
                  {choice === 'custom' ? (
                    <MentorIcon name="sliders" size={22} />
                  ) : (
                    <IntensityBars lit={INTENSITY[choice]} />
                  )}
                </span>
                <span className="mentor-preset-text">
                  <span id={titleId} className="mentor-preset-title">
                    {PRESET_LABEL[choice]}
                  </span>
                  <span id={descId} className="mentor-preset-desc">
                    {PRESET_DESCRIPTION[choice]}
                  </span>
                </span>
                <span className="mentor-preset-check" aria-hidden="true">
                  <MentorIcon name="check" size={14} />
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      {selected === 'custom' && (
        <ul className="mentor-features" aria-label="Ajudas do mentor">
          {MENTOR_FEATURES.map((feature) => {
            const labelId = `${baseId}-${feature}-label`
            const descId = `${baseId}-${feature}-desc`
            return (
              <li key={feature}>
                <button
                  type="button"
                  role="switch"
                  className="mentor-feature"
                  aria-checked={value[feature]}
                  aria-labelledby={labelId}
                  aria-describedby={descId}
                  onClick={() => onChange({ ...value, [feature]: !value[feature] })}
                >
                  <span className="mentor-feature-text">
                    <span id={labelId} className="mentor-feature-label">
                      {FEATURE_LABEL[feature]}
                    </span>
                    <span id={descId} className="mentor-feature-desc">
                      {FEATURE_DESCRIPTION[feature]}
                    </span>
                  </span>
                  <span className="mentor-switch" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="mentor-settings-note">
        {helpIsPrivate ? (
          <MentorIcon name="lock" size={14} className="mentor-settings-note-icon" />
        ) : (
          <Icon name="users" size={14} className="mentor-settings-note-icon" />
        )}
        {helpIsPrivate ? PRIVATE_NOTE : NO_CURTAIN_NOTE}
      </p>
    </section>
  )
}

/** Three small bars, like a signal meter: how much help is on. */
function IntensityBars({ lit }: { lit: number }) {
  return (
    <span className="mentor-intensity">
      {[1, 2, 3].map((bar) => (
        <span key={bar} className="mentor-intensity-bar" data-lit={bar <= lit || undefined} />
      ))}
    </span>
  )
}
