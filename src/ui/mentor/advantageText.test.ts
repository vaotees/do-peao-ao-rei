// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { whiteBarFraction } from '../../engine/score'
import { describeAdvantage } from './advantageText'

const cp = (value: number) => whiteBarFraction({ kind: 'cp', value })

describe('describeAdvantage', () => {
  it('reads a balanced game as "Equilibrado", with no side', () => {
    expect(describeAdvantage(0.5)).toEqual({ level: 'equal', side: null, text: 'Equilibrado' })
    expect(describeAdvantage(cp(40)).text).toBe('Equilibrado')
    expect(describeAdvantage(cp(-40)).text).toBe('Equilibrado')
  })

  it('names the side ahead and how much, in words', () => {
    expect(describeAdvantage(cp(100)).text).toBe('Vantagem pequena das Brancas')
    expect(describeAdvantage(cp(-100)).text).toBe('Vantagem pequena das Pretas')
    expect(describeAdvantage(cp(250)).text).toBe('Vantagem clara das Brancas')
    expect(describeAdvantage(cp(-600)).text).toBe('Vantagem grande das Pretas')
    expect(describeAdvantage(cp(1500)).text).toBe('Vantagem decisiva das Brancas')
    expect(describeAdvantage(whiteBarFraction({ kind: 'mate', moves: -3 })).text).toBe('Vantagem decisiva das Pretas')
  })

  it('never shows a number, and survives odd input', () => {
    for (const value of [0, 0.2, 0.5, 0.77, 1, -3, 7, Number.NaN]) {
      expect(describeAdvantage(value).text).not.toMatch(/\d/)
    }
    expect(describeAdvantage(Number.NaN).level).toBe('equal')
    expect(describeAdvantage(2).text).toBe('Vantagem decisiva das Brancas')
  })
})
