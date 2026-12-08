import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HOME_SUBTITLE, HOME_TITLE, HomeScreen } from './HomeScreen'

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
}

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'matchMedia')
})

function renderHome() {
  const props = { onStart: vi.fn(), onOpenGuide: vi.fn(), onOpenAbout: vi.fn() }
  render(<HomeScreen {...props} />)
  return props
}

describe('HomeScreen', () => {
  it('shows the promise: title and subtitle', () => {
    renderHome()
    expect(HOME_TITLE).toBe('Jogue xadrez do seu jeito.')
    expect(HOME_SUBTITLE).toBe(
      'Contra o computador ou contra um amigo. Se quiser ajuda, ligue o mentor: ele avisa dos perigos e explica cada lance.',
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Jogue xadrez do seu jeito.')
    expect(
      screen.getByText(
        'Contra o computador ou contra um amigo. Se quiser ajuda, ligue o mentor: ele avisa dos perigos e explica cada lance.',
      ),
    ).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Jogue xadrez do seu jeito.' })).toBeTruthy()
  })

  it('"Começar a jogar" is the main action', () => {
    const props = renderHome()
    const start = screen.getByRole('button', { name: 'Começar a jogar' })
    expect(start.classList.contains('btn-primary')).toBe(true)
    fireEvent.click(start)
    expect(props.onStart).toHaveBeenCalledTimes(1)
    expect(props.onOpenGuide).not.toHaveBeenCalled()
  })

  it('"Como as peças andam" opens the guide, as a secondary button', () => {
    const props = renderHome()
    const guide = screen.getByRole('button', { name: 'Como as peças andam' })
    expect(guide.classList.contains('btn')).toBe(true)
    expect(guide.classList.contains('btn-primary')).toBe(false)
    fireEvent.click(guide)
    expect(props.onOpenGuide).toHaveBeenCalledTimes(1)
  })

  it('has a discreet "Sobre"', () => {
    const props = renderHome()
    const about = screen.getByRole('button', { name: 'Sobre' })
    expect(about.classList.contains('btn')).toBe(false)
    fireEvent.click(about)
    expect(props.onOpenAbout).toHaveBeenCalledTimes(1)
    expect(props.onStart).not.toHaveBeenCalled()
  })

  it('with a game in progress, "Continuar partida" leads and "Nova partida" goes to the setup', () => {
    const props = { onStart: vi.fn(), onContinue: vi.fn(), onOpenGuide: vi.fn(), onOpenAbout: vi.fn() }
    render(<HomeScreen {...props} />)
    expect(screen.queryByRole('button', { name: 'Começar a jogar' })).toBeNull()
    const names = screen.getAllByRole('button').map((button) => button.textContent)
    expect(names.slice(0, 3)).toEqual(['Continuar partida', 'Nova partida', 'Como as peças andam'])
    expect(names.at(-1)).toBe('Sobre')

    const resume = screen.getByRole('button', { name: 'Continuar partida' })
    expect(resume.classList.contains('btn-primary')).toBe(true)
    fireEvent.click(resume)
    expect(props.onContinue).toHaveBeenCalledTimes(1)

    const fresh = screen.getByRole('button', { name: 'Nova partida' })
    expect(fresh.classList.contains('btn-primary')).toBe(false)
    fireEvent.click(fresh)
    expect(props.onStart).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.home-hero--resume')).not.toBeNull()
  })

  it('its title can take the focus without joining the Tab order', () => {
    renderHome()
    expect(screen.getByRole('heading', { level: 1 }).tabIndex).toBe(-1)
    expect(document.querySelector('.home-hero--resume')).toBeNull()
  })

  it('shows the three lights of the mentor', () => {
    renderHome()
    const list = screen.getByRole('list', { name: 'Ajuda opcional' })
    expect(list.textContent).toBe('SemáforoRadarMentor')
  })

  it('puts "Sobre" in the row of the chips, after them, never under their explanation', () => {
    renderHome()
    // The chips' explanation opens under this row (featureChipsStyles.node.test.ts), and "Sobre"
    // sits beside the chips or on a line above them, so a tap on it is never lost to the bubble.
    const row = document.querySelector('.home-more')!
    const list = screen.getByRole('list', { name: 'Ajuda opcional' })
    const about = screen.getByRole('button', { name: 'Sobre' })
    expect(about.parentElement).toBe(row)
    expect(row.contains(list)).toBe(true)
    expect(row.lastElementChild).toBe(about)
    expect(list.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('turns the board, or keeps it still under prefers-reduced-motion', () => {
    renderHome()
    const board = document.querySelector<HTMLElement>('.hero3d')!
    expect(board.getAttribute('aria-hidden')).toBe('true')
    expect(board.dataset.motion).toBe('turning')
    cleanup()

    mockReducedMotion(true)
    renderHome()
    expect(document.querySelector<HTMLElement>('.hero3d')!.dataset.motion).toBe('still')
    expect(document.querySelector<HTMLElement>('.hero3d')!.dataset.playing).toBe('false')
  })
})
