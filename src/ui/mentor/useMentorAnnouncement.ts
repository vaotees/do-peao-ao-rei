/**
 * Polite screen-reader announcement of the mentor's messages (render the result with
 * <LiveRegion />). Each new message (a new object) is announced once, prefixed with "Mentor:".
 * When the message goes away the region is emptied: after a viewer switch (hot-seat) the
 * previous player's words must not stay readable in the DOM. While `quiet` (the game screen is
 * hidden behind another screen) it says nothing, and what came meanwhile is not repeated later.
 */
import { useEffect, useRef } from 'react'
import type { MentorMessage } from '../../coach/types'
import { useAnnouncer, useQuietAnnouncement, type Announcement } from '../components/useAnnouncer'

export function useMentorAnnouncement(message: MentorMessage | null, quiet = false): Announcement {
  const { announcement, announce } = useAnnouncer()
  const last = useRef<MentorMessage | null>(null)
  useEffect(() => {
    if (message === last.current) return
    last.current = message
    announce(message ? `Mentor: ${message.text}` : '')
  }, [message, announce])
  return useQuietAnnouncement(announcement, quiet)
}
