/** State for a polite screen-reader announcement (render it with <LiveRegion />). */
import { useCallback, useState } from 'react'

export interface Announcement {
  /** Changes on every call, so the same sentence can be announced twice in a row. */
  id: number
  text: string
}

export function useAnnouncer(): { announcement: Announcement; announce: (text: string) => void } {
  const [announcement, setAnnouncement] = useState<Announcement>({ id: 0, text: '' })
  const announce = useCallback((text: string) => {
    setAnnouncement((previous) => ({ id: previous.id + 1, text }))
  }, [])
  return { announcement, announce }
}

/** What a live region says while it must stay quiet: nothing. */
export const QUIET: Announcement = { id: -1, text: '' }

/**
 * `announcement`, or nothing while `quiet` (its screen is hidden while another one shows): the
 * region empties at once, and what was said meanwhile is not repeated when it may speak again,
 * only what comes after.
 */
export function useQuietAnnouncement(announcement: Announcement, quiet: boolean): Announcement {
  const [quietThrough, setQuietThrough] = useState(-1)
  if (quiet && quietThrough !== announcement.id) setQuietThrough(announcement.id)
  return !quiet && announcement.id > quietThrough ? announcement : QUIET
}
