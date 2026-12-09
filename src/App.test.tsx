/**
 * The app shell: the screens of each route, the game kept alive while other screens show, the
 * setup screen's new games, the game configuration in the URL, and what follows every route
 * change (the document title and the focus).
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Chess } from 'chess.js'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import App from './App'
import { PREFERENCES_KEY, getPreferences } from './app/preferences'
import { sounds } from './audio/sounds'
import { installFakeEngines, type FakeEngines } from './engine/FakeEngine'
import type { SearchOptions, SearchResult } from './engine/types'
import type { Square } from './game/types'
import { PRESETS } from './mentor/settings'
import { getSeatSettings, resetSeatSettingsStore, setSeatSettings } from './mentor/settingsStore'
import type { BoardViewProps } from './ui/board/types'
import { mockMatchMedia, visibleText } from './ui/mentor/testing'
import { CURTAIN_CHOICE_KEY } from './ui/screens/useHotSeat'

// Whole flows through the app: up to a second or two each alone, several times that when the
// full suite runs in parallel on a busy machine. Above 5 s one test timing out would leave its
// act() pending and break every test after it in this file (as GameScreen.mentor.test.tsx).
vi.setConfig({ testTimeout: 20_000 })

// The real board has its own tests. This stand-in only exposes the BoardView contract: one
// button per square (labelled with its piece) wired to onSquareActivate, and one tabbable square
// (the keyboard entry point), like the real grid.
vi.mock('./ui/board/BoardView', () => ({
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

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

/** A link or a typed address: a new history entry with this hash. */
function go(hash: string) {
  act(() => {
    window.history.pushState(null, '', hash)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })
}

/** Starts the app on this address (a direct link, or a reload). */
function open(hash: string) {
  window.history.replaceState(null, '', hash)
  return render(<App />)
}

/** Where the browser's Back leaves the app to: the entry before the app's first one. */
const OUTSIDE = '#/fora-do-app'

/** Starts the app on this address, opened from another page (OUTSIDE is the entry before it). */
function openFromOutside(hash: string) {
  window.history.replaceState(null, '', OUTSIDE)
  window.history.pushState(null, '', hash)
  return render(<App />)
}

/** The browser's Back button. */
async function browserBack() {
  act(() => window.history.back())
  await flush(50)
}

const gameScreen = () => document.querySelector<HTMLElement>('.game-screen')
const chipNames = () => [...document.querySelectorAll('.game-screen .player-chip-name')].map((el) => el.textContent)
const orientation = () => document.querySelector<HTMLElement>('.game-screen [role="grid"]')?.dataset.orientation
const heading = () => screen.getByRole('heading', { level: 1 })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const setupLayer = () => document.querySelector<HTMLElement>('.game-setup-layer')

function squareButton(square: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`.game-screen [data-square="${square}"]`)
  if (!element) throw new Error(`square ${square} not found`)
  return element
}

const pieceOn = (square: string) => squareButton(square).textContent?.slice(square.length).trim() ?? ''

function play(...moves: [string, string][]) {
  for (const [from, to] of moves) {
    fireEvent.click(squareButton(from))
    fireEvent.click(squareButton(to))
  }
}

/** The computer answers its pending search with this move (it never replies faster than its minimum). */
async function computerPlays(move: string) {
  const search = fakes.latest('opponent')?.latestPending()
  if (!search) throw new Error('the computer is not thinking')
  search.reply(move)
  await flush(3000)
}

/**
 * The in-game private setup of two friends: the curtain switch, then each one's mentor ("Sem
 * mentor" unless told), each after a handover.
 */
function finishInGameSetup({ curtain, white = 'Sem mentor', black = 'Sem mentor' }: { curtain: boolean; white?: string; black?: string }) {
  const layer = () => within(setupLayer()!)
  const curtainSwitch = layer().getByRole('switch', { name: 'Cortina entre os turnos' })
  if ((curtainSwitch.getAttribute('aria-checked') === 'true') !== curtain) fireEvent.click(curtainSwitch)
  fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(layer().getByRole('radio', { name: white }))
  fireEvent.click(layer().getByRole('button', { name: 'Pronto' }))
  fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(layer().getByRole('radio', { name: black }))
  fireEvent.click(layer().getByRole('button', { name: 'Começar a partida' }))
}

/** The curtain ("Vez das Pretas") comes once the move has landed, then a click lifts it. */
async function liftCurtain(title: string) {
  for (let waited = 0; !screen.queryByRole('button', { name: title }) && waited < 3000; waited += 100) await flush(100)
  await flush(500)
  fireEvent.click(button(title))
  await flush(400)
}

/** A move with a mentor on: it may wait for the mentor's look before it lands. */
async function move(from: string, to: string) {
  fireEvent.click(squareButton(from))
  await flush()
  fireEvent.click(squareButton(to))
  await flush()
}

/** Every button with this name, whatever the accessibility tree says. */
const buttonsNamed = (name: string) =>
  [...document.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') ?? visibleText(b)).trim() === name)

/** The text of the mentor's current message (card or bubble), or ''. */
const mentorMessage = () =>
  visibleText(document.querySelector('.mentor-card .mentor-content, .mentor-peek-text')).replace(/^Abrir o mentor:\s*/, '').trim()

/** The mentor's analysis, answered at once: every candidate move even, the first one best. */
function anyMoveAnalysis(fen: string, options: SearchOptions): Omit<SearchResult, 'fen'> {
  const candidates = options.searchMoves?.length
    ? [...options.searchMoves]
    : new Chess(fen).moves({ verbose: true }).map((m) => m.lan)
  const depth = options.depth ?? 1
  const lines = candidates
    .slice(0, Math.max(1, options.multiPv ?? 1))
    .map((uci, index) => ({ rank: index + 1, depth, exact: true, score: { kind: 'cp' as const, value: 0 }, pv: [uci] }))
  return { bestMove: lines[0]?.pv[0] ?? null, lines, depth }
}

let fakes: FakeEngines

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetSeatSettingsStore()
  // The player's own mentor stays quiet here (it has its own tests): no analysis to wait for.
  setSeatSettings('solo', PRESETS.off)
  fakes = installFakeEngines()
  // jsdom has no canvas (and says so on the console): the winner's confetti just skips drawing.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
})

afterEach(() => {
  cleanup()
  fakes.restore()
  vi.useRealTimers()
  window.history.replaceState(null, '', '#')
  document.title = ''
})

describe('App: screens', () => {
  it.each(['#/', '#', ''])('"%s" shows the home screen, with no game yet', (hash) => {
    open(hash || window.location.pathname)
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    expect(button('Começar a jogar')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Continuar partida' })).toBeNull()
    expect(gameScreen()).toBeNull()
    expect(fakes.created.opponent).toHaveLength(0)
  })

  it('unknown addresses show the home screen', () => {
    open('#/qualquer-coisa')
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    expect(document.title).toBe('Xadrezverso — Jogue xadrez do seu jeito')
  })

  it('opens "Como as peças andam" and "Sobre" from the home screen, and comes back', async () => {
    open('#/')
    fireEvent.click(button('Como as peças andam'))
    await flush()
    expect(window.location.hash).toBe('#/pecas')
    expect(heading().textContent).toBe('Como as peças andam')
    // "Voltar" is a step back in the history (see "App: "Voltar" is a step back").
    fireEvent.click(button('Voltar'))
    await flush(50)
    expect(window.location.hash).toBe('#/')

    fireEvent.click(button('Sobre'))
    await flush()
    expect(window.location.hash).toBe('#/sobre')
    expect(heading().textContent).toBe('Sobre o Xadrezverso')
    fireEvent.click(button('Voltar ao início'))
    await flush(50)
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')

    // The guide's own "Começar a jogar" leads to the setup.
    go('#/pecas')
    fireEvent.click(button('Começar a jogar'))
    await flush()
    expect(window.location.hash).toBe('#/nova-partida')
    expect(heading().textContent).toBe('Nova partida')
  })
})

describe('App: the game in the URL', () => {
  it('starts the game the URL describes', async () => {
    open('#/jogar?contra=computador&nivel=afiado&cor=pretas')
    await flush()
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(orientation()).toBe('b')
    expect(fakes.latest('opponent')?.latestPending()?.options).toMatchObject({ skillLevel: 12 })
  })

  it('keeps a game with a friend without a query (stage 1 links), with its own private setup', () => {
    open('#/jogar')
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(fakes.created.opponent).toHaveLength(0)
    expect(setupLayer()).not.toBeNull()
  })

  it('writes a game started on the screen into the URL, replacing the entry', async () => {
    open('#/jogar?contra=amigo')
    const entries = window.history.length
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Computador' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Equilibrado' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Começar' }))
    await flush(1000)
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=equilibrado&cor=brancas')
    expect(window.history.length).toBe(entries)
    expect(chipNames()).toEqual(['Equilibrado', 'Você'])
    // The URL change coming back does not start yet another game.
    expect(fakes.latest('opponent')?.newGameCalls).toBe(1)
  })

  it('follows a URL changed by hand on the game screen', async () => {
    open('#/jogar?contra=amigo')
    act(() => {
      window.history.replaceState(null, '', '#/jogar?contra=computador&nivel=calmo&cor=pretas')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    await flush()
    expect(chipNames()).toEqual(['Calmo', 'Você'])
    expect(orientation()).toBe('b')
  })
})

describe('App: a game in progress is never lost by navigating', () => {
  it('the wordmark opens the home screen; "Continuar partida" brings the game back as it was', async () => {
    open('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    const engine = fakes.latest('opponent')!
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    expect(pieceOn('e5')).toBe('bp')

    expect(screen.getByRole('link', { name: /Xadrezverso/ }).getAttribute('href')).toBe('#/')
    go('#/')
    await flush(1000)
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    // The game waits, hidden, without showing anything of itself.
    expect(gameScreen()?.hidden).toBe(true)
    expect(screen.queryByRole('grid')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Começar a jogar' })).toBeNull()
    expect(button('Continuar partida').classList.contains('btn-primary')).toBe(true)
    expect(button('Nova partida')).toBeTruthy()
    expect(button('Como as peças andam')).toBeTruthy()
    expect(button('Sobre')).toBeTruthy()

    fireEvent.click(button('Continuar partida'))
    await flush()
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    expect(gameScreen()?.hidden).toBe(false)
    expect(pieceOn('e4')).toBe('wp')
    expect(pieceOn('e5')).toBe('bp')
    expect(pieceOn('e2')).toBe('')
    // The same game: the computer was not asked for a new one.
    expect(fakes.latest('opponent')).toBe(engine)
    expect(engine.newGameCalls).toBe(1)

    // The browser's Back from the guide comes back to it too.
    go('#/pecas')
    go('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    expect(pieceOn('e4')).toBe('wp')
    expect(engine.newGameCalls).toBe(1)
  })

  it('"Continuar partida" shows only while a game is being played (started and not over)', async () => {
    localStorage.setItem(CURTAIN_CHOICE_KEY, 'false')
    open('#/')
    expect(screen.queryByRole('button', { name: 'Continuar partida' })).toBeNull()

    // A game nobody moved in yet is not "in progress".
    go('#/jogar?contra=amigo')
    finishInGameSetup({ curtain: false })
    await flush(500)
    go('#/')
    expect(screen.queryByRole('button', { name: 'Continuar partida' })).toBeNull()
    expect(button('Começar a jogar')).toBeTruthy()

    go('#/jogar?contra=amigo')
    play(['f2', 'f3'])
    await flush(500)
    go('#/')
    expect(button('Continuar partida')).toBeTruthy()

    // Fool's mate: the game is over, so the home screen offers a new one again.
    fireEvent.click(button('Continuar partida'))
    await flush()
    play(['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    await flush(3000)
    go('#/')
    expect(screen.queryByRole('button', { name: 'Continuar partida' })).toBeNull()
    expect(button('Começar a jogar')).toBeTruthy()
  })

  it('between friends, coming back to the game shows the curtain for the side to move first', async () => {
    open('#/jogar?contra=amigo')
    finishInGameSetup({ curtain: true })
    await liftCurtain('Vez das Brancas')
    play(['e2', 'e4'])
    await liftCurtain('Vez das Pretas')
    expect(screen.queryByRole('button', { name: 'Vez das Pretas' })).toBeNull()

    go('#/')
    await flush(500)
    // Nothing of the game shows on the home screen, its curtain included.
    expect(screen.queryByRole('button', { name: /Vez das/ })).toBeNull()
    fireEvent.click(button('Continuar partida'))
    await flush(100)
    // Whoever holds the device now may be the other player: the curtain covers the board again.
    expect(button('Vez das Pretas')).toBeTruthy()
    await liftCurtain('Vez das Pretas')
    expect(pieceOn('e4')).toBe('wp')
    expect(setupLayer()).toBeNull()
  })

  it('an older game link from history does not replace the game in progress: the URL is put right', async () => {
    open('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    go('#/')
    // For example the browser's Back to a game between friends opened earlier.
    go('#/jogar?contra=amigo')
    await flush()
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    expect(chipNames()).toEqual(['Calmo', 'Você'])
    expect(pieceOn('e4')).toBe('wp')
    expect(setupLayer()).toBeNull()
  })
})

describe('App: from the setup screen to the game', () => {
  it('home → setup → game against the computer; Back from the game goes to the home screen', async () => {
    open('#/')
    const entries = window.history.length
    fireEvent.click(button('Começar a jogar'))
    await flush()
    expect(window.location.hash).toBe('#/nova-partida')
    expect(screen.getByText('Passo 1 de 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Afiado' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Pretas' }))
    fireEvent.click(button('Continuar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Mentor discreto' }))
    fireEvent.click(button('Começar a partida'))
    await flush()

    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=afiado&cor=pretas')
    expect(chipNames()).toEqual(['Afiado', 'Você'])
    expect(orientation()).toBe('b')
    expect(getSeatSettings('solo')).toEqual(PRESETS.discreet)
    // The computer (White) opens.
    await computerPlays('e2e4')
    // The setup's entry was replaced by the game's: Back from the game goes home.
    expect(window.history.length).toBe(entries + 1)
    act(() => window.history.back())
    await flush(50)
    expect(window.location.hash).toBe('#/')
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    expect(button('Continuar partida')).toBeTruthy()
  })

  it('between friends, the game starts with the curtain and no second private setup; a reload asks again', async () => {
    open('#/nova-partida')
    fireEvent.click(screen.getByRole('radio', { name: 'Amigo no mesmo aparelho' }))
    expect(screen.getByRole('switch', { name: 'Cortina entre os turnos' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(button('Continuar'))
    // White's handover, then White's own step.
    fireEvent.click(button('Continuar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Sem mentor' }))
    fireEvent.click(button('Pronto'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Mentor discreto' }))
    fireEvent.click(button('Começar a partida'))
    await flush()

    expect(window.location.hash).toBe('#/jogar?contra=amigo')
    expect(chipNames()).toEqual(['Pretas', 'Brancas'])
    expect(setupLayer()).toBeNull()
    expect(getSeatSettings('local-w')).toEqual(PRESETS.off)
    expect(getSeatSettings('local-b')).toEqual(PRESETS.discreet)
    expect(localStorage.getItem(CURTAIN_CHOICE_KEY)).toBe('true')
    // Black held the device last: the curtain comes first, for White.
    await liftCurtain('Vez das Brancas')
    play(['e2', 'e4'])
    await liftCurtain('Vez das Pretas')
    expect(setupLayer()).toBeNull()

    // A reload of that address starts the game again, with its own private setup.
    cleanup()
    render(<App />)
    expect(setupLayer()).not.toBeNull()
  })

  it('"Começar a partida" starts a new game, even with the configuration of the game in progress', async () => {
    open('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    go('#/')
    fireEvent.click(button('Nova partida'))
    await flush()
    // Calmo and Brancas, as in the game in progress.
    expect((screen.getByRole('radio', { name: 'Calmo' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: 'Brancas' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(button('Continuar'))
    fireEvent.click(button('Começar a partida'))
    await flush()
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    expect(pieceOn('e2')).toBe('wp')
    expect(pieceOn('e4')).toBe('')
    expect(pieceOn('e7')).toBe('bp')
  })

  it('the setup preselects the computer game played in this session', async () => {
    open('#/jogar?contra=computador&nivel=afiado&cor=pretas')
    await flush()
    go('#/nova-partida')
    expect((screen.getByRole('radio', { name: 'Computador' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: 'Afiado' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: 'Pretas' }) as HTMLInputElement).checked).toBe(true)
    // "Voltar" on step 1 goes back home; the game is still there.
    fireEvent.click(button('Voltar'))
    await flush()
    expect(window.location.hash).toBe('#/')
    expect(gameScreen()).not.toBeNull()
  })
})

describe('App: "Voltar" is a step back', () => {
  it.each([
    ['Como as peças andam', 'Voltar', 'Como as peças andam'],
    ['Sobre', 'Voltar ao início', 'Sobre o Xadrezverso'],
    ['Começar a jogar', 'Voltar', 'Nova partida'],
  ])('"%s", then "%s": home again, and the browser\'s Back never opens that screen again', async (way, back, h1) => {
    openFromOutside('#/')
    const entries = window.history.length
    fireEvent.click(button(way))
    await flush()
    expect(heading().textContent).toBe(h1)
    expect(window.history.length).toBe(entries + 1)

    fireEvent.click(button(back))
    await flush(50)
    expect(window.location.hash).toBe('#/')
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    expect(document.activeElement).toBe(heading())
    expect(document.title).toBe('Xadrezverso — Jogue xadrez do seu jeito')
    // No entry added: the screen left is ahead (Forward), not behind (Back). The setup left
    // half done is never one Back away either.
    expect(window.history.length).toBe(entries + 1)
    await browserBack()
    expect(window.location.hash).toBe(OUTSIDE)
  })

  it.each([
    ['#/pecas', 'Voltar'],
    ['#/sobre', 'Voltar ao início'],
    ['#/nova-partida', 'Voltar'],
  ])('opened straight on "%s", "%s" puts the home screen in its place: Back then leaves the app', async (hash, back) => {
    openFromOutside(hash)
    const entries = window.history.length
    fireEvent.click(button(back))
    await flush(50)
    expect(window.location.hash).toBe('#/')
    expect(heading().textContent).toBe('Jogue xadrez do seu jeito.')
    expect(document.activeElement).toBe(heading())
    expect(document.title).toBe('Xadrezverso — Jogue xadrez do seu jeito')
    expect(window.history.length).toBe(entries)
    await browserBack()
    expect(window.location.hash).toBe(OUTSIDE)
  })

  it('with a game in progress: "Continuar partida" after "Voltar", and Back from the game goes home', async () => {
    openFromOutside('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    // The wordmark (a plain link).
    go('#/')
    await flush()
    const entries = window.history.length
    fireEvent.click(button('Como as peças andam'))
    await flush()
    fireEvent.click(button('Voltar'))
    await flush(50)
    expect(window.history.length).toBe(entries + 1)
    fireEvent.click(button('Continuar partida'))
    await flush()
    expect(window.location.hash).toBe('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    expect(pieceOn('e4')).toBe('wp')
    expect(pieceOn('e5')).toBe('bp')
    // The game's entry took the guide's place, ahead of the home screen.
    expect(window.history.length).toBe(entries + 1)
    await browserBack()
    expect(window.location.hash).toBe('#/')
    expect(button('Continuar partida')).toBeTruthy()
  })
})

describe('App: a new game while one is in progress', () => {
  const NOTE = 'A partida atual vai terminar.'

  it('the setup says, next to "Começar a partida", that the game in progress will end', async () => {
    localStorage.setItem(CURTAIN_CHOICE_KEY, 'false')
    open('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    go('#/')
    fireEvent.click(button('Nova partida'))
    await flush()
    // Step 1 starts nothing yet.
    expect(screen.queryByText(NOTE)).toBeNull()
    fireEvent.click(button('Continuar'))
    const start = button('Começar a partida')
    expect(document.getElementById(start.getAttribute('aria-describedby')!)?.textContent).toBe(NOTE)

    // Between friends: on Black's step, the one that ends with "Começar a partida".
    fireEvent.click(button('Voltar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Amigo no mesmo aparelho' }))
    fireEvent.click(button('Continuar'))
    expect(screen.queryByText(NOTE)).toBeNull()
    // White's handover, then White's own step. No mentor for either (no analysis to wait for in
    // the game below).
    fireEvent.click(button('Continuar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Sem mentor' }))
    fireEvent.click(button('Pronto'))
    fireEvent.click(button('Continuar'))
    fireEvent.click(screen.getByRole('radio', { name: 'Sem mentor' }))
    expect(document.getElementById(button('Começar a partida').getAttribute('aria-describedby')!)?.textContent).toBe(NOTE)
    fireEvent.click(button('Começar a partida'))
    await flush()
    expect(pieceOn('e4')).toBe('')

    // Fool's mate: a game that is over is not "in progress", the setup says nothing.
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    await flush(3000)
    go('#/')
    fireEvent.click(button('Começar a jogar'))
    await flush()
    fireEvent.click(button('Continuar'))
    expect(screen.queryByText(NOTE)).toBeNull()
    expect(button('Começar a partida').hasAttribute('aria-describedby')).toBe(false)
  })

  it('decides when the setup opens: a game that starts meanwhile does not change its words', async () => {
    // The computer opens (the human plays Black), while the setup already shows.
    open('#/jogar?contra=computador&nivel=calmo&cor=pretas')
    await flush()
    go('#/nova-partida')
    await flush()
    await computerPlays('e2e4')
    fireEvent.click(button('Continuar'))
    expect(screen.queryByText(NOTE)).toBeNull()

    // Opened again, now with the game in progress.
    go('#/')
    fireEvent.click(button('Nova partida'))
    await flush()
    fireEvent.click(button('Continuar'))
    expect(screen.getByText(NOTE)).toBeTruthy()
  })

  it('the in-game private setup never says it (the "Nova partida" dialog already did)', async () => {
    open('#/jogar?contra=computador&nivel=calmo&cor=brancas')
    await flush()
    play(['e2', 'e4'])
    await computerPlays('e7e5')
    fireEvent.click(button('Menu'))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nova partida' })
    expect(within(dialog).getByText(NOTE)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Amigo no mesmo aparelho' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Começar' }))
    await flush(1000)
    const layer = () => within(setupLayer()!)
    fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
    fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
    fireEvent.click(layer().getByRole('button', { name: 'Pronto' }))
    fireEvent.click(layer().getByRole('button', { name: 'Continuar' }))
    expect(layer().getByRole('button', { name: 'Começar a partida' }).hasAttribute('aria-describedby')).toBe(false)
    expect(screen.queryByText(NOTE)).toBeNull()
  })
})

describe('App: title and focus on every route change', () => {
  it('sets the title of each screen and moves the focus to its heading, not on the first load', async () => {
    open('#/')
    expect(document.title).toBe('Xadrezverso — Jogue xadrez do seu jeito')
    expect(document.activeElement).toBe(document.body)

    const cases: [string, string, string][] = [
      ['#/pecas', 'Como as peças andam — Xadrezverso', 'Como as peças andam'],
      ['#/sobre', 'Sobre — Xadrezverso', 'Sobre o Xadrezverso'],
      ['#/nova-partida', 'Nova partida — Xadrezverso', 'Nova partida'],
      ['#/', 'Xadrezverso — Jogue xadrez do seu jeito', 'Jogue xadrez do seu jeito.'],
    ]
    for (const [hash, title, h1] of cases) {
      go(hash)
      await flush()
      expect(document.title).toBe(title)
      expect(document.activeElement).toBe(heading())
      expect(heading().textContent).toBe(h1)
      expect(heading().tabIndex).toBe(-1)
    }
  })

  it('the game screen takes the focus on its board when it shows, and never while hidden', async () => {
    open('#/')
    go('#/jogar?contra=computador&nivel=calmo&cor=pretas')
    await flush()
    expect(document.title).toBe('Partida — Xadrezverso')
    // The board's entry point (the human plays Black: the board is turned).
    expect(document.activeElement).toBe(squareButton('h8'))

    go('#/sobre')
    await flush()
    const aboutHeading = heading()
    expect(document.activeElement).toBe(aboutHeading)
    // The computer finishes its move while the game is hidden: the screen showing keeps the focus.
    await computerPlays('e2e4')
    expect(document.activeElement).toBe(aboutHeading)
    expect(document.title).toBe('Sobre — Xadrezverso')

    go('#/jogar?contra=computador&nivel=calmo&cor=pretas')
    await flush()
    expect(pieceOn('e4')).toBe('wp')
    expect(document.activeElement).toBe(squareButton('h8'))
  })

  it('a title never carries private help, on either turn', async () => {
    // The mentor's analysis answers at once; reduced motion shows its words at once.
    fakes.restore()
    fakes = installFakeEngines((engine, role) => {
      if (role === 'analysis') engine.responder = anyMoveAnalysis
    })
    onTestFinished(mockMatchMedia((query) => query.includes('prefers-reduced-motion: reduce')))
    open('#/jogar?contra=amigo')
    finishInGameSetup({ curtain: false, white: 'Mentor completo' })
    await flush(500)
    const title = 'Partida — Xadrezverso'
    const helpWords = /dica|mentor|completo|discreto|semáforo|radar|ameaça|aviso|termômetro|lance|jog/i
    const titleIsTheRoutes = () => {
      expect(document.title).toBe(title)
      expect(document.title).not.toMatch(helpWords)
    }

    // White's turn, with White's full mentor on screen: a hint, asked for and shown.
    fireEvent.click(buttonsNamed('Dica')[0])
    await flush(500)
    expect(mentorMessage()).toMatch(/^Dica:/)
    titleIsTheRoutes()

    // White moves: Black's turn, without a mentor.
    await move('e2', 'e4')
    await flush(500)
    expect(buttonsNamed('Dica')).toHaveLength(0)
    titleIsTheRoutes()

    // Black moves: White's mentor tells White about it.
    await move('e7', 'e5')
    await flush(500)
    expect(mentorMessage()).toContain('e5')
    titleIsTheRoutes()
  })
})

describe('App: the sound switch', () => {
  afterEach(() => sounds.setMuted(false))

  const topBar = () => document.querySelector<HTMLElement>('.topbar')!

  it('is in the top bar of every screen and turns every sound off, then on again', async () => {
    const play = vi.spyOn(sounds, 'play')
    open('#/')
    expect(sounds.isMuted()).toBe(false)
    for (const hash of ['#/', '#/nova-partida', '#/pecas', '#/sobre', '#/jogar?contra=computador']) {
      go(hash)
      await flush()
      expect(within(topBar()).getByRole('button', { name: 'Desligar sons' })).toBeTruthy()
    }

    // In the game: a move plays its sound; switched off, the player stays silent.
    play.mockClear()
    fireEvent.click(button('Desligar sons'))
    expect(getPreferences().muted).toBe(true)
    expect(sounds.isMuted()).toBe(true)
    expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!).muted).toBe(true)
    expect(play).not.toHaveBeenCalled()
    const on = button('Ligar sons')
    expect(on.querySelector('svg')).not.toBeNull()

    // Switched on again: a soft "tock" says the sound is back.
    fireEvent.click(on)
    expect(sounds.isMuted()).toBe(false)
    expect(play).toHaveBeenCalledWith('move')
    expect(button('Desligar sons')).toBeTruthy()
  })

  it('follows a change made in another tab', () => {
    open('#/')
    act(() => {
      localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme: 'night', muted: true }))
      window.dispatchEvent(new StorageEvent('storage', { key: PREFERENCES_KEY }))
    })
    expect(sounds.isMuted()).toBe(true)
    expect(button('Ligar sons')).toBeTruthy()
  })

  it('a muted app starts silent, and the game menu shows the same switch', async () => {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ muted: true }))
    open('#/jogar?contra=computador')
    await flush()
    expect(sounds.isMuted()).toBe(true)
    fireEvent.click(button('Menu'))
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    const soundSwitch = within(menu).getByRole('switch', { name: 'Sons' })
    expect(soundSwitch.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(soundSwitch)
    expect(soundSwitch.getAttribute('aria-checked')).toBe('true')
    expect(sounds.isMuted()).toBe(false)
    expect(within(topBar()).getByRole('button', { name: 'Desligar sons' })).toBeTruthy()
  })
})
