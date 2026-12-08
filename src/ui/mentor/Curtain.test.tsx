import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Color } from '../../game/types'
import { Curtain } from './Curtain'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function Harness({ onContinue, armDelayMs = 0, turn = 'b' }: { onContinue?: () => void; armDelayMs?: number; turn?: Color }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      <p>Tabuleiro e ajudas</p>
      <button type="button">Casa e4</button>
      <Curtain
        open={open}
        turn={turn}
        armDelayMs={armDelayMs}
        onContinue={() => {
          onContinue?.()
          setOpen(false)
        }}
      />
    </>
  )
}

const curtainButton = () => screen.getByRole('button', { name: 'Vez das Pretas' })

describe('Curtain', () => {
  it('covers the page, takes the focus and is announced as "Vez das Pretas"', () => {
    const { container } = render(<Harness />)
    expect(screen.getByRole('dialog', { name: 'Vez das Pretas' })).toBeTruthy()
    expect(document.activeElement).toBe(curtainButton())
    expect(curtainButton().getAttribute('aria-describedby')).toBeTruthy()
    expect(screen.getByText('Clique ou aperte Enter para continuar')).toBeTruthy()
    // Nothing behind it can be reached while it is up.
    expect(container.hasAttribute('inert')).toBe(true)
  })

  it('lifts with a click or tap', () => {
    vi.useFakeTimers()
    const onContinue = vi.fn()
    const { container } = render(<Harness onContinue={onContinue} />)
    fireEvent.click(curtainButton())
    fireEvent.click(curtainButton())
    expect(onContinue).toHaveBeenCalledTimes(1)
    act(() => vi.runAllTimers())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(container.hasAttribute('inert')).toBe(false)
  })

  it('lifts with Enter or Space, once per key press, but not with Esc', () => {
    const onContinue = vi.fn()
    render(<Harness onContinue={onContinue} />)
    fireEvent.keyDown(curtainButton(), { key: 'Escape' })
    expect(onContinue).not.toHaveBeenCalled()
    fireEvent.keyDown(curtainButton(), { key: 'Enter', repeat: true })
    expect(onContinue).not.toHaveBeenCalled()
    fireEvent.keyDown(curtainButton(), { key: ' ' })
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('ignores the first moments, so a double tap cannot lift it by accident', () => {
    vi.useFakeTimers()
    const onContinue = vi.fn()
    render(<Harness onContinue={onContinue} armDelayMs={450} />)
    fireEvent.click(curtainButton())
    expect(onContinue).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(500))
    fireEvent.click(curtainButton())
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('names the side to move', () => {
    render(<Harness turn="w" />)
    expect(screen.getByRole('dialog', { name: 'Vez das Brancas' })).toBeTruthy()
  })

  it('can hand the device over for another private moment, with the same look', () => {
    render(<Curtain open turn="b" onContinue={() => {}} title="Resumo das Pretas" verb="ver" note="Só as Pretas devem ver." />)
    const button = screen.getByRole('button', { name: 'Resumo das Pretas' })
    expect(button.className).toBe('curtain-button')
    expect(screen.getByRole('dialog', { name: 'Resumo das Pretas' })).toBeTruthy()
    expect(screen.getByText('Clique ou aperte Enter para ver')).toBeTruthy()
    expect(screen.getByText('Só as Pretas devem ver.')).toBeTruthy()
  })

  it('says "Toque para continuar" on touch screens', () => {
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes('pointer: coarse'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    render(<Harness />)
    expect(screen.getByText('Toque para continuar')).toBeTruthy()
    Reflect.deleteProperty(window, 'matchMedia')
  })
})
