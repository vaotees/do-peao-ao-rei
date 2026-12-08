import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Square } from '../../game/types'
import type { BoardViewProps } from '../board/types'
import { GameScreen } from './GameScreen'

// The real board has its own tests. This stand-in only exposes the BoardView contract:
// one button per square (labelled with its piece) wired to onSquareActivate.
vi.mock('../board/BoardView', () => ({
  BoardView: (props: BoardViewProps) => {
    const squares: string[] = []
    for (let rank = 8; rank >= 1; rank--) for (const file of 'abcdefgh') squares.push(`${file}${rank}`)
    return (
      <div role="grid" aria-label={props.label} data-orientation={props.orientation}>
        {squares.map((square) => {
          const piece = props.pieces.find((p) => p.square === square)
          return (
            <button
              key={square}
              type="button"
              data-square={square}
              data-selected={props.selectedSquare === square || undefined}
              data-target={props.legalTargets.includes(square as Square) || undefined}
              onClick={() => props.onSquareActivate(square as Square)}
            >
              {square}
              {piece ? ` ${piece.color}${piece.type}` : ''}
            </button>
          )
        })}
      </div>
    )
  },
}))

/** White pawn on e7 about to promote (plus a rook, so a knight promotion is not a draw). */
const PROMOTION_FEN = '8/4P3/8/8/8/8/k7/4K2R w - - 0 1'

function squareButton(square: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-square="${square}"]`)
  if (!element) throw new Error(`square ${square} not found`)
  return element
}

function play(...moves: [string, string][]) {
  for (const [from, to] of moves) {
    fireEvent.click(squareButton(from))
    fireEvent.click(squareButton(to))
  }
}

const announcement = () => document.querySelector('[role="status"]')?.textContent ?? ''
const chipNames = () => [...document.querySelectorAll('.player-chip-name')].map((el) => el.textContent)

let wideLayout = false
const mediaListeners = new Set<() => void>()

/** Wide (desktop) or narrow (phone) layout; switching it notifies the subscribed media queries. */
function useWideLayout(wide: boolean) {
  wideLayout = wide
  window.matchMedia = vi.fn((query: string) => ({
    get matches() {
      return wideLayout && query.includes('min-width: 960px')
    },
    media: query,
    onchange: null,
    addEventListener: (_type: string, listener: () => void) => mediaListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => mediaListeners.delete(listener),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

function switchLayout(wide: boolean) {
  act(() => {
    wideLayout = wide
    mediaListeners.forEach((listener) => listener())
  })
}

beforeEach(() => {
  localStorage.clear()
  useWideLayout(false)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  mediaListeners.clear()
  Reflect.deleteProperty(window, 'matchMedia')
  delete document.documentElement.dataset.theme
})

describe('GameScreen on a phone', () => {
  it('shows both players, the board and the thumb action bar', () => {
    render(<GameScreen />)
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(screen.getByRole('grid', { name: 'Tabuleiro de xadrez, Brancas embaixo' })).toBeTruthy()
    const actions = screen.getByRole('group', { name: 'Ações da partida' })
    expect(within(actions).getByRole('button', { name: 'Desfazer' }).hasAttribute('disabled')).toBe(true)
    expect(within(actions).getByRole('button', { name: 'Virar tabuleiro' })).toBeTruthy()
    expect(within(actions).getByRole('button', { name: 'Menu' })).toBeTruthy()
    // Whose turn it is is also written out, under the bottom chip.
    expect(screen.getByText('Vez das Brancas')).toBeTruthy()
  })

  it('tells screen readers where a selected piece can go, or that it cannot move', () => {
    render(<GameScreen />)
    fireEvent.click(squareButton('e2'))
    expect(announcement()).toBe('Peão em e2: 2 lances possíveis, e3 e e4.')
    fireEvent.click(squareButton('a1'))
    expect(announcement()).toBe('Torre em a1: nenhum lance possível agora.')
    // A tap on the other side's piece: a reminder of whose turn it is.
    fireEvent.click(squareButton('e7'))
    expect(announcement()).toBe('Agora é a vez das Brancas.')
    expect(squareButton('e7').dataset.selected).toBeUndefined()
  })

  it('marks captures among the possible moves', () => {
    render(<GameScreen />)
    play(['e2', 'e4'], ['d7', 'd5'])
    fireEvent.click(squareButton('e4'))
    expect(announcement()).toBe('Peão em e4: 2 lances possíveis, d5 (captura) e e5.')
  })

  it('plays a move with two clicks and announces it in Portuguese', () => {
    render(<GameScreen />)
    fireEvent.click(squareButton('g1'))
    expect(squareButton('g1').dataset.selected).toBeDefined()
    expect(squareButton('f3').dataset.target).toBeDefined()
    fireEvent.click(squareButton('f3'))
    expect(squareButton('f3').textContent).toContain('wn')
    expect(announcement()).toBe('As Brancas jogaram Cf3 (Cavalo para f3).')
  })

  it('undoes one half-move', () => {
    render(<GameScreen />)
    play(['e2', 'e4'])
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(squareButton('e2').textContent).toContain('wp')
    expect(squareButton('e4').textContent).toBe('e4')
    expect(announcement()).toBe('Lance desfeito. Vez das Brancas.')
    expect(screen.getByRole('button', { name: 'Desfazer' }).hasAttribute('disabled')).toBe(true)
  })

  it('flips the board and swaps the chips', () => {
    render(<GameScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Virar tabuleiro' }))
    expect(screen.getByRole('grid').dataset.orientation).toBe('b')
    expect(chipNames()).toEqual(['Brancas', 'Pretas'])
    expect(announcement()).toBe('Tabuleiro virado: Pretas embaixo.')
  })

  it('opens the menu with the move list in Portuguese notation', () => {
    render(<GameScreen />)
    play(['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'])
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    const toggle = within(menu).getByRole('button', { name: /Lances/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    const cells = within(menu)
      .getAllByRole('cell')
      .map((cell) => cell.textContent)
    expect(cells).toEqual(['e4', 'e5', 'Cf3', ''])
  })

  it('asks before throwing away a game in progress', () => {
    render(<GameScreen />)
    play(['e2', 'e4'])
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))

    const confirm = screen.getByRole('alertdialog', { name: 'Começar uma nova partida?' })
    fireEvent.click(within(confirm).getByRole('button', { name: 'Continuar jogando' }))
    expect(squareButton('e4').textContent).toContain('wp')

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Nova partida' }))
    expect(squareButton('e2').textContent).toContain('wp')
    expect(squareButton('e4').textContent).toBe('e4')
    expect(announcement()).toBe('Nova partida. As Brancas começam.')
  })

  it('keeps the menu closed after the screen goes wide and back to narrow', () => {
    vi.useFakeTimers()
    render(<GameScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy()
    switchLayout(true) // e.g. a tablet rotated to landscape
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull()
    switchLayout(false)
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Menu' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('switches to the light theme from the menu', () => {
    render(<GameScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const themeSwitch = screen.getByRole('switch', { name: 'Tema Claro' })
    expect(themeSwitch.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(themeSwitch)
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(JSON.parse(localStorage.getItem('xv.prefs') ?? '{}')).toMatchObject({ theme: 'light' })
    expect(screen.getByRole('switch', { name: 'Tema Claro' }).getAttribute('aria-checked')).toBe('true')
  })

  it('asks which piece a pawn becomes and allows underpromotion', () => {
    render(<GameScreen initialFen={PROMOTION_FEN} />)
    play(['e7', 'e8'])
    const picker = screen.getByRole('dialog', { name: 'Seu Peão chegou ao outro lado!' })
    expect(within(picker).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Dama 9 pontos',
      'Torre 5 pontos',
      'Bispo 3 pontos',
      'Cavalo 3 pontos',
      'Cancelar',
    ])
    fireEvent.click(within(picker).getByRole('button', { name: /Cavalo/ }))
    expect(squareButton('e8').textContent).toContain('wn')
    expect(announcement()).toBe('As Brancas jogaram e8=C (Peão para e8 e vira Cavalo).')
  })

  it('ends the game with a dialog, lets players review the board and play again', () => {
    vi.useFakeTimers()
    render(<GameScreen />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    expect(announcement()).toBe('As Pretas jogaram Dh4 (Dama para h4). Xeque-mate! As Pretas venceram.')
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => vi.advanceTimersByTime(1000))
    const dialog = screen.getByRole('dialog', { name: 'As Pretas venceram!' })
    expect(dialog.textContent).toContain('Xeque-mate: o Rei branco está em xeque e não tem como escapar.')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver tabuleiro' }))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.querySelector('.player-chip.is-won .player-chip-name')?.textContent).toBe('Pretas')

    // Board is read-only now; the action bar offers a new game.
    fireEvent.click(squareButton('e2'))
    expect(squareButton('e2').dataset.selected).toBeUndefined()
    fireEvent.click(screen.getByRole('button', { name: 'Jogar de novo' }))
    expect(squareButton('d8').textContent).toContain('bq')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})

describe('GameScreen on a desktop', () => {
  it('shows the move list and the controls in a side column', () => {
    useWideLayout(true)
    render(<GameScreen />)
    const side = screen.getByRole('complementary', { name: 'Lances e controles' })
    expect(within(side).getByRole('button', { name: /Lances/ }).getAttribute('aria-expanded')).toBe('true')
    expect(within(side).getByText('Nenhum lance ainda. As Brancas começam.')).toBeTruthy()
    expect(within(side).getByText('Vez das Brancas')).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Ações da partida' })).toBeNull()

    play(['e2', 'e4'])
    expect(within(side).getByRole('cell', { name: 'e4' }).getAttribute('aria-current')).toBe('true')
    fireEvent.click(within(side).getByRole('button', { name: 'Virar tabuleiro' }))
    expect(chipNames()).toEqual(['Brancas', 'Pretas'])
  })

  it('replays initial moves without announcing each one', () => {
    useWideLayout(true)
    render(<GameScreen initialMoves={['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']} />)
    expect(announcement()).toBe('')
    const side = screen.getByRole('complementary')
    expect(within(side).getByText('As Brancas venceram!')).toBeTruthy()
    expect(within(side).getByRole('button', { name: 'Jogar de novo' })).toBeTruthy()
  })
})
