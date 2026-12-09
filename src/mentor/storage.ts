/**
 * Per-seat persistence of the private mentor settings (localStorage, this device only).
 * Each seat has its own key; reading one seat never touches another seat's key.
 */
import { MENTOR_FEATURES, PRESETS, type MentorSettings } from './settings'
import type { SeatId } from './types'

/** Prefix of every seat's key (`dpr.mentor.<seat>`). */
export const MENTOR_KEY_PREFIX = 'dpr.mentor.'

export const mentorStorageKey = (seat: SeatId) => `${MENTOR_KEY_PREFIX}${seat}`

/** Default for a new player: full help (they can lower it in one tap). */
export const DEFAULT_MENTOR_SETTINGS: MentorSettings = PRESETS.full

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

function isSettings(value: unknown): value is MentorSettings {
  if (!value || typeof value !== 'object') return false
  return MENTOR_FEATURES.every((feature) => typeof (value as Record<string, unknown>)[feature] === 'boolean')
}

export function loadMentorSettings(seat: SeatId, store: Storage | null = storage()): MentorSettings {
  try {
    const raw = store?.getItem(mentorStorageKey(seat))
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isSettings(parsed)) {
        // Keep only known features (ignore anything else stored under the key).
        return Object.fromEntries(MENTOR_FEATURES.map((f) => [f, parsed[f]])) as MentorSettings
      }
    }
  } catch {
    // Corrupted value: fall back to the default.
  }
  return { ...DEFAULT_MENTOR_SETTINGS }
}

export function saveMentorSettings(seat: SeatId, settings: MentorSettings, store: Storage | null = storage()): void {
  try {
    const clean = Object.fromEntries(MENTOR_FEATURES.map((f) => [f, settings[f] === true]))
    store?.setItem(mentorStorageKey(seat), JSON.stringify(clean))
  } catch {
    // Storage full or blocked (private mode): settings still apply for this session.
  }
}
