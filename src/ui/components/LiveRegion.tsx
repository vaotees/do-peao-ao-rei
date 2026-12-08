/**
 * Visually hidden polite live region. Rendered in a portal on <body> so it keeps announcing
 * while a modal makes the page inert (ModalLayer never marks [aria-live] elements inert).
 */
import { createPortal } from 'react-dom'
import type { Announcement } from './useAnnouncer'

export interface LiveRegionProps {
  announcement: Announcement
}

export function LiveRegion({ announcement }: LiveRegionProps) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
      {/* A new key re-creates the text node, so screen readers announce repeated sentences too. */}
      <span key={announcement.id}>{announcement.text}</span>
    </div>,
    document.body,
  )
}
