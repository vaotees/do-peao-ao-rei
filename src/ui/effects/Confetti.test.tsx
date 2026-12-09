import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Confetti } from './Confetti'
import { CONFETTI_COLOR_TOKENS } from './confettiColors'
import { BURST_DURATION_MS } from './confettiPhysics'

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

/** A 2D context that records what is drawn (jsdom has no canvas); each frame starts with a clear. */
function mockCanvas() {
  const draws = { rects: 0, arcs: 0, clears: 0 }
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return {
      canvas: this,
      globalAlpha: 1,
      fillStyle: '',
      setTransform: () => {},
      clearRect: () => {
        draws.clears++
      },
      beginPath: () => {},
      fill: () => {},
      fillRect: () => {
        draws.rects++
      },
      arc: () => {
        draws.arcs++
      },
    } as unknown as CanvasRenderingContext2D
  } as unknown as typeof HTMLCanvasElement.prototype.getContext)
  return { draws, getContext }
}

const canvas = () => document.body.querySelector('canvas.confetti')

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(window, 'matchMedia')
  document.documentElement.removeAttribute('style')
})

describe('Confetti', () => {
  it('draws nothing while inactive', () => {
    mockReducedMotion(false)
    const { getContext } = mockCanvas()
    const onDone = vi.fn()
    render(<Confetti active={false} onDone={onDone} />)
    act(() => {
      vi.advanceTimersByTime(BURST_DURATION_MS + 500)
    })
    expect(canvas()).toBeNull()
    expect(getContext).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('fires one burst on a full-screen canvas, hidden from assistive tech, then cleans up', () => {
    mockReducedMotion(false)
    const { draws } = mockCanvas()
    // The colors come from the palette tokens (tokens.css is not loaded in tests).
    for (const token of CONFETTI_COLOR_TOKENS) document.documentElement.style.setProperty(token, 'rgb(240, 200, 104)')
    const onDone = vi.fn()
    render(<Confetti active onDone={onDone} />)

    const element = canvas()
    expect(element).not.toBeNull()
    expect(element?.getAttribute('aria-hidden')).toBe('true')
    expect(element?.parentElement).toBe(document.body)

    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(draws.rects + draws.arcs).toBeGreaterThan(0)
    expect(onDone).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(BURST_DURATION_MS)
    })
    expect(canvas()).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(1)

    // One burst only: nothing more happens while `active` stays true.
    act(() => {
      vi.advanceTimersByTime(BURST_DURATION_MS * 2)
    })
    expect(canvas()).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('fires again each time it is switched back on', () => {
    mockReducedMotion(false)
    mockCanvas()
    const onDone = vi.fn()
    const { rerender } = render(<Confetti active onDone={onDone} />)
    act(() => {
      vi.advanceTimersByTime(BURST_DURATION_MS + 200)
    })
    expect(onDone).toHaveBeenCalledTimes(1)

    rerender(<Confetti active={false} onDone={onDone} />)
    rerender(<Confetti active onDone={onDone} />)
    expect(canvas()).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(BURST_DURATION_MS + 200)
    })
    expect(canvas()).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(2)
  })

  it('follows the screen when the phone turns or the window is resized mid-burst', () => {
    mockReducedMotion(false)
    const { draws } = mockCanvas()
    for (const token of CONFETTI_COLOR_TOKENS) document.documentElement.style.setProperty(token, 'rgb(240, 200, 104)')
    vi.stubGlobal('devicePixelRatio', 2)
    vi.stubGlobal('innerWidth', 375)
    vi.stubGlobal('innerHeight', 812)
    /** Pieces drawn (on screen) per frame, over the next 100 ms. */
    const drawnPerFrame = () => {
      const pieces = draws.rects + draws.arcs
      const frames = draws.clears
      act(() => {
        vi.advanceTimersByTime(100)
      })
      return (draws.rects + draws.arcs - pieces) / (draws.clears - frames)
    }
    try {
      render(<Confetti active />)
      const element = canvas() as HTMLCanvasElement
      expect([element.width, element.height]).toEqual([750, 1624])
      act(() => {
        vi.advanceTimersByTime(300)
      })
      const onScreen = drawnPerFrame()
      expect(onScreen).toBeGreaterThan(0)
      // Turned sideways: the canvas follows, in device pixels, so the paper is never stretched,
      // and the paper keeps its place on the screen instead of ending up below the new bottom.
      vi.stubGlobal('innerWidth', 812)
      vi.stubGlobal('innerHeight', 375)
      act(() => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(canvas()).toBe(element)
      expect([element.width, element.height]).toEqual([1624, 750])
      expect(drawnPerFrame()).toBeGreaterThanOrEqual(onScreen * 0.9)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('removes the confetti at once when switched off mid-burst', () => {
    mockReducedMotion(false)
    mockCanvas()
    const { rerender } = render(<Confetti active />)
    expect(canvas()).not.toBeNull()
    rerender(<Confetti active={false} />)
    expect(canvas()).toBeNull()
  })

  it('draws nothing under prefers-reduced-motion, and is done right away', () => {
    mockReducedMotion(true)
    const { getContext } = mockCanvas()
    const onDone = vi.fn()
    render(<Confetti active onDone={onDone} />)
    expect(canvas()).toBeNull()
    expect(getContext).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('gives up quietly where canvas drawing is not available', () => {
    mockReducedMotion(false)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const onDone = vi.fn()
    render(<Confetti active onDone={onDone} />)
    expect(canvas()).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})
