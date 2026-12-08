import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sounds } from './sounds'
import { useSoundPreference } from './useSoundPreference'

function App() {
  useSoundPreference()
  return null
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('useSoundPreference', () => {
  it('unlocks audio only on the gestures that let it start: a finger unlocks it when it lifts', () => {
    const unlock = vi.spyOn(sounds, 'unlock').mockImplementation(() => {})
    render(<App />)
    // A finger touching down, Esc, or a modifier key alone: audio created now could not start.
    fireEvent.pointerDown(window, { pointerType: 'touch' })
    fireEvent.keyDown(window, { key: 'Escape' })
    for (const key of ['Shift', 'Control', 'Alt', 'Meta', 'NumLock']) fireEvent.keyDown(window, { key })
    expect(unlock).not.toHaveBeenCalled()

    fireEvent.pointerUp(window, { pointerType: 'touch' })
    expect(unlock).toHaveBeenCalledTimes(1)
    fireEvent.touchEnd(window)
    fireEvent.click(window)
    fireEvent.pointerDown(window, { pointerType: 'mouse' })
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(unlock).toHaveBeenCalledTimes(5)
  })
})
