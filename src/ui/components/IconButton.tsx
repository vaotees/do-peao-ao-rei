/**
 * Round glass button with an icon. Icon-only by default (the label becomes the accessible
 * name and the tooltip); `showLabel` shows the label next to the icon ('inline') or under it
 * ('stacked', used by the mobile action bar).
 */
import type { ComponentPropsWithRef } from 'react'
import { Icon, type IconName } from './Icon'
import './IconButton.css'

export interface IconButtonProps extends Omit<ComponentPropsWithRef<'button'>, 'children'> {
  icon: IconName
  /** Accessible name; also the visible text when `showLabel` is set. */
  label: string
  showLabel?: false | 'inline' | 'stacked'
  variant?: 'glass' | 'ghost' | 'primary'
  iconSize?: number
}

export function IconButton({
  icon,
  label,
  showLabel = false,
  variant = 'glass',
  iconSize = 20,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const classes = [
    'btn',
    'icon-btn',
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
      <Icon name={icon} size={iconSize} />
      {showLabel && <span className="icon-btn-label">{label}</span>}
    </button>
  )
}
