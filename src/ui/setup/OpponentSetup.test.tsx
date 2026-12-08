import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_COMPUTER_GAME, FRIEND_GAME, type GameConfig } from '../../game/config'
import { NewGameDialog } from './NewGameDialog'
import { OpponentSetup } from './OpponentSetup'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** OpponentSetup with its own state, reporting every change. */
function Controlled({ initial, onChange }: { initial: GameConfig; onChange?: (config: GameConfig) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <OpponentSetup
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
    />
  )
}

const radio = (name: string) => screen.getByRole('radio', { name })
const group = (name: string) => screen.getByRole('group', { name })
/** The note shown under the colors (the selected color's). */
const colorNote = () => document.querySelector('.setup-note')?.textContent

describe('OpponentSetup', () => {
  it('asks "Contra quem?" with two big cards', () => {
    render(<Controlled initial={FRIEND_GAME} />)
    const opponents = within(group('Contra quem?')).getAllByRole('radio')
    expect(opponents.map(labelText)).toEqual(['Computador', 'Amigo no mesmo aparelho'])
    expect(opponents.map(descriptionOf)).toEqual(['Treine no seu ritmo, quando quiser.', 'Vocês se revezam a cada lance.'])
    expect((radio('Amigo no mesmo aparelho') as HTMLInputElement).checked).toBe(true)
    // Nothing about the computer while a friend is chosen.
    expect(screen.queryByRole('group', { name: 'Personalidade do computador' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Você joga com' })).toBeNull()
  })

  it('shows the three personalities (Calmo first and preselected) and the color for the computer', () => {
    const onChange = vi.fn()
    render(<Controlled initial={FRIEND_GAME} onChange={onChange} />)
    fireEvent.click(radio('Computador'))
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_COMPUTER_GAME)

    const personalities = within(group('Personalidade do computador')).getAllByRole('radio')
    expect(personalities.map(labelText)).toEqual([
      'Calmo',
      'Equilibrado',
      'Afiado',
    ])
    expect((radio('Calmo') as HTMLInputElement).checked).toBe(true)
    // Each one is described by its tagline.
    expect(descriptionOf(radio('Calmo'))).toBe('Joga sem pressa e às vezes se distrai. Ótimo para começar.')

    const colors = within(group('Você joga com')).getAllByRole('radio')
    expect(colors.map(labelText)).toEqual(['Brancas', 'Pretas', 'Sortear'])
    expect((radio('Brancas') as HTMLInputElement).checked).toBe(true)
    expect(colorNote()).toBe('As Brancas começam: o primeiro lance é seu.')
  })

  it('describes every color option to screen readers, not only the selected one', () => {
    render(<Controlled initial={DEFAULT_COMPUTER_GAME} />)
    const colors = within(group('Você joga com')).getAllByRole('radio')
    expect(colors.map(descriptionOf)).toEqual([
      'As Brancas começam: o primeiro lance é seu.',
      'O computador começa, com as Brancas.',
      'A cor é sorteada a cada partida.',
    ])
    // The note on screen repeats the selected one, so screen readers do not hear it twice.
    expect(document.querySelector('.setup-note')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('reports each choice and explains the color', () => {
    const onChange = vi.fn()
    render(<Controlled initial={DEFAULT_COMPUTER_GAME} onChange={onChange} />)
    fireEvent.click(radio('Afiado'))
    expect(onChange).toHaveBeenLastCalledWith({ opponent: 'computer', personality: 'afiado', humanColor: 'w' })
    fireEvent.click(radio('Pretas'))
    expect(onChange).toHaveBeenLastCalledWith({ opponent: 'computer', personality: 'afiado', humanColor: 'b' })
    expect(colorNote()).toBe('O computador começa, com as Brancas.')
    fireEvent.click(radio('Sortear'))
    expect(onChange).toHaveBeenLastCalledWith({ opponent: 'computer', personality: 'afiado', humanColor: 'random' })
    expect(colorNote()).toBe('A cor é sorteada a cada partida.')
    // The selected card shows it with a class (and a check mark), not only with color.
    expect(radio('Afiado').closest('label')?.classList.contains('is-selected')).toBe(true)
    expect(radio('Calmo').closest('label')?.classList.contains('is-selected')).toBe(false)
  })

  it('remembers the computer options while a friend is chosen', () => {
    const onChange = vi.fn()
    render(<Controlled initial={{ opponent: 'computer', personality: 'equilibrado', humanColor: 'b' }} onChange={onChange} />)
    fireEvent.click(radio('Amigo no mesmo aparelho'))
    expect(onChange).toHaveBeenLastCalledWith(FRIEND_GAME)
    fireEvent.click(radio('Computador'))
    expect(onChange).toHaveBeenLastCalledWith({ opponent: 'computer', personality: 'equilibrado', humanColor: 'b' })
  })

  it('keeps each instance in its own radio groups', () => {
    render(
      <>
        <OpponentSetup value={DEFAULT_COMPUTER_GAME} onChange={() => {}} />
        <OpponentSetup value={FRIEND_GAME} onChange={() => {}} />
      </>,
    )
    const computerRadios = screen.getAllByRole('radio', { name: 'Computador' })
    expect(computerRadios[0].getAttribute('name')).not.toBe(computerRadios[1].getAttribute('name'))
    expect((computerRadios[0] as HTMLInputElement).checked).toBe(true)
    expect((computerRadios[1] as HTMLInputElement).checked).toBe(false)
  })
})

describe('NewGameDialog', () => {
  it('opens with the current configuration and starts the chosen one', () => {
    const onStart = vi.fn()
    const current: GameConfig = { opponent: 'computer', personality: 'equilibrado', humanColor: 'random' }
    render(<NewGameDialog open config={current} inProgress={false} onStart={onStart} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
    expect((radio('Equilibrado') as HTMLInputElement).checked).toBe(true)
    expect((radio('Sortear') as HTMLInputElement).checked).toBe(true)
    // Focus starts on the chosen opponent.
    expect(document.activeElement).toBe(radio('Computador'))
    fireEvent.click(radio('Calmo'))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Começar' }))
    expect(onStart).toHaveBeenCalledWith({ opponent: 'computer', personality: 'calmo', humanColor: 'random' })
  })

  it('says that the game in progress will end', () => {
    render(<NewGameDialog open config={FRIEND_GAME} inProgress onStart={() => {}} onClose={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe(
      'A partida atual vai terminar.',
    )
  })

  it('forgets unconfirmed choices when it is closed and opened again', () => {
    vi.useFakeTimers()
    const onClose = vi.fn()
    const { rerender } = render(
      <NewGameDialog open config={FRIEND_GAME} inProgress={false} onStart={() => {}} onClose={onClose} />,
    )
    fireEvent.click(radio('Computador'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalled()
    rerender(<NewGameDialog open={false} config={FRIEND_GAME} inProgress={false} onStart={() => {}} onClose={onClose} />)
    act(() => vi.advanceTimersByTime(1000))
    rerender(<NewGameDialog open config={FRIEND_GAME} inProgress={false} onStart={() => {}} onClose={onClose} />)
    expect((radio('Amigo no mesmo aparelho') as HTMLInputElement).checked).toBe(true)
  })

  it('marks the edges where more options are hidden, so they can fade', () => {
    render(
      <NewGameDialog open config={DEFAULT_COMPUTER_GAME} inProgress={false} onStart={() => {}} onClose={() => {}} />,
    )
    const scroller = document.querySelector<HTMLElement>('.new-game-scroll')!
    // Everything fits: no fade.
    expect(scroller.dataset.moreAbove).toBeUndefined()
    expect(scroller.dataset.moreBelow).toBeUndefined()
    // A short screen: the options scroll between the title and the buttons.
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: 900 })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 300 })
    fireEvent.scroll(scroller)
    expect(scroller.dataset.moreAbove).toBeUndefined()
    expect(scroller.dataset.moreBelow).toBe('true')
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: 300 })
    fireEvent.scroll(scroller)
    expect(scroller.dataset.moreAbove).toBe('true')
    expect(scroller.dataset.moreBelow).toBe('true')
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: 600 })
    fireEvent.scroll(scroller)
    expect(scroller.dataset.moreAbove).toBe('true')
    expect(scroller.dataset.moreBelow).toBeUndefined()
  })
})

function labelText(input: HTMLElement): string {
  return document.getElementById(input.getAttribute('aria-labelledby')!)?.textContent ?? ''
}

function descriptionOf(input: HTMLElement): string {
  return document.getElementById(input.getAttribute('aria-describedby')!)?.textContent ?? ''
}
