/**
 * Reactive per-seat mentor settings, on top of storage.ts (localStorage, this device only).
 * Each seat reads and writes only its own entry. The private settings screen and the mentor hook
 * share this store, so a change made on that screen reaches the mentor at once.
 * When localStorage is blocked (private mode, full quota) the settings still apply for this
 * session: they are kept in memory.
 */
import { useCallback, useSyncExternalStore } from 'react'
import { MENTOR_FEATURES, type MentorSettings } from './settings'
import { MENTOR_KEY_PREFIX, loadMentorSettings, mentorStorageKey, saveMentorSettings } from './storage'
import type { SeatId } from './types'

interface Entry {
  /** Raw stored value the settings were read from (null = nothing stored or no storage). */
  raw: string | null
  settings: MentorSettings
}

const entries = new Map<SeatId, Entry>()
/** Settings that could not be persisted (storage blocked): they win for this session. */
const memoryOnly = new Map<SeatId, MentorSettings>()
const listeners = new Set<() => void>()

function readRaw(seat: SeatId): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(mentorStorageKey(seat)) : null
  } catch {
    return null
  }
}

function normalize(settings: MentorSettings): MentorSettings {
  return Object.freeze(Object.fromEntries(MENTOR_FEATURES.map((f) => [f, settings[f] === true]))) as MentorSettings
}

const sameSettings = (a: MentorSettings, b: MentorSettings) => MENTOR_FEATURES.every((f) => a[f] === b[f])

/** The seat's current settings. Same object until they change (safe for useSyncExternalStore). */
export function getSeatSettings(seat: SeatId): MentorSettings {
  const kept = memoryOnly.get(seat)
  if (kept) return kept
  const raw = readRaw(seat)
  const entry = entries.get(seat)
  if (entry && entry.raw === raw) return entry.settings
  const settings = normalize(loadMentorSettings(seat))
  entries.set(seat, { raw, settings })
  return settings
}

/** Saves the seat's settings (this device only) and notifies every subscriber. */
export function setSeatSettings(seat: SeatId, settings: MentorSettings): void {
  const clean = normalize(settings)
  saveMentorSettings(seat, clean)
  if (sameSettings(loadMentorSettings(seat), clean)) {
    memoryOnly.delete(seat)
    entries.set(seat, { raw: readRaw(seat), settings: clean })
  } else {
    memoryOnly.set(seat, clean)
  }
  for (const listener of listeners) listener()
}

function onStorage(event: StorageEvent): void {
  // Another tab changed a seat's settings.
  if (event.key === null || event.key.startsWith(MENTOR_KEY_PREFIX)) {
    for (const listener of listeners) listener()
  }
}

export function subscribeSeatSettings(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

/** React: the settings of one seat (null seat = null), re-rendering when they change. */
export function useSeatSettings(seat: SeatId | null): MentorSettings | null {
  const getSnapshot = useCallback(() => (seat ? getSeatSettings(seat) : null), [seat])
  return useSyncExternalStore(subscribeSeatSettings, getSnapshot, getSnapshot)
}

/** Tests only: forgets cached and in-memory settings. */
export function resetSeatSettingsStore(): void {
  entries.clear()
  memoryOnly.clear()
}
