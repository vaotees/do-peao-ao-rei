import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS } from '../../mentor/settings'
import { fakeMentorView, SAMPLE_MESSAGES } from './fixtures'
import { MentorCard } from './MentorCard'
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

const actions = () => ({ requestHint: vi.fn(), dismissMessage: vi.fn() })
const card = () => screen.getByRole('region', { name: 'Seu mentor' })
const liveText = () => document.querySelector('[role="status"]')?.textContent ?? ''

describe('MentorCard', () => {
  it('renders nothing at all when every help is off', () => {
    const view = fakeMentorView({ settings: PRESETS.off, message: SAMPLE_MESSAGES.fork })
    const { container } = render(<MentorCard view={view} actions={actions()} />)
    expect(view.enabled).toBe(false)
    expect(container.innerHTML).toBe('')
    expect(document.body.textContent).toBe('')
    expect(document.querySelector('[role="status"]')).toBeNull()
  })

  it('shows the message with its glossary terms and announces it politely', () => {
    render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.fork })} actions={actions()} />)
    expect(visibleText(card().querySelector('.mentor-text'))).toBe(SAMPLE_MESSAGES.fork.text)
    expect(screen.getByRole('button', { name: 'Garfo' })).toBeTruthy()
    // "Xeque" is one of the message's terms but not in its words: offered as a glossary chip.
    expect(screen.getByRole('button', { name: 'Xeque' })).toBeTruthy()
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.fork.text}`)
    expect(card().getAttribute('data-tone')).toBe('praise')
  })

  it('says nothing while quiet (its screen hidden), and repeats nothing of it afterwards', () => {
    const ui = (message: keyof typeof SAMPLE_MESSAGES, quiet: boolean) => (
      <MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES[message] })} actions={actions()} quiet={quiet} />
    )
    const { rerender } = render(ui('fork', false))
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.fork.text}`)
    rerender(ui('fork', true))
    expect(liveText()).toBe('')
    rerender(ui('hint', true))
    expect(liveText()).toBe('')
    rerender(ui('hint', false))
    expect(liveText()).toBe('')
    rerender(ui('hanging', false))
    expect(liveText()).toBe(`Mentor: ${SAMPLE_MESSAGES.hanging.text}`)
  })

  it('offers "Por quê?" only when the message explains itself', () => {
    const { rerender } = render(
      <MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.development })} actions={actions()} />,
    )
    expect(screen.queryByRole('button', { name: 'Por quê?' })).toBeNull()
    rerender(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={actions()} />)
    const why = screen.getByRole('button', { name: 'Por quê?' })
    const panel = document.getElementById(why.getAttribute('aria-controls')!)!
    expect(why.getAttribute('aria-expanded')).toBe('false')
    expect(panel.hidden).toBe(true)
    fireEvent.click(why)
    expect(why.getAttribute('aria-expanded')).toBe('true')
    expect(panel.hidden).toBe(false)
    expect(visibleText(panel)).toBe(SAMPLE_MESSAGES.hanging.why)
    // A new message starts with its explanation closed.
    rerender(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.fork })} actions={actions()} />)
    expect(screen.getByRole('button', { name: 'Por quê?' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('brings an opened "Por quê?" into view when the card has to scroll for it', () => {
    // jsdom has no scrolling: record the request instead.
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    try {
      render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={actions()} />)
      const why = screen.getByRole('button', { name: 'Por quê?' })
      expect(scrollIntoView).not.toHaveBeenCalled()
      fireEvent.click(why)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById(why.getAttribute('aria-controls')!))
      // Under reduced motion it jumps instead of gliding.
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' })
      // Closing it scrolls nothing.
      fireEvent.click(why)
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView
    }
  })

  it('"Dispensar mensagem" keeps the keyboard focus in the card, on its title', () => {
    const act1 = actions()
    const { rerender } = render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={act1} />)
    const close = screen.getByRole('button', { name: 'Dispensar mensagem' })
    close.focus()
    fireEvent.click(close)
    expect(act1.dismissMessage).toHaveBeenCalledTimes(1)
    rerender(<MentorCard view={fakeMentorView({ message: null })} actions={act1} />)
    expect(screen.queryByRole('button', { name: 'Dispensar mensagem' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Seu mentor' }))
  })

  it('a focused button that goes away with its message leaves the focus on the card’s title', () => {
    const { rerender } = render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={actions()} />)
    screen.getByRole('button', { name: 'Por quê?' }).focus()
    // The next message has no "Por quê?".
    rerender(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.development })} actions={actions()} />)
    expect(screen.queryByRole('button', { name: 'Por quê?' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Seu mentor' }))
  })

  it('offers "Dica" only when a hint is available, and asks for it', () => {
    const act1 = actions()
    const { rerender } = render(<MentorCard view={fakeMentorView({ canHint: false })} actions={act1} />)
    expect(screen.queryByRole('button', { name: 'Dica' })).toBeNull()
    rerender(<MentorCard view={fakeMentorView({ canHint: true })} actions={act1} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dica' }))
    expect(act1.requestHint).toHaveBeenCalledTimes(1)
  })

  it('says "Preparando o mentor…" while the engine loads, then "pensando…" while it works', () => {
    const { rerender } = render(<MentorCard view={fakeMentorView({ engineStatus: 'loading' })} actions={actions()} />)
    expect(screen.getByText('Preparando o mentor…')).toBeTruthy()
    rerender(<MentorCard view={fakeMentorView({ thinking: true })} actions={actions()} />)
    expect(screen.queryByText('Preparando o mentor…')).toBeNull()
    expect(screen.getByText('pensando…')).toBeTruthy()
    rerender(<MentorCard view={fakeMentorView({ engineStatus: 'error' })} actions={actions()} />)
    expect(screen.getByText(/A partida continua normalmente/)).toBeTruthy()
  })

  it('explains the viewer’s own help while there is nothing to say', () => {
    render(<MentorCard view={fakeMentorView({ settings: PRESETS.discreet })} actions={actions()} />)
    expect(screen.getByText('Quando quiser uma ideia, peça uma dica.')).toBeTruthy()
    expect(screen.getByText('Só você vê')).toBeTruthy()
  })

  it('says "Só você vê" only while the help is private', () => {
    const sub = () => card().querySelector('.mentor-card-sub')
    // Two friends without the curtain: both see the card, and it promises nothing.
    const { rerender } = render(<MentorCard view={fakeMentorView({ thinking: true })} actions={actions()} helpIsPrivate={false} />)
    expect(screen.queryByText('Só você vê')).toBeNull()
    expect(sub()?.querySelector('.mentor-card-lock')).toBeNull()
    // The status still shows, alone.
    expect(visibleText(sub())).toBe('pensando…')
    // With nothing to say, the line keeps its height (the title next to it stays put).
    rerender(<MentorCard view={fakeMentorView({ thinking: false })} actions={actions()} helpIsPrivate={false} />)
    expect(sub()?.textContent).toBe('\u00a0')
    expect(sub()?.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    // Private (the default): the label is back.
    rerender(<MentorCard view={fakeMentorView({ thinking: true })} actions={actions()} />)
    expect(visibleText(sub())).toBe('Só você vê·pensando…')
  })

  it('dismisses the message and opens the settings', () => {
    const act1 = actions()
    const onOpenSettings = vi.fn()
    render(
      <MentorCard
        view={fakeMentorView({ message: SAMPLE_MESSAGES.hint })}
        actions={act1}
        onOpenSettings={onOpenSettings}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar mensagem' }))
    expect(act1.dismissMessage).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar meu mentor' }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('leaves no trace of the previous viewer’s message after a switch', () => {
    const { rerender } = render(
      <MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={actions()} />,
    )
    expect(liveText()).toContain('pendurado')
    // Hot-seat: the other player becomes the viewer, with nothing to say yet.
    rerender(<MentorCard view={fakeMentorView({ settings: PRESETS.discreet })} actions={actions()} />)
    expect(document.body.textContent).not.toContain('pendurado')
    expect(liveText()).toBe('')
    rerender(<MentorCard view={fakeMentorView({ settings: PRESETS.off })} actions={actions()} />)
    expect(document.body.textContent).toBe('')
  })
})

describe('MentorCard typing', () => {
  it('types the message in, while assistive tech gets it whole at once', () => {
    restoreMedia()
    restoreMedia = mockMatchMedia(() => false)
    vi.useFakeTimers()
    const text = SAMPLE_MESSAGES.fork.text
    render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.fork })} actions={actions()} />)
    const typed = () => document.querySelector('.mentor-text--typing')
    expect(typed()?.getAttribute('aria-hidden')).toBe('true')
    expect(screen.getByText(text, { selector: '.visually-hidden' })).toBeTruthy()
    expect(liveText()).toBe(`Mentor: ${text}`)
    act(() => vi.advanceTimersByTime(300))
    const partial = typed()?.firstChild?.textContent ?? ''
    expect(partial.length).toBeGreaterThan(0)
    expect(partial.length).toBeLessThan(text.length)
    // The whole sentence is always laid out (the rest is transparent), so lines never jump.
    expect(typed()?.textContent).toBe(text)
    act(() => vi.advanceTimersByTime(1500))
    expect(typed()).toBeNull()
    expect(screen.getByRole('button', { name: 'Garfo' })).toBeTruthy()
  })

  it('shows everything at once under reduced motion', () => {
    render(<MentorCard view={fakeMentorView({ message: SAMPLE_MESSAGES.hanging })} actions={actions()} />)
    expect(document.querySelector('.mentor-text--typing')).toBeNull()
    expect(screen.getByRole('button', { name: 'pendurado' })).toBeTruthy()
  })
})
