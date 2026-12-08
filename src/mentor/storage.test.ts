import { beforeEach, describe, expect, it } from 'vitest'
import { PRESETS, presetOf } from './settings'
import { loadMentorSettings, mentorStorageKey, saveMentorSettings } from './storage'

describe('mentor settings storage (per seat)', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to the full mentor', () => {
    expect(presetOf(loadMentorSettings('solo'))).toBe('full')
  })

  it('saves and loads each seat independently', () => {
    saveMentorSettings('local-w', PRESETS.off)
    saveMentorSettings('local-b', PRESETS.discreet)
    expect(presetOf(loadMentorSettings('local-w'))).toBe('off')
    expect(presetOf(loadMentorSettings('local-b'))).toBe('discreet')
    expect(localStorage.getItem(mentorStorageKey('local-w'))).not.toContain('discreet')
  })

  it('recovers from corrupted or partial values', () => {
    localStorage.setItem(mentorStorageKey('solo'), '{not json')
    expect(presetOf(loadMentorSettings('solo'))).toBe('full')
    localStorage.setItem(mentorStorageKey('solo'), JSON.stringify({ radar: true }))
    expect(presetOf(loadMentorSettings('solo'))).toBe('full')
  })

  it('identifies custom combinations', () => {
    expect(presetOf({ ...PRESETS.off, thermometer: true })).toBe('custom')
  })
})
