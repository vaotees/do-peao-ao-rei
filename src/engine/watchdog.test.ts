import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startWatchdog } from './watchdog'

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('startWatchdog', () => {
  it('expires once, after its duration', () => {
    const onExpire = vi.fn()
    startWatchdog(1_000, onExpire)
    vi.advanceTimersByTime(999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(10_000)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('starts over on restart(), optionally with a new duration', () => {
    const onExpire = vi.fn()
    const watchdog = startWatchdog(1_000, onExpire)
    vi.advanceTimersByTime(900)
    watchdog.restart()
    vi.advanceTimersByTime(900)
    watchdog.restart(5_000)
    vi.advanceTimersByTime(4_999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('never expires after stop()', () => {
    const onExpire = vi.fn()
    const watchdog = startWatchdog(1_000, onExpire)
    watchdog.stop()
    setVisibility('hidden')
    setVisibility('visible')
    vi.advanceTimersByTime(10_000)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('does not count time spent hidden, and gives a full window after coming back', () => {
    const onExpire = vi.fn()
    startWatchdog(1_000, onExpire)
    vi.advanceTimersByTime(500)
    setVisibility('hidden')
    vi.advanceTimersByTime(30_000)
    expect(onExpire).not.toHaveBeenCalled()
    setVisibility('visible')
    vi.advanceTimersByTime(999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledTimes(1)
  })

  it('treats a "freeze" or a timer that fires late as a suspension', () => {
    const frozen = vi.fn()
    startWatchdog(1_000, frozen)
    document.dispatchEvent(new Event('freeze'))
    vi.advanceTimersByTime(1_000)
    expect(frozen).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1_000)
    expect(frozen).toHaveBeenCalledTimes(1)

    const late = vi.fn()
    startWatchdog(1_000, late)
    vi.setSystemTime(Date.now() + 60_000) // the clock jumped while nothing ran
    vi.advanceTimersByTime(1_000)
    expect(late).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1_000)
    expect(late).toHaveBeenCalledTimes(1)
  })
})
