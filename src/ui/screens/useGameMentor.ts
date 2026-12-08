/**
 * The game screen's side of the private mentor (useMentor does the work): who the players on
 * this device are, who is looking now, and which of the viewer's mentor panels are open.
 *
 * - Against the computer the human is the 'solo' seat and always the viewer (also during the
 *   computer's turn and after the game ends).
 * - Two friends on one device are the 'local-w' and 'local-b' seats; the viewer is the side to
 *   move only when the hot-seat rules allow it (useHotSeat), otherwise nobody.
 * Each seat's settings are read from its own key on this device (settingsStore), never another's.
 */
import { useMemo, useRef, useState, type RefObject } from 'react'
import type { Color } from '../../game/types'
import type { MentorSettings } from '../../mentor/settings'
import { useSeatSettings } from '../../mentor/settingsStore'
import type { Seat, SeatId } from '../../mentor/types'

/** Both friends of a hot-seat game, White first. */
export const HOT_SEATS: readonly Seat[] = Object.freeze([
  Object.freeze<Seat>({ id: 'local-w', color: 'w' }),
  Object.freeze<Seat>({ id: 'local-b', color: 'b' }),
])

export interface MentorSeats {
  /** Every player on this device (the engine is prepared as soon as any of them needs it). */
  seats: readonly Seat[]
  /** Who is looking at the screen now, or null for nobody. */
  viewer: Seat | null
  /** The viewer's own settings (null without a viewer). */
  settings: MentorSettings | null
  /** The viewer wants a warning before a risky move: moves then wait for the mentor. */
  warningsOn: boolean
}

export function useMentorSeats(
  opponent: 'computer' | 'friend',
  humanColor: Color | null,
  hotSeatViewer: Color | null,
): MentorSeats {
  const seats = useMemo<readonly Seat[]>(() => {
    if (opponent === 'friend') return HOT_SEATS
    return humanColor ? [{ id: 'solo', color: humanColor }] : []
  }, [opponent, humanColor])
  const viewer =
    opponent === 'friend'
      ? (HOT_SEATS.find((seat) => seat.color === hotSeatViewer) ?? null)
      : (seats[0] ?? null)
  const settings = useSeatSettings(viewer?.id ?? null)
  return { seats, viewer, settings, warningsOn: viewer !== null && settings?.warnings === true }
}

/** An element that can take the keyboard focus right now (in the page, not inert, enabled). */
function focusable(element: Element | null | undefined): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    element.closest('[inert]') === null &&
    !(element instanceof HTMLButtonElement && element.disabled)
  )
}

/**
 * Where the focus goes when a panel closes: the first candidate that can still take it (the
 * button that opened the panel may be gone, e.g. after turning the mentor off).
 */
export function firstFocusable(...candidates: Array<Element | null | undefined>): HTMLElement | null {
  return candidates.find(focusable) ?? null
}

export interface MentorPanels {
  /** The mentor sheet (phones). */
  sheetOpen: boolean
  openSheet: () => void
  closeSheet: () => void
  /** The viewer's own mentor settings. */
  settingsOpen: boolean
  /** Opens the settings (closing the mentor sheet); `opener` should get the focus back. */
  openSettings: (opener: Element | null) => void
  closeSettings: () => void
  /** The element that opened the settings last. */
  settingsOpener: RefObject<Element | null>
  closeAll: () => void
}

/**
 * Open panels belong to the seat that opened them: when the viewer changes (a hot-seat turn,
 * the curtain) they close for good, so nobody ever sees another seat's panel.
 */
export function useMentorPanels(viewer: SeatId | null): MentorPanels {
  const [sheetFor, setSheetFor] = useState<SeatId | null>(null)
  const [settingsFor, setSettingsFor] = useState<SeatId | null>(null)
  const settingsOpener = useRef<Element | null>(null)
  if (sheetFor !== null && sheetFor !== viewer) setSheetFor(null)
  if (settingsFor !== null && settingsFor !== viewer) setSettingsFor(null)
  return {
    sheetOpen: sheetFor !== null && sheetFor === viewer,
    openSheet: () => setSheetFor(viewer),
    closeSheet: () => setSheetFor(null),
    settingsOpen: settingsFor !== null && settingsFor === viewer,
    openSettings: (opener) => {
      settingsOpener.current = opener
      setSheetFor(null)
      setSettingsFor(viewer)
    },
    closeSettings: () => setSettingsFor(null),
    settingsOpener,
    closeAll: () => {
      setSheetFor(null)
      setSettingsFor(null)
    },
  }
}
