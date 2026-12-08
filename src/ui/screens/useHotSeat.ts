/**
 * Two friends on one device ("hot-seat"): the private mentor setup at the start of every game
 * and the curtain between turns. It decides whose private help may show right now.
 *
 * - Every game between friends starts with the private setup (PrivateMentorSetup): until both
 *   players chose their mentor, the board stays covered and nobody gets help.
 * - Curtain on (the default; the choice is remembered on this device, and it is a shared choice,
 *   not a private one): the curtain covers the screen whenever the side to move has not lifted
 *   it yet. So it comes right after the setup (White starts, and Black held the device last),
 *   after every move and after an undo that changes the side to move, an undo out of a finished
 *   game included (the end forgets every lift). After a move it waits for
 *   the piece to land (one duration token, so reduced motion removes the wait), but the help of
 *   the player who moved is gone at once, and the board takes no input meanwhile.
 * - The viewer is the side to move, but only when the setup is done, the game is not over, and
 *   the curtain is off or was lifted by that side. Otherwise nobody sees any help.
 */
import { useEffect, useState } from 'react'
import type { Color } from '../../game/types'
import { setSeatSettings } from '../../mentor/settingsStore'
import { readDurationToken } from '../components/usePresence'
import type { PrivateMentorSetupResult } from '../mentor/PrivateMentorSetup'

/** Where this device remembers the curtain choice (shared by both players, so not private). */
export const CURTAIN_CHOICE_KEY = 'xv.hotseat.curtain'

/** The curtain choice made last time on this device (default: on). */
export function readCurtainChoice(): boolean {
  try {
    return window.localStorage.getItem(CURTAIN_CHOICE_KEY) !== 'false'
  } catch {
    return true
  }
}

function saveCurtainChoice(on: boolean): void {
  try {
    window.localStorage.setItem(CURTAIN_CHOICE_KEY, String(on))
  } catch {
    // Storage blocked: the choice still applies to this game.
  }
}

/** How long the curtain waits for the move to land on the board. */
function curtainDelayMs(): number {
  return readDurationToken('--dur-medium', 280)
}

export interface HotSeatInput {
  /** A game between two friends on this device (otherwise everything here is off). */
  active: boolean
  /** Changes with every new game: the setup runs again. */
  gameId: number
  /** Side to move. */
  turn: Color
  /** The game is over. */
  over: boolean
}

export interface HotSeat {
  /** The private setup covers the game screen. */
  setupOpen: boolean
  /** The curtain covers the screen now. */
  curtainOpen: boolean
  /** The board takes no input: the setup is open, or the curtain is up or about to come up. */
  locked: boolean
  /** Side whose private help may show now, or null for nobody. */
  viewerColor: Color | null
  /** Both players chose: each seat's settings are saved on its own, then the game starts. */
  completeSetup: (result: PrivateMentorSetupResult) => void
  /** The side to move lifted the curtain. */
  liftCurtain: () => void
}

export function useHotSeat({ active, gameId, turn, over }: HotSeatInput): HotSeat {
  const [setupDoneFor, setSetupDoneFor] = useState<number | null>(null)
  const [curtainOn, setCurtainOn] = useState(true)
  const [liftedFor, setLiftedFor] = useState<{ gameId: number; color: Color } | null>(null)
  // The curtain shows once the move had time to land (or at once, right after the setup).
  const [coverReady, setCoverReady] = useState(false)

  const setupDone = active && setupDoneFor === gameId
  // The end of the game forgets who lifted the curtain last: "Desfazer" from the final position
  // gives the turn back to the side that made the last move, and its help must wait for the
  // curtain again (whoever holds the device now, e.g. after the other player's summary).
  if (over && liftedFor !== null) setLiftedFor(null)
  const lifted = !over && liftedFor !== null && liftedFor.gameId === gameId && liftedFor.color === turn
  const wantsCover = setupDone && curtainOn && !over && !lifted
  if (!wantsCover && coverReady) setCoverReady(false)

  useEffect(() => {
    if (!wantsCover || coverReady) return
    const timer = window.setTimeout(() => setCoverReady(true), curtainDelayMs())
    return () => window.clearTimeout(timer)
  }, [wantsCover, coverReady])

  return {
    setupOpen: active && !setupDone,
    curtainOpen: wantsCover && coverReady,
    locked: active && (!setupDone || wantsCover),
    viewerColor: setupDone && !over && (!curtainOn || lifted) ? turn : null,
    completeSetup: ({ curtain, settings }) => {
      setSeatSettings('local-w', settings.w)
      setSeatSettings('local-b', settings.b)
      saveCurtainChoice(curtain)
      setCurtainOn(curtain)
      setSetupDoneFor(gameId)
      setLiftedFor(null)
      // Nothing to let land: the curtain replaces the setup at once.
      setCoverReady(curtain)
    },
    liftCurtain: () => setLiftedFor({ gameId, color: turn }),
  }
}
