import { afterEach, describe, expect, it } from 'vitest'
import { mockMatchMedia, prefersReducedMotion } from '../mentor/testing'
import { mateFinaleMs, mateSlideMs } from './finale'

const TOKENS = { '--dur-instant': '80ms', '--dur-move': '180ms', '--dur-medium': '280ms', '--dur-slow': '520ms' }

function setTokens(values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) document.documentElement.style.setProperty(name, value)
}

afterEach(() => {
  document.documentElement.removeAttribute('style')
  Reflect.deleteProperty(window, 'matchMedia')
})

describe('Checkmate finale timing', () => {
  it('lasts until the last of the three waves is over, so the dialog never covers it', () => {
    mockMatchMedia(() => false)
    setTokens(TOKENS)
    // The slow slide: 2.5 × --dur-move.
    expect(mateSlideMs()).toBe(450)
    // The last wave starts 2 × --dur-medium after the first (BoardView.css), and lasts
    // 1.4 × (--dur-slow + --dur-medium + --dur-instant): 450 + 560 + 1232.
    expect(mateFinaleMs()).toBeCloseTo(2242)
  })

  it('is nothing with reduced motion', () => {
    mockMatchMedia(prefersReducedMotion)
    setTokens(TOKENS)
    expect(mateSlideMs()).toBe(0)
    expect(mateFinaleMs()).toBe(0)
  })
})
