import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GLOSSARY } from '../../coach/glossary'
import { GlossaryChips, GlossaryText } from './GlossaryText'
import { visibleText } from './testing'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const bubble = () => document.querySelector<HTMLElement>('.glossary-bubble')
const description = (button: HTMLElement) =>
  document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent
/** A measured box (jsdom lays nothing out). */
const box = (top: number, height: number) => DOMRect.fromRect({ x: 0, y: top, width: 300, height })

function renderSentence() {
  render(
    <p>
      <GlossaryText text="Cc7+: garfo! Seu Bispo em a6 ficou pendurado." terms={['garfo', 'peca-pendurada']} />
    </p>,
  )
  return {
    fork: screen.getByRole('button', { name: 'garfo' }),
    hanging: screen.getByRole('button', { name: 'pendurado' }),
  }
}

describe('GlossaryText', () => {
  it('turns each term into a button described by its definition', () => {
    const { fork, hanging } = renderSentence()
    expect(description(fork)).toBe(`Garfo: ${GLOSSARY.garfo.definition}`)
    expect(description(hanging)).toBe(`Peça pendurada: ${GLOSSARY['peca-pendurada'].definition}`)
    // The sentence itself stays whole.
    expect(visibleText(document.querySelector('p'))).toBe('Cc7+: garfo! Seu Bispo em a6 ficou pendurado.')
    expect(fork.getAttribute('aria-expanded')).toBe('false')
    expect(bubble()).toBeNull()
  })

  it('opens the bubble with a click or tap and closes it with another one', () => {
    const { fork } = renderSentence()
    fireEvent.click(fork)
    expect(fork.getAttribute('aria-expanded')).toBe('true')
    expect(bubble()?.textContent).toBe(`Garfo${GLOSSARY.garfo.definition}`)
    // The bubble is visual only: the definition already reaches assistive tech.
    expect(bubble()?.getAttribute('aria-hidden')).toBe('true')
    fireEvent.click(fork)
    expect(bubble()).toBeNull()
  })

  it('closes with Esc without letting the Esc reach a dialog around it', () => {
    const outerEsc = vi.fn()
    document.addEventListener('keydown', outerEsc)
    const { fork } = renderSentence()
    fireEvent.click(fork)
    fireEvent.keyDown(fork, { key: 'Escape' })
    expect(bubble()).toBeNull()
    expect(outerEsc).not.toHaveBeenCalled()
    // Closed: Esc goes on as usual (the dialog may close).
    fireEvent.keyDown(fork, { key: 'Escape' })
    expect(outerEsc).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', outerEsc)
  })

  it('closes on a tap elsewhere and when focus leaves', () => {
    const { fork, hanging } = renderSentence()
    fireEvent.click(fork)
    fireEvent.pointerDown(document.body)
    expect(bubble()).toBeNull()
    fireEvent.click(hanging)
    expect(bubble()?.textContent).toContain('Peça pendurada')
    fireEvent.blur(hanging)
    expect(bubble()).toBeNull()
  })

  it('hides its bubble while the term is out of sight, and shows it again with the term', async () => {
    // jsdom has no ResizeObserver: a stand-in that lets the test say "the term's box changed".
    const notify: (() => void)[] = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: () => void
        constructor(callback: () => void) {
          this.callback = callback
          notify.push(() => this.callback())
        }
        observe() {}
        disconnect() {}
      },
    )
    try {
      const { container } = render(
        <section>
          <p>
            <GlossaryText text="Fazer o roque cedo costuma deixá-lo seguro." terms={['roque']} />
          </p>
        </section>,
      )
      const castling = screen.getByRole('button', { name: 'roque' })
      fireEvent.click(castling)
      expect(bubble()?.dataset.placed).toBe('true')
      // Its screen hides (as the game does while another screen shows): the bubble too, at once.
      const host = container.querySelector('section') as HTMLElement
      host.hidden = true
      act(() => notify.forEach((call) => call()))
      expect(bubble()?.dataset.placed).toBe('false')
      // Still open: it comes back with its term, placed again on the next frame.
      host.hidden = false
      act(() => notify.forEach((call) => call()))
      await waitFor(() => expect(bubble()?.dataset.placed).toBe('true'))
      expect(castling.getAttribute('aria-expanded')).toBe('true')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('hides its bubble while the term is scrolled out of its page, and shows it again with the term', async () => {
    render(
      <div data-testid="page" style={{ overflowY: 'auto' }}>
        <p>
          <GlossaryText text="Fazer o roque cedo costuma deixá-lo seguro." terms={['roque']} />
        </p>
      </div>,
    )
    // The page scrolls under the top bar: its visible part starts 60 px down.
    vi.spyOn(screen.getByTestId('page'), 'getBoundingClientRect').mockReturnValue(box(60, 700))
    const castling = screen.getByRole('button', { name: 'roque' })
    let termTop = 300
    vi.spyOn(castling, 'getBoundingClientRect').mockImplementation(() => box(termTop, 20))
    fireEvent.click(castling)
    expect(bubble()?.dataset.placed).toBe('true')

    // Scrolled up past the top of the page: the bubble would point at nothing, so it hides.
    termTop = 20
    fireEvent.scroll(screen.getByTestId('page'))
    await waitFor(() => expect(bubble()?.dataset.placed).toBe('false'))
    // Still open: it comes back with its term.
    termTop = 280
    fireEvent.scroll(screen.getByTestId('page'))
    await waitFor(() => expect(bubble()?.dataset.placed).toBe('true'))
    expect(castling.getAttribute('aria-expanded')).toBe('true')
  })

  it('measures again when an entrance animation around its term ends (the term moved with it)', async () => {
    const { container } = render(
      <div className="card">
        <p>
          <GlossaryText text="Fazer o roque cedo costuma deixá-lo seguro." terms={['roque']} />
        </p>
      </div>,
    )
    const castling = screen.getByRole('button', { name: 'roque' })
    let termTop = 300
    vi.spyOn(castling, 'getBoundingClientRect').mockImplementation(() => box(termTop, 20))
    fireEvent.click(castling)
    const before = bubble()?.style.top
    // The card ends its entrance 8 px higher, with no scroll or resize.
    termTop = 292
    fireEvent.animationEnd(container.querySelector('.card') as HTMLElement)
    await waitFor(() => expect(bubble()?.style.top).not.toBe(before))
  })

  it('shows while the mouse hovers the term, with a short grace period', () => {
    vi.useFakeTimers()
    const { fork } = renderSentence()
    fireEvent.pointerEnter(fork, { pointerType: 'mouse' })
    expect(bubble()).not.toBeNull()
    fireEvent.pointerLeave(fork, { pointerType: 'mouse' })
    expect(bubble()).not.toBeNull()
    act(() => vi.advanceTimersByTime(200))
    expect(bubble()).toBeNull()
    // Touch never opens on "hover".
    fireEvent.pointerEnter(fork, { pointerType: 'touch' })
    expect(bubble()).toBeNull()
  })
})

describe('GlossaryChips', () => {
  it('lists implied terms as chips with their definitions', () => {
    render(<GlossaryChips terms={['en-passant']} />)
    const chip = screen.getByRole('button', { name: 'En passant' })
    expect(description(chip)).toContain(GLOSSARY['en-passant'].definition)
    expect(screen.getByText('Glossário:')).toBeTruthy()
  })

  it('renders nothing without terms, and stays out of reach while pending', () => {
    const { container, rerender } = render(<GlossaryChips terms={[]} />)
    expect(container.innerHTML).toBe('')
    rerender(<GlossaryChips terms={['xeque']} pending />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
