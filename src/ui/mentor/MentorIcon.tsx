/**
 * Line icons the mentor needs that the shared Icon set lacks. Same grid and look as
 * src/ui/components/Icon.tsx (24×24, 2px round strokes, currentColor, class "icon"), so the
 * stage-1 styles that color `.icon` apply to them too. Always decorative.
 */
import type { ReactNode } from 'react'

export type MentorIconName =
  | 'hint'
  | 'mentor'
  | 'lock'
  | 'sliders'
  | 'handover'
  | 'sparkle'
  | 'check'
  | 'alert'
  | 'info'
  | 'star'

const PATHS: Record<MentorIconName, ReactNode> = {
  // Light bulb: "Dica".
  hint: (
    <>
      <path d="M9.5 18.5h5" />
      <path d="M10.5 21.5h3" />
      <path d="M12 2.75a6.25 6.25 0 0 0-3.9 11.13c.84.67 1.4 1.62 1.4 2.62h5c0-1 .56-1.95 1.4-2.62A6.25 6.25 0 0 0 12 2.75z" />
    </>
  ),
  // Speech bubble with a spark of light inside: the mentor talks.
  mentor: (
    <>
      <path d="M12 3.5c4.97 0 8.5 3.36 8.5 7.5s-3.53 7.5-8.5 7.5c-1.1 0-2.15-.16-3.1-.46L4 19.75l1.35-3.85A7.13 7.13 0 0 1 3.5 11c0-4.14 3.53-7.5 8.5-7.5z" />
      <path d="M12 7.2l1.05 2.75L15.8 11l-2.75 1.05L12 14.8l-1.05-2.75L8.2 11l2.75-1.05z" fill="currentColor" strokeWidth={1} />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5v-3a4 4 0 0 1 8 0v3" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </>
  ),
  // A phone and an arrow: pass the device to the other player.
  handover: (
    <>
      <rect x="3.5" y="3" width="10" height="18" rx="2.5" />
      <path d="M7.5 17.5h2" />
      <path d="M16 12h5" />
      <path d="m18.5 9.5 2.5 2.5-2.5 2.5" />
    </>
  ),
  sparkle: (
    <path d="M12 4.5l1.75 4.75L18.5 11l-4.75 1.75L12 17.5l-1.75-4.75L5.5 11l4.75-1.75z" fill="currentColor" strokeWidth={1.5} />
  ),
  check: <path d="m5.5 12.5 4 4 9-9.5" />,
  alert: (
    <>
      <path d="M12 6.5v7" />
      <path d="M12 17.5h.01" />
    </>
  ),
  info: (
    <>
      <path d="M12 11v6" />
      <path d="M12 7.25h.01" />
    </>
  ),
  star: (
    <path d="M12 3.5l2.6 5.3 5.9.85-4.25 4.15 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.65l5.9-.85z" />
  ),
}

export interface MentorIconProps {
  name: MentorIconName
  /** CSS size (width = height). */
  size?: number | string
  className?: string
}

export function MentorIcon({ name, size = 20, className }: MentorIconProps) {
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
