import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_WARNINGS } from './fixtures'
import { visibleText } from './testing'
import { WarningDialog } from './WarningDialog'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const dialog = () => screen.getByRole('alertdialog', { name: 'Cuidado com esse lance' })

describe('WarningDialog', () => {
  it('renders nothing without a pending warning', () => {
    const { container } = render(<WarningDialog warning={null} onResolve={vi.fn()} />)
    expect(container.innerHTML).toBe('')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('explains the danger, with glossary terms, and focuses "Escolher outro lance"', () => {
    render(<WarningDialog warning={SAMPLE_WARNINGS.danger} onResolve={vi.fn()} />)
    const description = document.getElementById(dialog().getAttribute('aria-describedby')!)
    expect(visibleText(description)).toBe(SAMPLE_WARNINGS.danger.message.text)
    expect(screen.getByRole('button', { name: 'xeque-mate' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Escolher outro lance' }))
  })

  it('answers with the chosen button, once', () => {
    const onResolve = vi.fn()
    const { rerender } = render(<WarningDialog warning={SAMPLE_WARNINGS.hanging} onResolve={onResolve} />)
    const playAnyway = screen.getByRole('button', { name: 'Jogar mesmo assim' })
    fireEvent.click(playAnyway)
    fireEvent.click(playAnyway)
    expect(onResolve.mock.calls).toEqual([[true]])
    rerender(<WarningDialog warning={SAMPLE_WARNINGS.worse} onResolve={onResolve} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escolher outro lance' }))
    expect(onResolve.mock.calls).toEqual([[true], [false]])
  })

  it('treats Esc as "Escolher outro lance"', () => {
    vi.useFakeTimers()
    const onResolve = vi.fn()
    const { rerender } = render(<WarningDialog warning={SAMPLE_WARNINGS.danger} onResolve={onResolve} />)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onResolve).toHaveBeenCalledWith(false)
    rerender(<WarningDialog warning={null} onResolve={onResolve} />)
    act(() => vi.runAllTimers())
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('an Esc that closes a glossary bubble does not answer the warning', () => {
    const onResolve = vi.fn()
    render(<WarningDialog warning={SAMPLE_WARNINGS.danger} onResolve={onResolve} />)
    const term = screen.getByRole('button', { name: 'xeque-mate' })
    term.focus()
    fireEvent.click(term)
    fireEvent.keyDown(term, { key: 'Escape' })
    expect(onResolve).not.toHaveBeenCalled()
    expect(dialog()).toBeTruthy()
  })

  it('offers "Por quê?" with the reason in words when there is one', () => {
    const { rerender } = render(<WarningDialog warning={SAMPLE_WARNINGS.danger} onResolve={vi.fn()} />)
    const why = screen.getByRole('button', { name: 'Por quê?' })
    fireEvent.click(why)
    expect(screen.getByText(SAMPLE_WARNINGS.danger.message.why)).toBeTruthy()
    const withoutWhy = { ...SAMPLE_WARNINGS.danger, message: { ...SAMPLE_WARNINGS.danger.message, why: undefined } }
    rerender(<WarningDialog warning={withoutWhy} onResolve={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Por quê?' })).toBeNull()
  })
})
