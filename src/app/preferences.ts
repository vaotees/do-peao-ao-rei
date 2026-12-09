/**
 * App-wide preferences: color theme and sound. Persisted in localStorage under 'dpr.prefs' as
 * JSON ({"theme": "night" | "light", "muted": boolean}); index.html reads the same key before
 * the first paint, so the right theme shows up immediately. Unknown keys are kept as they are.
 *
 * A tiny external store: every component using usePreferences() sees the same value, and changes
 * made in another tab arrive through the 'storage' event.
 */
import { useSyncExternalStore } from 'react'

export type Theme = 'night' | 'light'

export interface Preferences {
  theme: Theme
  /** Sound effects off (stage 4). */
  muted: boolean
}

export const PREFERENCES_KEY = 'dpr.prefs'

export const DEFAULT_PREFERENCES: Preferences = Object.freeze({ theme: 'night', muted: false })

// ---------------------------------------------------------------------------------------------
// Storage (falls back to memory when localStorage is blocked or full)

let memoryRaw: string | null = null
let storageFailed = false

function readRaw(): string | null {
  if (storageFailed) return memoryRaw
  try {
    return window.localStorage.getItem(PREFERENCES_KEY)
  } catch {
    storageFailed = true
    return memoryRaw
  }
}

function writeRaw(raw: string): void {
  memoryRaw = raw
  try {
    window.localStorage.setItem(PREFERENCES_KEY, raw)
  } catch {
    storageFailed = true
  }
}

function parseObject(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const data: unknown = JSON.parse(raw)
    return typeof data === 'object' && data !== null && !Array.isArray(data) ? (data as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** Reads preferences from their JSON form, ignoring anything invalid. */
export function parsePreferences(raw: string | null): Preferences {
  const data = parseObject(raw)
  return {
    theme: data.theme === 'light' ? 'light' : DEFAULT_PREFERENCES.theme,
    muted: data.muted === true,
  }
}

// ---------------------------------------------------------------------------------------------
// Store

let cache: { raw: string | null; value: Preferences } | null = null
const listeners = new Set<() => void>()

export function getPreferences(): Preferences {
  const raw = readRaw()
  if (!cache || cache.raw !== raw) cache = { raw, value: parsePreferences(raw) }
  return cache.value
}

/** Applies the theme to <html data-theme> and to the browser UI color (mobile address bar). */
export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (root.dataset.theme !== theme) root.dataset.theme = theme
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  const background = getComputedStyle(root).getPropertyValue('--color-bg').trim()
  if (meta && background) meta.content = background
}

export function updatePreferences(patch: Partial<Preferences>): Preferences {
  const next: Preferences = { ...getPreferences(), ...patch }
  writeRaw(JSON.stringify({ ...parseObject(readRaw()), theme: next.theme, muted: next.muted }))
  applyTheme(next.theme)
  for (const listener of listeners) listener()
  return next
}

export function setTheme(theme: Theme): void {
  updatePreferences({ theme })
}

export function toggleTheme(): void {
  setTheme(getPreferences().theme === 'night' ? 'light' : 'night')
}

export function setMuted(muted: boolean): void {
  updatePreferences({ muted })
}

export function toggleMuted(): void {
  setMuted(!getPreferences().muted)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === PREFERENCES_KEY || event.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export interface PreferencesApi {
  preferences: Preferences
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setMuted: (muted: boolean) => void
  toggleMuted: () => void
}

export function usePreferences(): PreferencesApi {
  const preferences = useSyncExternalStore(subscribe, getPreferences, () => DEFAULT_PREFERENCES)
  return { preferences, setTheme, toggleTheme, setMuted, toggleMuted }
}
