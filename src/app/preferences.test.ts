import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  applyTheme,
  getPreferences,
  parsePreferences,
  updatePreferences,
  usePreferences,
} from './preferences'

beforeEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

afterEach(cleanup)

describe('parsePreferences', () => {
  it('falls back to the defaults for missing or broken data', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('[1,2]')).toEqual(DEFAULT_PREFERENCES)
    expect(parsePreferences('{"theme":"sepia","muted":"yes"}')).toEqual({ theme: 'night', muted: false })
  })

  it('reads a saved theme and mute flag', () => {
    expect(parsePreferences('{"theme":"light","muted":true}')).toEqual({ theme: 'light', muted: true })
  })
})

describe('preferences store', () => {
  it('reads what is stored in localStorage (the same key index.html uses)', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'light' }))
    expect(getPreferences()).toEqual({ theme: 'light', muted: false })
  })

  it('saves as JSON, keeps unknown keys and applies the theme to <html>', () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ somethingElse: 42 }))
    updatePreferences({ theme: 'light' })
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({ somethingElse: 42, theme: 'light', muted: false })
    expect(document.documentElement.dataset.theme).toBe('light')
    updatePreferences({ muted: true })
    expect(getPreferences()).toEqual({ theme: 'light', muted: true })
  })

  it('applyTheme sets data-theme', () => {
    applyTheme('night')
    expect(document.documentElement.dataset.theme).toBe('night')
  })
})

describe('usePreferences', () => {
  it('shares one value between components and persists toggles', () => {
    const first = renderHook(() => usePreferences())
    const second = renderHook(() => usePreferences())
    expect(first.result.current.preferences.theme).toBe('night')

    act(() => first.result.current.toggleTheme())
    expect(first.result.current.preferences.theme).toBe('light')
    expect(second.result.current.preferences.theme).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')

    act(() => second.result.current.toggleMuted())
    expect(first.result.current.preferences.muted).toBe(true)
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toEqual({ theme: 'light', muted: true })
  })

  it('follows changes made in another tab', () => {
    const { result } = renderHook(() => usePreferences())
    act(() => {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'light' }))
      window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY }))
    })
    expect(result.current.preferences.theme).toBe('light')
  })
})
