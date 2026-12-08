import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import type { MentorMessage } from '../../coach/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS } from '../../mentor/settings'
import { fakeMentorView, SAMPLE_MESSAGES } from './fixtures'
import { MentorButton, MentorHintButton } from './MentorButtons'
import { MentorPeek, MentorSheet } from './MentorPhone'
import { mockMatchMedia, prefersReducedMotion, visibleText } from './testing'

let restoreMedia: () => void
beforeEach(() => {
  restoreMedia = mockMatchMedia(prefersReducedMotion)
})
afterEach(() => {
  cleanup()
  restoreMedia()
  vi.useRealTimers()
})

const liveText = () => document.querySelector('[role="status"]')?.textContent ?? ''

describe('Thumb-bar buttons', () => {
  it('"Dica" exists only while the viewer’s hint feature is on', () => {
    const onRequestHint = vi.fn()
    const { container, rerender } = render(
      <MentorHintButton view={fakeMentorView({ settings: PRESETS.off })} onRequestHint={onRequestHint} />,
    )
    expect(container.innerHTML).toBe('')
    rerender(
      <MentorHintButton
        view={fakeMentorView({ settings: { ...PRESETS.full, hint: false } })}
        onRequestHint={onRequestHint}
      />,
    )
    expect(container.innerHTML).toBe('')
    rerender(
      <MentorHintButton view={fakeMentorView({ canHint: true })} onRequestHint={onRequestHint} className="game-action" />,
    )
    const button = screen.getByRole('button', { name: 'Dica' })
    expect(button.className).toContain('icon-btn--stacked')
    expect(button.className).toContain('game-action')
    fireEvent.click(button)
    expect(onRequestHint).toHaveBeenCalledTimes(1)
  })

  it('"Dica" waits, disabled, while no hint is available right now', () => {
    render(<MentorHintButton view={fakeMentorView({ canHint: false })} onRequestHint={vi.fn()} />)
    expect((screen.getByRole('button', { name: 'Dica' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('"Mentor" exists only while some help is on, and opens the sheet', () => {
    const onOpen = vi.fn()
    const { container, rerender } = render(
      <MentorButton view={fakeMentorView({ settings: PRESETS.off })} onOpen={onOpen} />,
    )
    expect(container.innerHTML).toBe('')
    rerender(<MentorButton view={fakeMentorView({ settings: PRESETS.discreet })} onOpen={onOpen} />)
    const button = screen.getByRole('button', { name: 'Mentor' })
    expect(button.getAttribute('aria-haspopup')).toBe('dialog')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.mentor-busy-dot')).toBeNull()
    rerender(<MentorButton view={fakeMentorView({ thinking: true })} onOpen={onOpen} expanded />)
    expect(container.querySelector('.mentor-busy-dot')).not.toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('MentorPeek', () => {
  it('renders nothing when every help is off', () => {
    const { container } = render(
      <MentorPeek view={fakeMentorView({ settings: PRESETS.off, message: SAMPLE_MESSAGES.fork })} onExpand={vi.fn()} />,
    )
    expect(container.innerHTML).toBe('')
    expect(document.body.textContent).toBe('')
  })

  it('shows the latest message; a tap or Enter opens the sheet', () => {
    const onExpand = vi.fn()
    render(<MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} onExpand={onExpand} />)
    const open = screen.getByRole('button', { name: `Abrir o mentor: ${SAMPLE_MESSAGES.hanging.text}` })
    expect(open.getAttribute('aria-haspopup')).toBe('dialog')
    fireEvent.click(open)
    expect(onExpand).toHaveBeenCalledTimes(1)
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.hanging.text}`)
  })

  it('hides a dismissed message until the next one', () => {
    const view = fakeMentorView({ message: SAMPLE_MESSAGES.hanging })
    const { rerender } = render(<MentorPeek view={view} onExpand={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar mensagem' }))
    expect(screen.queryByRole('button', { name: /Abrir o mentor/ })).toBeNull()
    rerender(<MentorPeek view={{ ...view }} onExpand={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /Abrir o mentor/ })).toBeNull()
    rerender(<MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES.fork })} onExpand={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Abrir o mentor/ })).toBeTruthy()
  })

  it('"×" hands the keyboard focus to the "Mentor" button, never to the page', () => {
    const mentorButton = createRef<HTMLButtonElement>()
    render(
      <>
        <MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} onExpand={vi.fn()} dismissFocusRef={mentorButton} />
        <button ref={mentorButton} type="button">
          Mentor
        </button>
      </>,
    )
    const close = screen.getByRole('button', { name: 'Dispensar mensagem' })
    close.focus()
    fireEvent.click(close)
    expect(screen.queryByRole('button', { name: /Abrir o mentor/ })).toBeNull()
    expect(document.activeElement).toBe(mentorButton.current)
  })

  it('a new message keeps the focus in the bubble; no bubble left, it goes to the "Mentor" button', () => {
    const mentorButton = createRef<HTMLButtonElement>()
    const peek = (message: MentorMessage | null) => (
      <>
        <MentorPeek view={fakeMentorView({ message })} onExpand={vi.fn()} dismissFocusRef={mentorButton} />
        <button ref={mentorButton} type="button">
          Mentor
        </button>
      </>
    )
    const { rerender } = render(peek(SAMPLE_MESSAGES.hanging))
    screen.getByRole('button', { name: /Abrir o mentor/ }).focus()
    rerender(peek(SAMPLE_MESSAGES.fork))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: `Abrir o mentor: ${SAMPLE_MESSAGES.fork.text}` }))
    rerender(peek(null))
    expect(document.activeElement).toBe(mentorButton.current)
    // Focus that left the bubble on its own is not pulled back.
    rerender(peek(SAMPLE_MESSAGES.hint))
    const other = screen.getByRole('button', { name: 'Mentor' })
    expect(document.activeElement).toBe(other)
    rerender(peek(SAMPLE_MESSAGES.fork))
    expect(document.activeElement).toBe(other)
  })

  it('shows a small "Preparando o mentor…" pill while the engine loads', () => {
    render(<MentorPeek view={fakeMentorView({ engineStatus: 'loading' })} onExpand={vi.fn()} />)
    expect(screen.getByText('Preparando o mentor…')).toBeTruthy()
  })

  it('hides while suppressed but keeps announcing', () => {
    const { rerender } = render(
      <MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES.fork })} onExpand={vi.fn()} suppressed />,
    )
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES.hint })} onExpand={vi.fn()} suppressed />)
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.hint.text}`)
  })

  it('says nothing while quiet (its screen hidden), and repeats nothing of it afterwards', () => {
    const peek = (message: keyof typeof SAMPLE_MESSAGES, quiet: boolean) => (
      <MentorPeek view={fakeMentorView({ message: SAMPLE_MESSAGES[message] })} onExpand={vi.fn()} quiet={quiet} />
    )
    const { rerender } = render(peek('fork', false))
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.fork.text}`)
    rerender(peek('fork', true))
    expect(liveText()).toBe('')
    rerender(peek('hint', true))
    expect(liveText()).toBe('')
    rerender(peek('hint', false))
    expect(liveText()).toBe('')
    rerender(peek('hanging', false))
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.hanging.text}`)
  })
})

describe('MentorSheet', () => {
  it('shows the whole message, "Por quê?", "Dica" and the way to the settings', () => {
    const requestHint = vi.fn()
    const onClose = vi.fn()
    const onOpenSettings = vi.fn()
    render(
      <MentorSheet
        open
        onClose={onClose}
        view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })}
        actions={{ requestHint }}
        onOpenSettings={onOpenSettings}
      />,
    )
    const sheet = screen.getByRole('dialog', { name: 'Seu mentor' })
    expect(visibleText(sheet.querySelector('.mentor-text'))).toBe(SAMPLE_MESSAGES.hanging.text)
    expect(screen.getByRole('button', { name: 'pendurado' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Por quê?' }))
    expect(screen.getByText(SAMPLE_MESSAGES.hanging.why)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar meu mentor' }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
    // The hint is an arrow on the board: the sheet closes to show it.
    fireEvent.click(screen.getByRole('button', { name: 'Dica' }))
    expect(requestHint).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalled()
  })

  it('does not open when every help is off, and has no "Dica" without the feature', () => {
    vi.useFakeTimers()
    const { rerender } = render(
      <MentorSheet open onClose={vi.fn()} view={fakeMentorView({ settings: PRESETS.off })} actions={{ requestHint: vi.fn() }} />,
    )
    act(() => vi.runAllTimers())
    expect(screen.queryByRole('dialog')).toBeNull()
    rerender(
      <MentorSheet
        open
        onClose={vi.fn()}
        view={fakeMentorView({ settings: { ...PRESETS.full, hint: false } })}
        actions={{ requestHint: vi.fn() }}
      />,
    )
    expect(screen.getByRole('dialog', { name: 'Seu mentor' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Dica' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ajustar meu mentor' })).toBeNull()
  })
})
