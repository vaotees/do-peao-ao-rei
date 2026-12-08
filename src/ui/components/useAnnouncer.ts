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
