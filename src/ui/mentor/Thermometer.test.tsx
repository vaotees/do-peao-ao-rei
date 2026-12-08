import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { whiteBarFraction } from '../../engine/score'
import { Thermometer } from './Thermometer'

afterEach(cleanup)

const meter = () => screen.getByRole('meter', { name: 'Termômetro de vantagem' })

describe('Thermometer', () => {
  it('is not rendered at all when the value is unknown or the feature is off', () => {
    const { container, rerender } = render(<Thermometer value={null} orientation="w" />)
    expect(container.innerHTML).toBe('')
    rerender(<Thermometer value={0.7} orientation="w" enabled={false} />)
    expect(container.innerHTML).toBe('')
    rerender(<Thermometer value={Number.NaN} orientation="w" />)
    expect(container.innerHTML).toBe('')
  })

  it('is a meter that speaks Portuguese words, never a raw number', () => {
    const { container, rerender } = render(<Thermometer value={0.5} orientation="w" />)
    expect(meter().getAttribute('aria-valuetext')).toBe('Equilibrado')
    expect(meter().getAttribute('aria-valuemin')).toBe('0')
    expect(meter().getAttribute('aria-valuemax')).toBe('100')
    expect(meter().getAttribute('aria-valuenow')).toBe('50')
    rerender(<Thermometer value={whiteBarFraction({ kind: 'cp', value: 120 })} orientation="w" />)
    expect(meter().getAttribute('aria-valuetext')).toBe('Vantagem pequena das Brancas')
    rerender(<Thermometer value={whiteBarFraction({ kind: 'cp', value: -700 })} orientation="w" />)
    expect(meter().getAttribute('aria-valuetext')).toBe('Vantagem grande das Pretas')
    // Nothing readable on screen: no centipawns, no percentage.
    expect(container.textContent).toBe('')
  })

  it('grows White’s share from White’s side of the board', () => {
    const { rerender } = render(<Thermometer value={0.8} orientation="w" />)
    expect(meter().getAttribute('data-orientation')).toBe('w')
    expect(meter().style.getPropertyValue('--thermo-share')).toBe('0.8')
    // Board flipped (Black at the bottom): the ivory share hangs from the top.
    rerender(<Thermometer value={0.8} orientation="b" />)
    expect(meter().getAttribute('data-orientation')).toBe('b')
    expect(meter().getAttribute('aria-valuetext')).toBe('Vantagem clara das Brancas')
  })

  it('clamps values outside 0..1', () => {
    render(<Thermometer value={1.4} orientation="w" />)
    expect(meter().getAttribute('aria-valuenow')).toBe('100')
    expect(meter().style.getPropertyValue('--thermo-share')).toBe('1')
  })
})
