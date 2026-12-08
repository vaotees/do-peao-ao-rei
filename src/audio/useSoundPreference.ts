/**
 * The bridge between the "sons" preference (app/preferences.ts) and the app-wide player
 * (sounds.ts):
 * - useSoundPreference(), used once by the app: keeps the player muted or not as the preference
 *   says (a change made in another tab included), and unlocks audio on every user gesture, as
 *   browsers require;
 * - useSoundToggle(), for the switches (top bar, the game's menu on phones).
 */
import { useCallback, useEffect } from 'react'
import { getPreferences, setMuted, usePreferences } from '../app/preferences'
import { sounds } from './sounds'

/**
 * Events that count as a user gesture for audio (the HTML "activation" events, plus the ones
 * older Safari waits for). Unlocking is cheap once the context runs.
 */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const

/**
 * Whether the browser lets audio start from this event. A finger's (or a pen's) pointerdown and
 * the Esc key give no permission: audio created then could not start (the browser only logs a
 * warning), so the finger's pointerup unlocks it instead.
 */
function grantsAudio(event: Event): boolean {
  if (event.type === 'pointerdown') return (event as PointerEvent).pointerType === 'mouse'
  if (event.type === 'keydown') return (event as KeyboardEvent).key !== 'Escape'
  return true
}

export function useSoundPreference(): void {
  const { preferences } = usePreferences()
  useEffect(() => {
    sounds.setMuted(preferences.muted)
  }, [preferences.muted])

  useEffect(() => {
    const unlock = (event: Event) => {
      if (grantsAudio(event)) sounds.unlock()
    }
    for (const type of GESTURES) window.addEventListener(type, unlock, { capture: true, passive: true })
    return () => {
      for (const type of GESTURES) window.removeEventListener(type, unlock, { capture: true })
    }
  }, [])
}

export interface SoundToggle {
  soundOn: boolean
  toggleSound: () => void
}

export function useSoundToggle(): SoundToggle {
  const { preferences } = usePreferences()
  const toggleSound = useCallback(() => {
    const muted = !getPreferences().muted
    setMuted(muted)
    // At once, inside the gesture (the app's effect follows the preference too): turning the
    // sound on can then start audio, and a soft "tock" says it is on.
    sounds.setMuted(muted)
    if (!muted) {
      sounds.unlock()
      sounds.play('move')
    }
  }, [])
  return { soundOn: !preferences.muted, toggleSound }
}
