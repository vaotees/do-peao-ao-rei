import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS, presetOf } from './settings'
import { getSeatSettings, resetSeatSettingsStore, setSeatSettings, useSeatSettings } from './settingsStore'
import { mentorStorageKey } from './storage'

describe('per-seat settings store', () => {
  beforeEach(() => {
    localStorage.clear()
    resetSeatSettingsStore()
  })
  afterEach(cleanup)

  it('starts every seat with the full mentor and keeps the same object while nothing changes', () => {
    const first = getSeatSettings('local-w')
    expect(presetOf(first)).toBe('full')
    expect(getSeatSettings('local-w')).toBe(first)
  })

  it('saves each seat on its own key and never touches the other seat', () => {
    setSeatSettings('local-w', PRESETS.off)
    expect(presetOf(getSeatSettings('local-w'))).toBe('off')
    expect(presetOf(getSeatSettings('local-b'))).toBe('full')
    expect(localStorage.getItem(mentorStorageKey('local-b'))).toBeNull()
  })

  it('re-renders the seat that changed', () => {
    const { result } = renderHook(() => ({ w: useSeatSettings('local-w'), b: useSeatSettings('local-b'), none: useSeatSettings(null) }))
    expect(result.current.none).toBeNull()
    act(() => setSeatSettings('local-b', PRESETS.discreet))
    expect(presetOf(result.current.b!)).toBe('discreet')
    expect(presetOf(result.current.w!)).toBe('full')
  })

  it('keeps settings in memory when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    setSeatSettings('solo', PRESETS.discreet)
    expect(presetOf(getSeatSettings('solo'))).toBe('discreet')
  })

  it('picks up changes saved straight through storage.ts', () => {
    expect(presetOf(getSeatSettings('solo'))).toBe('full')
    localStorage.setItem(mentorStorageKey('solo'), JSON.stringify(PRESETS.off))
    expect(presetOf(getSeatSettings('solo'))).toBe('off')
  })
})
