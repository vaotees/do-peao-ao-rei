/**
 * Polite screen-reader announcement of the mentor's messages (render the result with
 * <LiveRegion />). Each new message (a new object) is announced once, prefixed with "Mentor:".
 * When the message goes away the region is emptied: after a viewer switch (hot-seat) the
 * previous player's words must not stay readable in the DOM.
 */
import { useEffect, useRef } from 'react'
import type { MentorMessage } from '../../coach/types'
import { useAnnouncer, type Announcement } from '../components/useAnnouncer'

export function useMentorAnnouncement(message: MentorMessage | null): Announcement {
  const { announcement, announce } = useAnnouncer()
  const last = useRef<MentorMessage | null>(null)
  useEffect(() => {
    if (message === last.current) return
    last.current = message
    announce(message ? `Mentor: ${message.text}` : '')
  }, [message, announce])
  return announcement
}
