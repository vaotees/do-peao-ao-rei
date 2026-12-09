import { act, cleanup, fireEvent, render as rtlRender, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeEngines, type FakeEngine, type FakeEngines } from '../../engine/FakeEngine'
import { PERSONALITIES } from '../../engine/personalities'
import { ChessGame } from '../../game/chessGame'
import type { GameConfig } from '../../game/config'
import type { Square } from '../../game/types'
import { PRESETS } from '../../mentor/settings'
import { resetSeatSettingsStore } from '../../mentor/settingsStore'
import { mentorStorageKey } from '../../mentor/storage'
import type { SeatId } from '../../mentor/types'
import { mateFinaleMs } from '../board/finale'
import type { BoardViewProps } from '../board/types'
import { SLOW_LOADING_MS } from '../game/useComputerOpponent'
import { DRAWN_HINT_MS, GameScreen, HINT_MS, RETRY_FEEDBACK_MS, SHORT_LAYOUT_QUERY } from './GameScreen'

// Games through the screen take several times longer when the full suite runs in parallel on a
// busy machine. Above 5 s one test timing out would leave its act() pending and break every test
// after it in this file (as GameScreen.mentor.test.tsx).
vi.setConfig({ testTimeout: 60_000 })

// The real board has its own tests. This stand-in only exposes the BoardView contract:
// one button per square (labelled with its piece) wired to onSquareActivate, and one tabbable
// square (the keyboard entry point), like the real grid.
vi.mock('../board/BoardView', () => ({
  BoardView: (props: BoardViewProps) => {
    const squares: string[] = []
    for (let rank = 8; rank >= 1; rank--) for (const file of 'abcdefgh') squares.push(`${file}${rank}`)
    const entry = props.selectedSquare ?? (props.orientation === 'w' ? 'a1' : 'h8')
    return (
      <div role="grid" aria-label={props.label} data-orientation={props.orientation} className={props.className}>
        {squares.map((square) => {
          const piece = props.pieces.find((p) => p.square === square)
          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              tabIndex={square === entry ? 0 : -1}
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

/**
 * Renders the screen. A game between friends opens with the private mentor setup: it is
 * completed at once, each player choosing "Sem mentor" (the mentor has its own tests in
 * GameScreen.mentor.test.tsx).
 */
function render(ui: ReactElement) {
  const result = rtlRender(ui)
  finishPrivateSetup()
  return result
}

/**
 * Goes through the private setup of a game between friends, when it shows (the shared step, then
 * a handover before each player's own step). Each step starts from the full mentor (never from
 * anyone's last choice), so each player picks "Sem mentor".
 */
function finishPrivateSetup() {
  const layer = document.querySelector<HTMLElement>('.game-setup-layer')
  if (!layer) return
  const step = within(layer)
  fireEvent.click(step.getByRole('button', { name: 'Continuar' }))
  fireEvent.click(step.getByRole('button', { name: 'Continuar' }))
  fireEvent.click(step.getByRole('radio', { name: 'Sem mentor' }))
  fireEvent.click(step.getByRole('button', { name: 'Pronto' }))
  fireEvent.click(step.getByRole('button', { name: 'Continuar' }))
  fireEvent.click(step.getByRole('radio', { name: 'Sem mentor' }))
  fireEvent.click(step.getByRole('button', { name: 'Começar a partida' }))
}

/** "Virar tabuleiro" lives in the Menu on phones. */
function flipFromMenu() {
  fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
  fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Virar tabuleiro' }))
}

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
/** A checkmate lands in slow motion, with a stronger wave, before the end-of-game dialog opens. */
const finale = () => mateFinaleMs() + 100
const chipNames = () => [...document.querySelectorAll('.player-chip-name')].map((el) => el.textContent)
/** The second line of each chip, top first ("Computador", "pensando", the human's color). */
const chipCaptions = () =>
  [...document.querySelectorAll('.player-chip')].map(
    (chip) => chip.querySelector('.player-chip-caption')?.textContent?.replace(/^, /, '') ?? null,
  )
const statusLine = () => document.querySelector('.game-status')?.textContent ?? ''
/** The short hint over the board (hidden from screen readers), or null. */
const boardHint = () => document.querySelector('.game-hint')
/** A button that cannot be used now but keeps the keyboard focus (aria-disabled). */
const isUnavailable = (button: HTMLElement) => button.getAttribute('aria-disabled') === 'true'
/** The board's one tabbable square. */
const boardEntry = () => document.querySelector<HTMLElement>('[role="gridcell"][tabindex="0"]')
const orientation = () => screen.getByRole('grid').dataset.orientation
const pieceOn = (square: string) => squareButton(square).textContent?.slice(square.length).trim() ?? ''

let wideLayout = false
let shortLayout = false
const mediaListeners = new Set<() => void>()

/**
 * Wide (desktop) or narrow (phone) layout, in a window under 700 px of height or not; switching
 * it notifies the subscribed media queries.
 */
function useWideLayout(wide: boolean, short = false) {
  wideLayout = wide
  shortLayout = short
  window.matchMedia = vi.fn((query: string) => ({
    get matches() {
      return (wideLayout && query.includes('min-width: 960px')) || (shortLayout && query === SHORT_LAYOUT_QUERY)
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

function switchLayout(wide: boolean, short = shortLayout) {
  act(() => {
    wideLayout = wide
    shortLayout = short
    mediaListeners.forEach((listener) => listener())
  })
}

let fakes: FakeEngines
let configureEngine: (engine: FakeEngine) => void = () => {}

beforeEach(() => {
  localStorage.clear()
  // Every player here plays without the mentor, and friends without the curtain.
  for (const seat of ['solo', 'local-w', 'local-b'] satisfies SeatId[]) {
    localStorage.setItem(mentorStorageKey(seat), JSON.stringify(PRESETS.off))
  }
  localStorage.setItem('dpr.hotseat.curtain', 'false')
  resetSeatSettingsStore()
  useWideLayout(false)
  configureEngine = () => {}
  fakes = installFakeEngines((engine) => configureEngine(engine))
  // jsdom has no canvas (and says so on the console): the winner's confetti just skips drawing.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

afterEach(() => {
  cleanup()
  fakes.restore()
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
    expect(isUnavailable(within(actions).getByRole('button', { name: 'Desfazer' }))).toBe(true)
    expect(within(actions).getByRole('button', { name: 'Menu' })).toBeTruthy()
    // "Virar" lives in the Menu: the bar keeps its room for the mentor's "Dica" and "Mentor".
    expect(within(actions).queryByRole('button', { name: /Virar/ })).toBeNull()
    // Whose turn it is is also written out, under the bottom chip.
    expect(screen.getByText('Vez das Brancas')).toBeTruthy()
  })

  it('tells screen readers where a selected piece can go, or that it cannot move', () => {
    render(<GameScreen />)
    fireEvent.click(squareButton('e2'))
    expect(announcement()).toBe('Peão em e2: 2 lances possíveis, e3 e e4.')
    fireEvent.click(squareButton('a1'))
    expect(announcement()).toBe('Torre em a1: nenhum lance possível agora.')
    // A tap on the other side's piece: a reminder of whose turn it is, said and shown.
    fireEvent.click(squareButton('e7'))
    expect(announcement()).toBe('Agora é a vez das Brancas.')
    expect(squareButton('e7').dataset.selected).toBeUndefined()
    expect(boardHint()?.textContent).toBe('Agora é a vez das Brancas.')
  })

  it('shows the turn hint for a moment only, hidden from screen readers', () => {
    vi.useFakeTimers()
    render(<GameScreen />)
    fireEvent.click(squareButton('e7'))
    const hint = boardHint()!
    expect(hint.getAttribute('aria-hidden')).toBe('true')
    act(() => vi.advanceTimersByTime(HINT_MS - 1))
    expect(boardHint()).not.toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(boardHint()).toBeNull()
    // A legal tap shows nothing.
    fireEvent.click(squareButton('e2'))
    expect(boardHint()).toBeNull()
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
    expect(isUnavailable(screen.getByRole('button', { name: 'Desfazer' }))).toBe(true)
  })

  it('keeps the focus on "Desfazer" when nothing is left to undo', () => {
    render(<GameScreen />)
    const undo = screen.getByRole('button', { name: 'Desfazer' })
    // Nothing to undo yet: the button says so but stays in the tab order, and does nothing.
    expect(undo.hasAttribute('disabled')).toBe(false)
    fireEvent.click(undo)
    expect(announcement()).toBe('')

    play(['e2', 'e4'])
    expect(isUnavailable(undo)).toBe(false)
    undo.focus()
    fireEvent.click(undo)
    expect(pieceOn('e2')).toBe('wp')
    expect(isUnavailable(undo)).toBe(true)
    expect(document.activeElement).toBe(undo)
  })

  it('flips the board and swaps the chips', () => {
    render(<GameScreen />)
    flipFromMenu()
    expect(screen.getByRole('grid').dataset.orientation).toBe('b')
    expect(chipNames()).toEqual(['Brancas', 'Pretas'])
    expect(announcement()).toBe('Tabuleiro virado: Pretas embaixo.')
    // The menu closes, and the focus is back on its button.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' }))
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

  it('says that a game in progress will end before starting a new one', () => {
    vi.useFakeTimers()
    render(<GameScreen />)
    play(['e2', 'e4'])
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))

    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe(
      'A partida atual vai terminar.',
    )
    // The current configuration (a friend) is preselected.
    expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: 'Amigo no mesmo aparelho' }).checked).toBe(true)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByRole('dialog', { name: 'Nova partida' })).toBeNull()
    expect(squareButton('e4').textContent).toContain('wp')

    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Nova partida' })).getByRole('button', { name: 'Começar' }))
    expect(squareButton('e2').textContent).toContain('wp')
    expect(squareButton('e4').textContent).toBe('e4')
    expect(announcement()).toBe('Nova partida. As Brancas começam.')
    // Two friends never load the computer.
    expect(fakes.created.opponent).toHaveLength(0)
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
    expect(JSON.parse(localStorage.getItem('dpr.prefs') ?? '{}')).toMatchObject({ theme: 'light' })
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

    act(() => vi.advanceTimersByTime(finale()))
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
    // The pressed button is gone (no result now). Between friends every game starts with the
    // private mentor setup, which takes the focus; then the focus goes to the board.
    expect(screen.queryByRole('button', { name: 'Jogar de novo' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dois jogadores, um aparelho' }))
    finishPrivateSetup()
    expect(document.activeElement).toBe(boardEntry())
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

  it('folds the notation key on a short window, so the mentor card keeps its room', () => {
    useWideLayout(true, true)
    render(<GameScreen />)
    const side = screen.getByRole('complementary', { name: 'Lances e controles' })
    expect(within(side).queryByRole('list', { name: 'Letras das peças' })).toBeNull()
    const key = within(side).getByRole('button', { name: 'Letras das peças' })
    expect(key.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(key)
    expect(key.getAttribute('aria-expanded')).toBe('true')
    expect(within(side).getByRole('list', { name: 'Letras das peças' }).textContent).toContain('D Dama')

    // A taller window shows the key as always, without the button.
    switchLayout(true, false)
    expect(within(side).queryByRole('button', { name: 'Letras das peças' })).toBeNull()
    expect(within(side).getByRole('list', { name: 'Letras das peças' })).toBeTruthy()
  })

  it('replays initial moves without announcing each one', () => {
    useWideLayout(true)
    render(<GameScreen initialMoves={['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']} />)
    expect(announcement()).toBe('')
    const side = screen.getByRole('complementary')
    expect(within(side).getByText('As Brancas venceram!')).toBeTruthy()
    expect(within(side).getByRole('button', { name: 'Jogar de novo' })).toBeTruthy()
  })

  it('moves the focus to the board after "Jogar de novo" in the side column', () => {
    useWideLayout(true)
    render(<GameScreen initialMoves={['f3', 'e5', 'g4', 'Qh4#']} />)
    const playAgain = within(screen.getByRole('complementary')).getByRole('button', { name: 'Jogar de novo' })
    playAgain.focus()
    fireEvent.click(playAgain)
    expect(pieceOn('d8')).toBe('bq')
    // The private setup of the new game comes first.
    finishPrivateSetup()
    expect(document.activeElement).toBe(boardEntry())
  })

  it('keeps the focus on the side column\'s "Desfazer" when nothing is left to undo', () => {
    useWideLayout(true)
    render(<GameScreen />)
    play(['e2', 'e4'])
    const undo = within(screen.getByRole('complementary')).getByRole('button', { name: 'Desfazer' })
    undo.focus()
    fireEvent.click(undo)
    expect(isUnavailable(undo)).toBe(true)
    expect(document.activeElement).toBe(undo)
  })
})

// ---------------------------------------------------------------------------------------------
// Against the computer (stage 2). The engine is a FakeEngine: each test answers its searches.

const CALMO_WHITE: GameConfig = { opponent: 'computer', personality: 'calmo', humanColor: 'w' }
const AFIADO_BLACK: GameConfig = { opponent: 'computer', personality: 'afiado', humanColor: 'b' }

/** Lets timers and promise callbacks run (the computer never answers faster than minThinkMs). */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const opponentEngine = () => fakes.latest('opponent')!

/** The computer answers its pending search with `move` and the reply lands on the board. */
async function computerPlays(move: string) {
  await wait(0)
  const search = opponentEngine().latestPending()
  if (!search) throw new Error('the computer is not thinking')
  search.reply(move)
  await wait(1000)
}

const undoButton = () => screen.getByRole('button', { name: 'Desfazer' })

/** The sentence under a dialog's title (what it is described by). */
const dialogDescription = (dialog: HTMLElement) =>
  document.getElementById(dialog.getAttribute('aria-describedby') ?? '')?.textContent ?? null

/**
 * The note that describes the "Jogar com um amigo" of the error dialog or of the slow notice (it
 * sits with the button, in the attention tone), or null when there is none.
 */
function endsGameNote(container: HTMLElement): HTMLElement | null {
  const friend = within(container).getByRole('button', { name: 'Jogar com um amigo' })
  const id = friend.getAttribute('aria-describedby')
  const note = id ? document.getElementById(id) : null
  if (note) {
    expect(note.parentElement).toBe(friend.parentElement)
    expect(note.className).toBe('game-ends-note')
  }
  return note
}

describe('GameScreen against the computer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it("puts the human's color at the bottom and names both players", async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    await wait(0)
    expect(orientation()).toBe('w')
    expect(chipNames()).toEqual(['Calmo', 'Você'])
    expect(chipCaptions()).toEqual(['Computador', 'Brancas'])
    expect(statusLine()).toBe('Sua vez')
    // White moves first: the computer waits.
    expect(opponentEngine().searches).toHaveLength(0)
  })

  it('flips the board when the human plays Black, and the computer opens', async () => {
    render(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    expect(orientation()).toBe('b')
    expect(screen.getByRole('grid', { name: 'Tabuleiro de xadrez, Pretas embaixo' })).toBeTruthy()
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(chipCaptions()).toEqual(['pensando', 'Pretas'])
    expect(statusLine()).toBe('Vez do Afiado')
    expect(opponentEngine().latestPending()?.options).toMatchObject({ skillLevel: PERSONALITIES.afiado.skillLevel })
    // The color was chosen, not drawn: nothing to point out.
    expect(boardHint()).toBeNull()

    await computerPlays('e2e4')
    expect(pieceOn('e4')).toBe('wp')
    expect(announcement()).toBe('O Afiado jogou o Peão para e4.')
    expect(chipCaptions()).toEqual(['Computador', 'Pretas'])
    expect(statusLine()).toBe('Sua vez')
    // "Virar" still works.
    flipFromMenu()
    expect(orientation()).toBe('w')
  })

  it("lets the human move only their own pieces, and only on their turn", async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    await wait(0)
    fireEvent.click(squareButton('e7'))
    expect(squareButton('e7').dataset.selected).toBeUndefined()
    expect(announcement()).toBe('Essa peça é do computador. Você joga com as Brancas.')
    // Also on the board, in short lines, for a moment.
    expect([...boardHint()!.children].map((line) => line.textContent)).toEqual([
      'Essa peça é do computador.',
      'Você joga com as Brancas.',
    ])

    play(['e2', 'e4'])
    expect(announcement()).toBe('Você jogou o Peão para e4.')
    expect(chipCaptions()).toEqual(['pensando', 'Brancas'])
    expect(statusLine()).toBe('Vez do Calmo')
    // The computer is thinking: nothing can be picked up.
    fireEvent.click(squareButton('d2'))
    expect(squareButton('d2').dataset.selected).toBeUndefined()
    expect(announcement()).toBe('Espere um pouquinho: agora é a vez do Calmo.')
    expect(boardHint()?.textContent).toBe('Espere: o Calmo está pensando.')

    await wait(0)
    opponentEngine().latestPending()!.reply('g8f6')
    await wait(PERSONALITIES.calmo.minThinkMs - 1)
    expect(pieceOn('f6')).toBe('')
    await wait(1)
    expect(pieceOn('f6')).toBe('bn')
    expect(announcement()).toBe('O Calmo jogou o Cavalo para f6.')
    // "Espere" was about the computer's turn: its move takes the hint away at once.
    expect(boardHint()).toBeNull()
    fireEvent.click(squareButton('d2'))
    expect(squareButton('d2').dataset.selected).toBeDefined()
  })

  it('shows "Preparando o computador" while the engine loads, without blocking the first move', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    await wait(0)
    expect(chipCaptions()).toEqual(['Preparando o computador', 'Brancas'])
    expect(statusLine()).toBe('Sua vez')
    // How much is ready, next to the words.
    act(() => opponentEngine().reportProgress(0.45))
    expect(chipCaptions()).toEqual(['Preparando o computador 45%', 'Brancas'])
    play(['e2', 'e4'])
    expect(pieceOn('e4')).toBe('wp')
    // The chip already says it: the status line only says whose turn it is.
    expect(statusLine()).toBe('Vez do Calmo')
    fireEvent.click(squareButton('d2'))
    expect(boardHint()?.textContent).toBe('Espere: o computador está se preparando.')

    act(() => opponentEngine().finishLoading())
    expect(chipCaptions()).toEqual(['pensando', 'Brancas'])
    expect(statusLine()).toBe('Vez do Calmo')
    await computerPlays('e7e5')
    expect(pieceOn('e5')).toBe('bp')
  })

  it("undoes the human's move and the computer's reply", async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    await wait(0)
    expect(isUnavailable(undoButton())).toBe(true)
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    fireEvent.click(undoButton())
    expect(pieceOn('e2')).toBe('wp')
    expect(pieceOn('e7')).toBe('bp')
    expect(announcement()).toBe('Seu lance e a resposta do Calmo foram desfeitos. Sua vez.')
    expect(isUnavailable(undoButton())).toBe(true)
    await wait(5000)
    expect(opponentEngine().pending()).toHaveLength(0)
  })

  it('undo while the computer thinks cancels its search and takes back only the human move', async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    const search = opponentEngine().latestPending()!
    fireEvent.click(undoButton())
    expect(search.aborted).toBe(true)
    expect(pieceOn('e2')).toBe('wp')
    expect(announcement()).toBe('Lance desfeito. Sua vez.')
    search.reply('e7e5')
    await wait(5000)
    expect(pieceOn('e5')).toBe('')
    expect(opponentEngine().searches).toHaveLength(1)
  })

  it('undo as Black waits for a human move, then goes back to the human turn', async () => {
    render(<GameScreen config={AFIADO_BLACK} />)
    await computerPlays('e2e4')
    // Only the computer has moved: nothing of the human's to take back.
    expect(isUnavailable(undoButton())).toBe(true)
    fireEvent.click(undoButton())
    expect(pieceOn('e4')).toBe('wp')

    play(['e7', 'e5'])
    expect(isUnavailable(undoButton())).toBe(false)
    fireEvent.click(undoButton()) // the computer was thinking: one move back
    expect(pieceOn('e7')).toBe('bp')
    expect(pieceOn('e4')).toBe('wp')

    play(['c7', 'c5'])
    await computerPlays('g1f3')
    fireEvent.click(undoButton()) // the reply came: two moves back
    expect(pieceOn('c7')).toBe('bp')
    expect(pieceOn('g1')).toBe('wn')
    expect(pieceOn('e4')).toBe('wp')
    expect(statusLine()).toBe('Sua vez')
  })

  it("speaks to the human at the end, and undo takes back only the human's winning move", async () => {
    useWideLayout(true)
    render(<GameScreen config={{ opponent: 'computer', personality: 'equilibrado', humanColor: 'b' }} />)
    await computerPlays('f2f3')
    play(['e7', 'e5'])
    await computerPlays('g2g4')
    play(['d8', 'h4'])
    expect(announcement()).toBe('Você jogou a Dama para h4. Xeque-mate! Você venceu.')
    await wait(finale())
    const dialog = screen.getByRole('dialog', { name: 'Você venceu!' })
    expect(dialog.textContent).toContain('Xeque-mate: o Rei do Equilibrado está em xeque e não tem como escapar.')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ver tabuleiro' }))
    await wait(1000)
    expect(statusLine()).toBe('Você venceu!')
    expect(document.querySelector('.player-chip.is-won .player-chip-name')?.textContent).toBe('Você')

    fireEvent.click(undoButton())
    expect(pieceOn('d8')).toBe('bq')
    expect(pieceOn('g4')).toBe('wp')
    expect(statusLine()).toBe('Sua vez')
  })

  it('tells the human kindly when the computer wins, and "Jogar de novo" keeps the configuration', async () => {
    useWideLayout(true)
    const onConfigChange = vi.fn()
    render(<GameScreen config={CALMO_WHITE} onConfigChange={onConfigChange} />)
    play(['f2', 'f3'])
    await computerPlays('e7e5')
    play(['g2', 'g4'])
    await computerPlays('d8h4')
    expect(announcement()).toBe('O Calmo jogou a Dama para h4. Xeque-mate! O Calmo venceu desta vez.')
    await wait(finale())
    const dialog = screen.getByRole('dialog', { name: 'O Calmo venceu desta vez.' })
    expect(dialog.textContent).toContain('Xeque-mate: o seu Rei está em xeque e não tem como escapar.')

    const newGames = opponentEngine().newGameCalls
    fireEvent.click(within(dialog).getByRole('button', { name: 'Jogar de novo' }))
    await wait(1000)
    expect(pieceOn('d8')).toBe('bq')
    expect(chipNames()).toEqual(['Calmo', 'Você'])
    expect(opponentEngine().newGameCalls).toBe(newGames + 1)
    expect(announcement()).toBe('Nova partida contra o Calmo. Você joga com as Brancas e começa.')
    expect(onConfigChange).not.toHaveBeenCalled()
    // The dialog's button is gone: the focus goes to the board.
    expect(document.activeElement).toBe(boardEntry())
  })

  it('Nova partida → Computador → Afiado → Pretas → Começar', async () => {
    useWideLayout(true)
    const onConfigChange = vi.fn()
    render(<GameScreen onConfigChange={onConfigChange} />)
    play(['e2', 'e4']) // a game between friends is going on
    fireEvent.click(screen.getByRole('button', { name: 'Nova partida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(dialog.textContent).toContain('A partida atual vai terminar.')

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Computador' }))
    expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: 'Calmo' }).checked).toBe(true)
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Afiado' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Pretas' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Começar' }))

    expect(onConfigChange).toHaveBeenCalledWith(AFIADO_BLACK)
    expect(pieceOn('e4')).toBe('')
    expect(orientation()).toBe('b')
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(announcement()).toBe('Nova partida contra o Afiado. Você joga com as Pretas. O Afiado começa.')
    await wait(0)
    expect(opponentEngine().newGameCalls).toBe(1)
    expect(opponentEngine().latestPending()?.options).toMatchObject({ skillLevel: 12, depth: 14 })
    await computerPlays('d2d4')
    expect(pieceOn('d4')).toBe('wp')
  })

  it('opens Nova partida with the current game preselected', async () => {
    useWideLayout(true)
    render(<GameScreen config={{ opponent: 'computer', personality: 'equilibrado', humanColor: 'random' }} />)
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: 'Nova partida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: 'Computador' }).checked).toBe(true)
    expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: 'Equilibrado' }).checked).toBe(true)
    expect(within(dialog).getByRole<HTMLInputElement>('radio', { name: 'Sortear' }).checked).toBe(true)
    // No move yet: nothing to lose.
    expect(dialog.getAttribute('aria-describedby')).toBeNull()
  })

  it('draws the color again at every new game with "Sortear"', async () => {
    useWideLayout(true)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.7)
    render(<GameScreen config={{ opponent: 'computer', personality: 'calmo', humanColor: 'random' }} />)
    await wait(0)
    expect(orientation()).toBe('b')
    expect(chipCaptions()[1]).toBe('Pretas')

    random.mockReturnValue(0.2)
    fireEvent.click(screen.getByRole('button', { name: 'Nova partida' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Nova partida' })).getByRole('button', { name: 'Começar' }))
    await wait(1000)
    expect(orientation()).toBe('w')
    expect(chipCaptions()[1]).toBe('Brancas')
    // The draw is shown on the board too, not only told to screen readers.
    expect(boardHint()?.textContent).toBe('Sorteio: você joga com as Brancas.')
    expect(announcement()).toBe('Nova partida contra o Calmo. Sorteio: você joga com as Brancas e começa.')
  })

  it('shows and says the drawn color when a game opens with "Sortear" (a link or a reload)', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.7)
    render(<GameScreen config={{ opponent: 'computer', personality: 'calmo', humanColor: 'random' }} />)
    await wait(0)
    expect(orientation()).toBe('b')
    expect(boardHint()?.textContent).toBe('Sorteio: você joga com as Pretas.')
    expect(boardHint()?.getAttribute('aria-hidden')).toBe('true')
    expect(announcement()).toBe('Nova partida contra o Calmo. Sorteio: você joga com as Pretas. O Calmo começa.')
    await wait(DRAWN_HINT_MS)
    expect(boardHint()).toBeNull()
  })

  it('offers to try again with a fresh engine when the computer cannot be prepared', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    const broken = opponentEngine()
    act(() => broken.failLoading())
    await wait(0)
    const alert = screen.getByRole('alertdialog', { name: 'Não consegui preparar o computador.' })
    expect(document.activeElement).toBe(within(alert).getByRole('button', { name: 'Tentar de novo' }))
    // The human already moved: "Jogar com um amigo" would end this game, and says so.
    expect(endsGameNote(alert)?.textContent).toBe('A partida atual vai terminar.')
    // It does not go away with Esc: the computer cannot play until the person chooses.
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeTruthy()

    fireEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }))
    // "Tentando…" for a moment, then the dialog closes while the fresh engine loads.
    await wait(RETRY_FEEDBACK_MS)
    await wait(1000)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(broken.disposed).toBe(true)
    const fresh = opponentEngine()
    expect(fresh).not.toBe(broken)
    act(() => fresh.finishLoading())
    await computerPlays('e7e5')
    expect(pieceOn('e5')).toBe('bp')
  })

  it('also shows the error when a search fails, and can switch to a game with a friend', async () => {
    const onConfigChange = vi.fn()
    render(<GameScreen config={CALMO_WHITE} onConfigChange={onConfigChange} />)
    play(['e2', 'e4'])
    await wait(0)
    opponentEngine().latestPending()!.fail(new Error('boom'))
    await wait(0)
    // The engine was ready: the computer stopped, it did not fail to load.
    const alert = screen.getByRole('alertdialog', { name: 'O computador parou de responder.' })
    // A move is on the board: next to the buttons, the game that would end is pointed out.
    expect(endsGameNote(alert)?.textContent).toBe('A partida atual vai terminar.')
    fireEvent.click(within(alert).getByRole('button', { name: 'Jogar com um amigo' }))
    await wait(1000)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onConfigChange).toHaveBeenCalledWith({ opponent: 'friend' })
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(pieceOn('e4')).toBe('')
    expect(announcement()).toBe('Nova partida. As Brancas começam.')
    // The friends' private setup takes the focus; once done, the Menu button has it on a phone
    // (never the page).
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dois jogadores, um aparelho' }))
    finishPrivateSetup()
    expect(document.activeElement).toBe(boardEntry())
  })

  it('says plainly when the computer stops in the middle of the game, and "Tentar de novo" goes on from there', async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    play(['g1', 'f3'])
    await wait(0)
    const broken = opponentEngine()
    const position = broken.latestPending()!.fen
    // The engine crashes while the computer thinks.
    act(() => broken.setStatus('error'))
    await wait(0)
    const alert = screen.getByRole('alertdialog', { name: 'O computador parou de responder.' })
    expect(dialogDescription(alert)).toBe('Tente de novo: a partida continua de onde parou.')
    expect(alert.textContent).not.toContain('internet')
    // Only "Jogar com um amigo" ends the game: "Tentar de novo" is described by nothing.
    expect(endsGameNote(alert)?.textContent).toBe('A partida atual vai terminar.')
    const retry = within(alert).getByRole('button', { name: 'Tentar de novo' })
    expect(retry.hasAttribute('aria-describedby')).toBe(false)

    fireEvent.click(retry)
    await wait(0)
    // "Tentando…" keeps the same words, then the dialog closes on the fresh engine.
    expect(screen.getByRole('alertdialog', { name: 'O computador parou de responder.' })).toBe(alert)
    expect(dialogDescription(alert)).toBe('Tente de novo: a partida continua de onde parou.')
    await wait(RETRY_FEEDBACK_MS)
    await wait(1000)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const fresh = opponentEngine()
    expect(fresh).not.toBe(broken)
    // The very same position: the computer answers the human's last move.
    expect(fresh.latestPending()?.fen).toBe(position)
    await computerPlays('b8c6')
    expect(pieceOn('f3')).toBe('wn')
    expect(pieceOn('c6')).toBe('bn')
    expect(pieceOn('e5')).toBe('bp')
  })

  it('after the computer stopped, a retry that fails again still says nothing about the internet', async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    play(['d2', 'd4'])
    // An answer that is not a legal move: the computer is broken, not missing.
    await computerPlays('e2e4')
    const alert = screen.getByRole('alertdialog', { name: 'O computador parou de responder.' })

    // The fresh engine of "Tentar de novo" does not even load.
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    fireEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }))
    await wait(0)
    act(() => opponentEngine().failLoading())
    await wait(RETRY_FEEDBACK_MS)
    expect(screen.getByRole('alertdialog', { name: 'O computador parou de responder.' })).toBe(alert)
    expect(dialogDescription(alert)).toBe('Ainda não deu certo. Tente de novo ou jogue com um amigo neste aparelho.')
    expect(announcement()).toBe('Ainda não deu certo. Tente de novo ou jogue com um amigo neste aparelho.')
    expect(pieceOn('d4')).toBe('wp')
  })

  it('"Jogar com um amigo" warns about nothing when no move was played yet', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    // The computer plays White and cannot get ready for its first move.
    render(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    act(() => opponentEngine().failLoading())
    await wait(0)
    const alert = screen.getByRole('alertdialog', { name: 'Não consegui preparar o computador.' })
    expect(endsGameNote(alert)).toBeNull()
    expect(alert.textContent).not.toContain('A partida atual vai terminar.')
  })

  it('starts a new game when the configuration from outside changes (the URL)', async () => {
    const { rerender } = render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    const search = opponentEngine().latestPending()!
    rerender(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    expect(search.aborted).toBe(true)
    expect(pieceOn('e4')).toBe('')
    expect(orientation()).toBe('b')
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    // The same configuration again changes nothing.
    await computerPlays('e2e4')
    rerender(<GameScreen config={{ ...AFIADO_BLACK }} />)
    await wait(0)
    expect(pieceOn('e4')).toBe('wp')
  })

  it('undo counts on the live game: a reply that has just landed is taken back too', async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    const search = opponentEngine().latestPending()!
    await act(async () => {
      search.reply('e7e5')
      // The reply lands on the game, and the tap comes before React shows it.
      await vi.advanceTimersByTimeAsync(PERSONALITIES.calmo.minThinkMs)
      fireEvent.click(undoButton())
    })
    expect(pieceOn('e2')).toBe('wp')
    expect(pieceOn('e7')).toBe('bp')
    expect(pieceOn('e5')).toBe('')
    expect(announcement()).toBe('Seu lance e a resposta do Calmo foram desfeitos. Sua vez.')
    expect(statusLine()).toBe('Sua vez')
  })

  it('stops the old search before a new game resets the board', async () => {
    configureEngine = (engine) => {
      engine.ignoreAbort = true
    }
    // The computer plays White and thinks at the start position; then the URL asks for a game in
    // which the human plays White, at the very same position.
    const { rerender } = render(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    const search = opponentEngine().latestPending()!
    const reset = ChessGame.prototype.reset
    const abortedAtReset: boolean[] = []
    const spy = vi.spyOn(ChessGame.prototype, 'reset').mockImplementation(function (this: ChessGame, fen?: string) {
      abortedAtReset.push(search.options.signal?.aborted ?? false)
      reset.call(this, fen)
    })
    rerender(<GameScreen config={CALMO_WHITE} />)
    await wait(0)
    spy.mockRestore()
    expect(abortedAtReset).toEqual([true])
    // Its late answer is never played as the human's first move.
    search.reply('e2e4')
    await wait(5000)
    expect(pieceOn('e4')).toBe('')
    expect(statusLine()).toBe('Sua vez')
  })

  it('shows "Tentando…" for a moment, then says when it still does not work', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    act(() => opponentEngine().failLoading())
    await wait(0)
    const alert = screen.getByRole('alertdialog', { name: 'Não consegui preparar o computador.' })
    const description = () => document.getElementById(alert.getAttribute('aria-describedby')!)?.textContent
    expect(description()).toBe('Pode ser a conexão com a internet. Tente de novo ou jogue com um amigo neste aparelho.')
    const retry = within(alert).getByRole('button', { name: 'Tentar de novo' })
    fireEvent.click(retry)
    await wait(0)
    // Busy, but it keeps the focus (aria-disabled, not disabled); the friend game stays available.
    expect(retry.textContent).toBe('Tentando…')
    expect(retry.getAttribute('aria-busy')).toBe('true')
    expect(isUnavailable(retry)).toBe(true)
    expect(document.activeElement).toBe(retry)
    expect(within(alert).getByRole('button', { name: 'Jogar com um amigo' }).hasAttribute('disabled')).toBe(false)
    // Another tap meanwhile does nothing.
    const engines = fakes.created.opponent.length
    fireEvent.click(retry)
    await wait(0)
    expect(fakes.created.opponent).toHaveLength(engines)

    // The fresh engine fails at once too: the dialog stays, with new words, said once.
    act(() => opponentEngine().failLoading())
    await wait(RETRY_FEEDBACK_MS - 1)
    expect(retry.textContent).toBe('Tentando…')
    await wait(1)
    expect(screen.getByRole('alertdialog')).toBe(alert)
    expect(retry.textContent).toBe('Tentar de novo')
    expect(retry.hasAttribute('aria-busy')).toBe(false)
    expect(description()).toBe('Ainda não deu certo. Confira a internet e tente de novo.')
    expect(announcement()).toBe('Ainda não deu certo. Confira a internet e tente de novo.')
    expect(document.activeElement).toBe(retry)
  })

  it('closes the dialog while the fresh engine loads, and says so if it fails again later', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    act(() => opponentEngine().failLoading())
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await wait(RETRY_FEEDBACK_MS)
    // Still loading: the chip shows it, the dialog gets out of the way.
    await wait(1000)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(chipCaptions()[0]).toBe('Preparando o computador')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menu' }))

    act(() => opponentEngine().failLoading())
    await wait(0)
    const alert = screen.getByRole('alertdialog', { name: 'Não consegui preparar o computador.' })
    expect(document.getElementById(alert.getAttribute('aria-describedby')!)?.textContent).toBe(
      'Ainda não deu certo. Confira a internet e tente de novo.',
    )
  })

  it('returns the focus to the board on a desktop after a successful retry', async () => {
    useWideLayout(true)
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    play(['e2', 'e4'])
    await wait(0)
    act(() => opponentEngine().failLoading())
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await wait(0)
    act(() => opponentEngine().finishLoading())
    await wait(RETRY_FEEDBACK_MS)
    await wait(1000)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(boardEntry())
  })

  it('offers to play with a friend when the computer takes long to load on its turn', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const notice = () => screen.queryByRole('group', { name: 'Está demorando um pouco.' })
    render(<GameScreen config={AFIADO_BLACK} />)
    await wait(SLOW_LOADING_MS - 1)
    expect(notice()).toBeNull()
    await wait(1)
    expect(notice()?.textContent).toContain('Você pode esperar ou jogar com um amigo.')
    expect(announcement()).toBe('Está demorando um pouco. Você pode esperar ou jogar com um amigo.')
    // No move was played yet: "Jogar com um amigo" ends nothing, and says nothing of the kind.
    expect(endsGameNote(notice()!)).toBeNull()
    expect(notice()?.textContent).not.toContain('A partida atual vai terminar.')
    // The chip still shows the progress meanwhile.
    act(() => opponentEngine().reportProgress(0.6))
    expect(chipCaptions()[0]).toBe('Preparando o computador 60%')

    // The engine gets ready: the notice goes away, and a focus inside it moves to the board.
    within(notice()!).getByRole('button', { name: 'Jogar com um amigo' }).focus()
    act(() => opponentEngine().finishLoading())
    expect(notice()).toBeNull()
    expect(document.activeElement).toBe(boardEntry())
    expect(chipCaptions()[0]).toBe('pensando')
  })

  it('"Jogar com um amigo" on the slow notice starts a game between friends', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const onConfigChange = vi.fn()
    render(<GameScreen config={AFIADO_BLACK} onConfigChange={onConfigChange} />)
    await wait(SLOW_LOADING_MS)
    const notice = screen.getByRole('group', { name: 'Está demorando um pouco.' })
    fireEvent.click(within(notice).getByRole('button', { name: 'Jogar com um amigo' }))
    expect(onConfigChange).toHaveBeenCalledWith({ opponent: 'friend' })
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(screen.queryByRole('group', { name: 'Está demorando um pouco.' })).toBeNull()
    // The friends' private setup first, then the board.
    finishPrivateSetup()
    expect(document.activeElement).toBe(boardEntry())
  })

  it('shows the slow notice only while the human waits for the computer', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    render(<GameScreen config={CALMO_WHITE} />)
    await wait(SLOW_LOADING_MS * 2)
    // The human is thinking about the first move: nothing to wait for.
    expect(screen.queryByRole('group', { name: 'Está demorando um pouco.' })).toBeNull()
    play(['e2', 'e4'])
    const notice = screen.getByRole('group', { name: 'Está demorando um pouco.' })
    // A move is on the board: "Jogar com um amigo" would end this game, and says so, as the error
    // dialog does.
    expect(endsGameNote(notice)?.textContent).toBe('A partida atual vai terminar.')
  })

  it('stops the computer when the screen goes away', async () => {
    const { unmount } = render(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    const search = opponentEngine().latestPending()!
    unmount()
    expect(search.aborted).toBe(true)
  })
})

describe('GameScreen kept alive while another screen shows (hidden)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('shows and says nothing while hidden; the computer still finishes its move', async () => {
    const { rerender } = render(<GameScreen config={AFIADO_BLACK} />)
    await wait(0)
    rerender(<GameScreen config={AFIADO_BLACK} hidden />)
    const root = document.querySelector<HTMLElement>('.game-screen')!
    expect(root.hidden).toBe(true)
    await computerPlays('e2e4')
    expect(pieceOn('e4')).toBe('wp')
    expect(announcement()).toBe('')

    // Back on screen: what was said meanwhile is not repeated, what comes next is.
    rerender(<GameScreen config={AFIADO_BLACK} />)
    expect(root.hidden).toBe(false)
    expect(announcement()).toBe('')
    play(['e7', 'e5'])
    expect(announcement()).not.toBe('')
  })

  it('closes the menu when it hides, and tells the app whether a game is being played', async () => {
    const onProgressChange = vi.fn()
    const { rerender } = render(<GameScreen config={CALMO_WHITE} onProgressChange={onProgressChange} />)
    await wait(0)
    expect(onProgressChange).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeTruthy()

    rerender(<GameScreen config={CALMO_WHITE} onProgressChange={onProgressChange} hidden />)
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull()
    rerender(<GameScreen config={CALMO_WHITE} onProgressChange={onProgressChange} />)
    await wait(500)
    expect(screen.queryByRole('dialog', { name: 'Menu' })).toBeNull()

    play(['e2', 'e4'])
    expect(onProgressChange).toHaveBeenLastCalledWith(true)
  })

  it('between friends, a promotion choice left open waits behind the curtain on return, then takes the focus', async () => {
    const layers = () =>
      [...document.querySelectorAll('.modal-layer')].map((layer) => ({
        panel: layer.querySelector('.modal-panel')?.className.replace('modal-panel ', ''),
        inert: layer.hasAttribute('inert'),
      }))
    /** The curtain takes no tap for a moment after it opens; it fades out after the tap. */
    async function liftCurtain() {
      await wait(500)
      fireEvent.click(screen.getByRole('button', { name: 'Vez das Brancas' }))
      await wait(400)
    }
    const ui = (hidden: boolean) => <GameScreen initialFen={PROMOTION_FEN} privateSetupDone={{ curtain: true }} hidden={hidden} />
    const { rerender } = render(ui(false))
    await liftCurtain()
    play(['e7', 'e8'])
    expect(layers()).toEqual([{ panel: 'dialog promotion', inert: false }])

    // Another screen shows (the browser's Back closes nothing here), then the game again.
    rerender(ui(true))
    await wait(500)
    rerender(ui(false))
    await wait(10)
    // Whoever holds the device now may be the other player: the curtain alone, usable and
    // holding the focus. The choice waits behind it.
    expect(layers()).toEqual([{ panel: 'curtain', inert: false }])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Vez das Brancas' }))

    await liftCurtain()
    expect(layers()).toEqual([{ panel: 'dialog promotion', inert: false }])
    const picker = screen.getByRole('dialog', { name: 'Seu Peão chegou ao outro lado!' })
    const queen = within(picker).getByRole('button', { name: /Dama/ })
    expect(document.activeElement).toBe(queen)
    fireEvent.click(queen)
    expect(pieceOn('e8')).toBe('wq')
  })

  it('a promotion choice that came back gives the focus to the board when it closes (what opened it is gone)', async () => {
    const ui = (hidden: boolean) => <GameScreen initialFen={PROMOTION_FEN} privateSetupDone={{ curtain: false }} hidden={hidden} />
    const { rerender } = render(ui(false))
    play(['e7', 'e8'])
    expect(screen.getByRole('dialog', { name: 'Seu Peão chegou ao outro lado!' })).toBeTruthy()

    // Another screen shows, then the game again: that screen's button had the focus, and the
    // screen leaves the page right after.
    rerender(ui(true))
    await wait(500)
    const otherScreenButton = document.body.appendChild(document.createElement('button'))
    otherScreenButton.focus()
    rerender(ui(false))
    await wait(10)
    otherScreenButton.remove()

    const picker = screen.getByRole('dialog', { name: 'Seu Peão chegou ao outro lado!' })
    fireEvent.click(within(picker).getByRole('button', { name: /Dama/ }))
    expect(pieceOn('e8')).toBe('wq')
    expect(document.activeElement).toBe(boardEntry())
  })
})
