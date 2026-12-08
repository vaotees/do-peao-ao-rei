/**
 * Minimal line icon set (24×24 grid, 2px round strokes, currentColor).
 * Icons are always decorative: the accessible name lives on the control that uses them.
 */
import type { ReactNode } from 'react'

export type IconName =
  | 'undo'
  | 'flip'
  | 'menu'
  | 'plus'
  | 'sun'
  | 'moon'
  | 'chevron-down'
  | 'close'
  | 'list'
  | 'replay'
  | 'eye'
  | 'computer'
  | 'users'
  | 'dice'
  | 'check'
  | 'sound-on'
  | 'sound-off'

const PATHS: Record<IconName, ReactNode> = {
  undo: (
    <>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </>
  ),
  flip: (
    <>
      <path d="m3 16 4 4 4-4" />
      <path d="M7 20V4" />
      <path d="m21 8-4-4-4 4" />
      <path d="M17 4v16" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
    </>
  ),
  moon: <path d="M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a7.5 7.5 0 0 0 10 10z" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
    </>
  ),
  replay: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
      <path d="M3.5 3.5v5h5" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  computer: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M17.6 14.3A6 6 0 0 1 21 20" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3.5" />
      <g fill="currentColor" stroke="none">
        <circle cx="9" cy="9" r="1.4" />
        <circle cx="15" cy="9" r="1.4" />
        <circle cx="12" cy="12" r="1.4" />
        <circle cx="9" cy="15" r="1.4" />
        <circle cx="15" cy="15" r="1.4" />
      </g>
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  // A speaker with its waves (sound on) or with a cross (sound off): they show the current state.
  'sound-on': (
    <>
      <path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 19z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </>
  ),
  'sound-off': (
    <>
      <path d="M11 5 6.5 9H4a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h2.5L11 19z" />
      <path d="m16 9.5 5 5M21 9.5l-5 5" />
    </>
  ),
}

export interface IconProps {
  name: IconName
  /** CSS size (width = height). */
  size?: number | string
  className?: string
}

export function Icon({ name, size = 20, className }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
