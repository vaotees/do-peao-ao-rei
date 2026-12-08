import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HeroBoard } from './HeroBoard'
import { HERO_FEN, heroCell, heroPieces } from './heroPosition'

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

function setPageHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'matchMedia')
  Reflect.deleteProperty(document, 'visibilityState')
  Reflect.deleteProperty(window, 'IntersectionObserver')
})

const hero = () => document.querySelector<HTMLElement>('.hero3d')!

describe('HeroBoard', () => {
  it('stands every piece of its position on the board, hidden from assistive tech', () => {
    render(<HeroBoard />)
    expect(hero().getAttribute('aria-hidden')).toBe('true')
    const pieces = heroPieces(HERO_FEN)
    expect(pieces).toHaveLength(26)
    expect(document.querySelectorAll('.hero3d-piece')).toHaveLength(pieces.length)
    expect(document.querySelectorAll('.hero3d-piece .hero3d-glyph')).toHaveLength(pieces.length)
    // Both kings castled kingside.
    expect(pieces.filter((piece) => piece.type === 'k').map((piece) => piece.square)).toEqual(['g8', 'g1'])
  })

  it('maps squares to the grid with White at the bottom', () => {
    expect(heroCell('a8')).toEqual({ col: 0, row: 0 })
    expect(heroCell('h1')).toEqual({ col: 7, row: 7 })
    expect(heroCell('e4')).toEqual({ col: 4, row: 4 })
  })

  it('turns while the page is visible, and pauses while the tab is hidden', () => {
    render(<HeroBoard />)
    expect(hero().dataset.motion).toBe('turning')
    expect(hero().dataset.playing).toBe('true')
    setPageHidden(true)
    expect(hero().dataset.playing).toBe('false')
    setPageHidden(false)
    expect(hero().dataset.playing).toBe('true')
  })

  it('pauses while the board is off screen', () => {
    let notify: IntersectionObserverCallback = () => {}
    window.IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback) {
        notify = callback
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver
    render(<HeroBoard />)
    const entry = (isIntersecting: boolean) => [{ isIntersecting } as IntersectionObserverEntry]
    act(() => notify(entry(false), {} as IntersectionObserver))
    expect(hero().dataset.playing).toBe('false')
    act(() => notify(entry(true), {} as IntersectionObserver))
    expect(hero().dataset.playing).toBe('true')
  })

  it('stands still, nicely angled, under prefers-reduced-motion', () => {
    mockReducedMotion(true)
    render(<HeroBoard />)
    expect(hero().dataset.motion).toBe('still')
    expect(hero().dataset.playing).toBe('false')
  })
})
