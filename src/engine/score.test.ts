import { describe, expect, it } from 'vitest'
import { MATE_CP, isMatedScore, negateScore, scoreToCp, toWhitePerspective, whiteBarFraction } from './score'

describe('score helpers', () => {
  it('orders mates above any material advantage and prefers faster mates', () => {
    expect(scoreToCp({ kind: 'mate', moves: 1 })).toBeGreaterThan(scoreToCp({ kind: 'mate', moves: 3 }))
    expect(scoreToCp({ kind: 'mate', moves: 5 })).toBeGreaterThan(scoreToCp({ kind: 'cp', value: 5000 }))
    expect(scoreToCp({ kind: 'mate', moves: -2 })).toBeLessThan(scoreToCp({ kind: 'cp', value: -5000 }))
    expect(scoreToCp({ kind: 'mate', moves: -5 })).toBeGreaterThan(scoreToCp({ kind: 'mate', moves: -1 }))
    expect(scoreToCp({ kind: 'mate', moves: 0 })).toBe(-MATE_CP)
  })

  it('negates scores and converts to White perspective', () => {
    expect(negateScore({ kind: 'cp', value: 40 })).toEqual({ kind: 'cp', value: -40 })
    expect(negateScore({ kind: 'mate', moves: 2 })).toEqual({ kind: 'mate', moves: -2 })
    expect(toWhitePerspective({ kind: 'cp', value: 40 }, 'w')).toEqual({ kind: 'cp', value: 40 })
    expect(toWhitePerspective({ kind: 'cp', value: 40 }, 'b')).toEqual({ kind: 'cp', value: -40 })
    // Black to move and checkmated -> winning for White.
    expect(scoreToCp(toWhitePerspective({ kind: 'mate', moves: 0 }, 'b'))).toBeGreaterThan(MATE_CP / 2)
  })

  it('detects mated scores', () => {
    expect(isMatedScore({ kind: 'mate', moves: -1 })).toBe(true)
    expect(isMatedScore({ kind: 'mate', moves: 0 })).toBe(true)
    expect(isMatedScore({ kind: 'mate', moves: 2 })).toBe(false)
    expect(isMatedScore({ kind: 'cp', value: -900 })).toBe(false)
  })

  it('maps evaluations to a 0..1 advantage bar for White', () => {
    expect(whiteBarFraction({ kind: 'cp', value: 0 })).toBeCloseTo(0.5)
    expect(whiteBarFraction({ kind: 'cp', value: 400 })).toBeGreaterThan(0.85)
    expect(whiteBarFraction({ kind: 'cp', value: -400 })).toBeLessThan(0.15)
    expect(whiteBarFraction({ kind: 'mate', moves: 3 })).toBe(1)
    expect(whiteBarFraction({ kind: 'mate', moves: -3 })).toBe(0)
  })
})
