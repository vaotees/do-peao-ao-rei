/**
 * Buttons with the mentor's own icons. MentorIconButton has the same markup and classes as the
 * stage-1 IconButton (so it sits naturally in the phone action bar); the shared Icon set has no
 * light bulb or mentor icon, which is why it exists.
 *
 * MentorHintButton ("Dica") and MentorButton ("Mentor") are the thumb-bar parts for phones.
 * When their feature is off they render nothing at all (no button, no label, no aria text).
 */
import type { ComponentPropsWithRef } from 'react'
import type { MentorView } from '../../mentor/types'
import { MentorIcon, type MentorIconName } from './MentorIcon'
import '../components/IconButton.css'
import './MentorButtons.css'

export interface MentorIconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  icon: MentorIconName
  /** Accessible name; also the visible text when `showLabel` is set. */
  label: string
  showLabel?: false | 'inline' | 'stacked'
  variant?: 'glass' | 'ghost' | 'primary'
  iconSize?: number
  /** A small breathing dot on the icon: the mentor is preparing or thinking. */
  busy?: boolean
}

export function MentorIconButton({
  icon,
  label,
  showLabel = false,
  variant = 'glass',
  iconSize = 20,
  busy = false,
  className,
  type = 'button',
  ...rest
}: MentorIconButtonProps) {
  const classes = [
    'btn',
    'icon-btn',
    'mentor-icon-btn',
    variant === 'primary' && 'btn-primary',
    variant === 'ghost' && 'btn-ghost',
    showLabel === false && 'btn-icon',
    showLabel === 'inline' && 'icon-btn--inline',
    showLabel === 'stacked' && 'icon-btn--stacked',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type={type}
      className={classes}
      aria-label={showLabel ? undefined : label}
      title={showLabel ? undefined : label}
      {...rest}
    >
      <MentorIcon name={icon} size={iconSize} />
      {showLabel && <span className="icon-btn-label">{label}</span>}
      {busy && <span className="mentor-busy-dot" aria-hidden="true" />}
    </button>
  )
}

type BarButtonProps = Omit<MentorIconButtonProps, 'icon' | 'label' | 'onClick'>

export interface MentorHintButtonProps extends BarButtonProps {
  view: MentorView
  onRequestHint: () => void
}

/**
 * "Dica" for the phone action bar. Exists only while the viewer's "Dica" feature is on;
 * disabled while a hint is not available right now (not the viewer's turn, game over...).
 */
export function MentorHintButton({ view, onRequestHint, disabled, ...rest }: MentorHintButtonProps) {
  if (!view.enabled || !view.settings.hint) return null
  return (
    <MentorIconButton
      icon="hint"
      label="Dica"
      showLabel="stacked"
      variant="ghost"
      disabled={disabled || !view.canHint}
      onClick={onRequestHint}
      {...rest}
    />
  )
}

export interface MentorButtonProps extends BarButtonProps {
  view: MentorView
  /** Opens the mentor sheet. */
  onOpen: () => void
  /** The mentor sheet is open. */
  expanded?: boolean
}

/** "Mentor" for the phone action bar: opens the mentor sheet. Exists only while some help is on. */
export function MentorButton({ view, onOpen, expanded = false, ...rest }: MentorButtonProps) {
  if (!view.enabled) return null
  return (
    <MentorIconButton
      icon="mentor"
      label="Mentor"
      showLabel="stacked"
      variant="ghost"
      aria-haspopup="dialog"
      aria-expanded={expanded}
      busy={view.engineStatus === 'loading' || view.thinking}
      onClick={onOpen}
      {...rest}
    />
  )
}
