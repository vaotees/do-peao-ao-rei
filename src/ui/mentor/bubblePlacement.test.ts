// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { placeBubble } from './bubblePlacement'

const viewport = { width: 375, height: 812 }
const bubble = { width: 240, height: 100 }

describe('placeBubble', () => {
  it('goes above the term when it fits, centered on it', () => {
    const placement = placeBubble({ left: 150, top: 400, width: 60, height: 20 }, bubble, viewport)
    expect(placement.side).toBe('above')
    expect(placement.top).toBe(400 - 10 - 100)
    expect(placement.left).toBe(180 - 120)
    expect(placement.arrowLeft).toBe(120)
  })

  it('goes below when there is no room above', () => {
    const placement = placeBubble({ left: 150, top: 40, width: 60, height: 20 }, bubble, viewport)
    expect(placement.side).toBe('below')
    expect(placement.top).toBe(40 + 20 + 10)
  })

  it('stays inside the viewport and keeps the arrow on the term', () => {
    const placement = placeBubble({ left: 330, top: 400, width: 40, height: 20 }, bubble, viewport)
    expect(placement.left + bubble.width).toBeLessThanOrEqual(viewport.width - 12)
    expect(placement.arrowLeft).toBeGreaterThan(bubble.width / 2)
    expect(placement.arrowLeft).toBeLessThanOrEqual(bubble.width - 18)
    const left = placeBubble({ left: 0, top: 400, width: 30, height: 20 }, bubble, viewport)
    expect(left.left).toBe(12)
    expect(left.arrowLeft).toBe(18)
  })
})
