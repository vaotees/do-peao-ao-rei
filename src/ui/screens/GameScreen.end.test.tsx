/**
 * The game's sounds and its end on the game screen: a sound for every move (the computer's too),
 * 'win' or 'end' after the last one, nothing on undo, a new game or while another screen shows;
 * the checkmate in slow motion before the end-of-game dialog (at once with reduced motion); and
 * the winner's confetti, only for a win worth celebrating and only once per game end.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sounds, type SoundName } from '../../audio/sounds'
import { installFakeEngines, type FakeEngines } from '../../engine/FakeEngine'
import type { GameConfig } from '../../game/config'
import type { Square } from '../../game/types'
import { PRESETS } from '../../mentor/settings'
import { resetSeatSettingsStore } from '../../mentor/settingsStore'
import { mentorStorageKey } from '../../mentor/storage'
import type { SeatId } from '../../mentor/types'
import { mateFinaleMs, mateSlideMs } from '../board/finale'
import type { BoardViewProps } from '../board/types'
import { mockMatchMedia, prefersReducedMotion } from '../mentor/testing'
import { GameScreen } from './GameScreen'

// Whole games through the screen; slower when the full suite runs in parallel (see
// GameScreen.test.tsx).
vi.setConfig({ testTimeout: 60_000 })

// The real board has its own tests (the slow motion itself is CSS). This stand-in exposes the
// contract: one button per square and whether the board shows a checkmate.
vi.mock('../board/BoardView', () => ({
  BoardView: (props: BoardViewProps) => {
    const squares: string[] = []
    for (let rank = 8; rank >= 1; rank--) for (const file of 'abcdefgh') squares.push(`${file}${rank}`)
    return (
      <div
        role="grid"
        aria-label={props.label}
        className={props.className}
        data-checkmate={props.checkmate ? 'true' : undefined}
      >
        {squares.map((square) => {
          const piece = props.pieces.find((p) => p.square === square)
          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              tabIndex={square === 'a1' ? 0 : -1}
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

const FRIENDS: GameConfig = { opponent: 'friend' }
const CALMO_WHITE: GameConfig = { opponent: 'computer', personality: 'calmo', humanColor: 'w' }
const AFIADO_BLACK: GameConfig = { opponent: 'computer', personality: 'afiado', humanColor: 'b' }
/** 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6: White mates with 4.Qxf7#. */
const SCHOLARS = ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']
/** White to move; 1.Qb6 stalemates the black King. */
const STALEMATE_FEN = 'k7/2K5/8/8/8/8/8/1Q6 w - - 0 1'

let fakes: FakeEngines
let played: SoundName[]
let delays: number[]
/** Sounds silenced after they were played (each `play` returns how to silence its sound). */
let stopped: SoundName[]

/** Lets timers and promise callbacks run. */
const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

function squareButton(square: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-square="${square}"]`)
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

/** The computer answers its pending search with `move` (never faster than its minimum). */
async function computerPlays(move: string) {
  await wait()
  const search = fakes.latest('opponent')?.latestPending()
  if (!search) throw new Error('the computer is not thinking')
  search.reply(move)
  await wait(1000)
}

const endDialog = () => screen.queryByRole('dialog', { name: /venceu|venceram|Empate/ })
const confetti = () => document.body.querySelector('canvas.confetti')

/** jsdom has no canvas: a 2D context that draws nothing, so the confetti can play. */
function mockCanvas() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      canvas: this,
      globalAlpha: 1,
      fillStyle: '',
      setTransform: () => {},
      clearRect: () => {},
      beginPath: () => {},
      fill: () => {},
      fillRect: () => {},
      arc: () => {},
    } as unknown as CanvasRenderingContext2D
  } as unknown as typeof HTMLCanvasElement.prototype.getContext)
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  for (const seat of ['solo', 'local-w', 'local-b'] satisfies SeatId[]) {
    localStorage.setItem(mentorStorageKey(seat), JSON.stringify(PRESETS.off))
  }
  resetSeatSettingsStore()
  mockMatchMedia(() => false)
  mockCanvas()
  fakes = installFakeEngines()
  played = []
  delays = []
  stopped = []
  vi.spyOn(sounds, 'play').mockImplementation((name, delay = 0) => {
    played.push(name)
    delays.push(delay)
    return () => {
      stopped.push(name)
    }
  })
})

afterEach(() => {
  cleanup()
  fakes.restore()
  vi.useRealTimers()
  Reflect.deleteProperty(window, 'matchMedia')
})

describe('Game sounds', () => {
  it("plays every move, the human's and the computer's, each with its own sound", async () => {
    render(<GameScreen config={CALMO_WHITE} />)
    await wait()
    play(['e2', 'e4'])
    expect(played).toEqual(['move'])
    await computerPlays('d7d5')
    expect(played).toEqual(['move', 'move'])
    play(['e4', 'd5'])
    expect(played).toEqual(['move', 'move', 'capture'])
    await computerPlays('d8d5')
    expect(played).toEqual(['move', 'move', 'capture', 'capture'])
  })

  it('plays check and castling sounds, and nothing on undo or a new game', () => {
    render(
      <GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} initialMoves={['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']} />,
    )
    play(['e1', 'g1'])
    expect(played).toEqual(['castle'])
    play(['f6', 'e4'])
    play(['c4', 'f7'])
    expect(played).toEqual(['castle', 'capture', 'check'])

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(pieceOn('c4')).toBe('wb')
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Nova partida' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Nova partida' })).getByRole('button', { name: 'Começar' }))
    expect(pieceOn('e2')).toBe('wp')
    expect(played).toEqual(['castle', 'capture', 'check'])
  })

  it("ends with 'win' when the human mates the computer, after the move's own sound", async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait()
    expect(played).toEqual([])
    play(['h5', 'f7'])
    expect(played).toEqual(['check', 'win'])
    // The fanfare waits for the mating move to land, and never starts on top of the check.
    expect(delays[1]).toBeGreaterThanOrEqual(Math.max(0.4, mateSlideMs() / 1000))
  })

  it("ends with 'end' when the computer wins", async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={['f3', 'e5', 'g4']} />)
    await computerPlays('d8h4')
    expect(played).toEqual(['check', 'end'])
  })

  it("celebrates a checkmate between friends with 'win', and a draw ends with 'end'", async () => {
    const { unmount } = render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    expect(played).toEqual(['move', 'move', 'move', 'check', 'win'])
    unmount()

    played = []
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} initialFen={STALEMATE_FEN} />)
    play(['b1', 'b6'])
    expect(played).toEqual(['move', 'end'])
  })

  it("undo, a new game or another screen silences the 'win' still due or playing", () => {
    const ui = (hidden = false) => <GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} hidden={hidden} />
    const foolsMate = () => play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    const first = render(ui())
    foolsMate()
    expect(played.at(-1)).toBe('win')
    // The dialog, and a look at the board, leave it alone.
    act(() => vi.advanceTimersByTime(mateFinaleMs() + 50))
    fireEvent.click(within(endDialog()!).getByRole('button', { name: 'Ver tabuleiro' }))
    act(() => vi.advanceTimersByTime(400))
    expect(endDialog()).toBeNull()
    expect(stopped).toEqual([])

    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(stopped).toEqual(['win'])
    play(['d8', 'h4'])
    expect(played.at(-1)).toBe('win')
    fireEvent.click(screen.getByRole('button', { name: 'Jogar de novo' }))
    expect(stopped).toEqual(['win', 'win'])
    first.unmount()

    stopped = []
    const { rerender } = render(ui())
    foolsMate()
    rerender(ui(true))
    expect(stopped).toEqual(['win'])
  })

  it('plays nothing while another screen shows, and nothing of it on return', async () => {
    const { rerender } = render(<GameScreen config={AFIADO_BLACK} />)
    await wait()
    rerender(<GameScreen config={AFIADO_BLACK} hidden />)
    await computerPlays('e2e4')
    expect(pieceOn('e4')).toBe('wp')
    expect(played).toEqual([])
    rerender(<GameScreen config={AFIADO_BLACK} />)
    await wait()
    expect(played).toEqual([])
    play(['e7', 'e5'])
    expect(played).toEqual(['move'])
  })
})

describe('Checkmate in slow motion', () => {
  it('tells the board, and opens the dialog only once the finale is over', () => {
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'])
    expect(screen.getByRole('grid').dataset.checkmate).toBeUndefined()
    play(['d8', 'h4'])
    expect(screen.getByRole('grid').dataset.checkmate).toBe('true')
    // Longer than a plain ending (about 0.8 s): the move lands slowly, then the stronger wave.
    expect(mateFinaleMs()).toBeGreaterThan(1200)
    act(() => vi.advanceTimersByTime(mateFinaleMs() - 50))
    expect(endDialog()).toBeNull()
    act(() => vi.advanceTimersByTime(100))
    expect(endDialog()).not.toBeNull()

    // "Desfazer" from the final position: no checkmate on the board any more.
    fireEvent.click(within(endDialog()!).getByRole('button', { name: 'Ver tabuleiro' }))
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(screen.getByRole('grid').dataset.checkmate).toBeUndefined()
  })

  it('other endings wait less: the last move lands, then the dialog', () => {
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} initialFen={STALEMATE_FEN} />)
    play(['b1', 'b6'])
    expect(screen.getByRole('grid').dataset.checkmate).toBeUndefined()
    act(() => vi.advanceTimersByTime(900))
    expect(endDialog()).not.toBeNull()
  })

  it('with reduced motion: no slow motion, and the dialog opens at once', () => {
    mockMatchMedia(prefersReducedMotion)
    expect(mateSlideMs()).toBe(0)
    expect(mateFinaleMs()).toBe(0)
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    act(() => vi.advanceTimersByTime(0))
    expect(endDialog()).not.toBeNull()
  })
})

describe("The winner's confetti", () => {
  it('celebrates the human beating the computer, when the dialog opens', async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait()
    play(['h5', 'f7'])
    await wait(mateSlideMs())
    expect(confetti()).toBeNull()
    await wait(mateFinaleMs())
    expect(screen.getByRole('dialog', { name: 'Você venceu!' })).toBeTruthy()
    const canvas = confetti()
    expect(canvas).not.toBeNull()
    expect(canvas?.getAttribute('aria-hidden')).toBe('true')
  })

  it('never celebrates a loss against the computer', async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={['f3', 'e5', 'g4']} />)
    await computerPlays('d8h4')
    await wait(mateFinaleMs())
    expect(screen.getByRole('dialog', { name: 'O Calmo venceu desta vez.' })).toBeTruthy()
    expect(confetti()).toBeNull()
  })

  it('celebrates the winner of a checkmate between friends, never a draw', async () => {
    const { unmount } = render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    await wait(mateFinaleMs() + 50)
    expect(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).toBeTruthy()
    expect(confetti()).not.toBeNull()
    unmount()
    expect(confetti()).toBeNull()

    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} initialFen={STALEMATE_FEN} />)
    play(['b1', 'b6'])
    await wait(1000)
    expect(endDialog()).not.toBeNull()
    expect(confetti()).toBeNull()
  })

  it('celebrates once per game end: not again when the dialog shows again', async () => {
    const { rerender } = render(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait()
    play(['h5', 'f7'])
    await wait(mateFinaleMs() + 50)
    expect(confetti()).not.toBeNull()
    // Another screen: the confetti stops at once and the dialog waits.
    rerender(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} hidden />)
    expect(confetti()).toBeNull()
    rerender(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait(100)
    expect(screen.getByRole('dialog', { name: 'Você venceu!' })).toBeTruthy()
    expect(confetti()).toBeNull()
  })

  it('stops at once when the win is taken back or a new game starts', async () => {
    const first = render(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait()
    play(['h5', 'f7'])
    await wait(mateFinaleMs() + 50)
    expect(confetti()).not.toBeNull()
    // A look at the board keeps the celebration; "Desfazer" takes the win back, and ends it.
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Você venceu!' })).getByRole('button', { name: 'Ver tabuleiro' }))
    expect(confetti()).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    expect(pieceOn('f7')).toBe('bp')
    expect(confetti()).toBeNull()
    first.unmount()

    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    await wait(mateFinaleMs() + 50)
    expect(confetti()).not.toBeNull()
    fireEvent.click(within(endDialog()!).getByRole('button', { name: 'Jogar de novo' }))
    expect(pieceOn('d8')).toBe('bq')
    expect(confetti()).toBeNull()
  })

  it('draws nothing with reduced motion', async () => {
    mockMatchMedia(prefersReducedMotion)
    render(<GameScreen config={CALMO_WHITE} initialMoves={SCHOLARS} />)
    await wait()
    play(['h5', 'f7'])
    await wait(10)
    expect(screen.getByRole('dialog', { name: 'Você venceu!' })).toBeTruthy()
    expect(confetti()).toBeNull()
  })
})

describe('Focus after the end-of-game dialog', () => {
  it('goes back to the board when the dialog came back with the game (what opened it is gone)', async () => {
    const ui = (hidden = false) => <GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} hidden={hidden} />
    const { rerender } = render(ui())
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    act(() => vi.advanceTimersByTime(mateFinaleMs() + 50))
    expect(endDialog()).not.toBeNull()

    // Another screen shows, then the game again: that screen's button had the focus, and the
    // screen leaves the page right after.
    rerender(ui(true))
    await wait(500)
    const otherScreenButton = document.body.appendChild(document.createElement('button'))
    otherScreenButton.focus()
    rerender(ui())
    await wait(10)
    otherScreenButton.remove()

    fireEvent.click(within(endDialog()!).getByRole('button', { name: 'Ver tabuleiro' }))
    expect(document.activeElement).toBe(document.querySelector('.game-board-view [role="gridcell"][tabindex="0"]'))
    expect(document.activeElement).not.toBeNull()
  })

  it('goes back into the Menu when the dialog opened over it (the board behind it is still inert)', () => {
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    play(['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4'])
    // The Menu opens during the mate's slow motion; the end of the game then opens over it.
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    const menu = screen.getByRole('dialog', { name: 'Menu' })
    act(() => vi.advanceTimersByTime(mateFinaleMs() + 50))
    expect(endDialog()).not.toBeNull()

    fireEvent.click(within(endDialog()!).getByRole('button', { name: 'Ver tabuleiro' }))
    expect(menu.contains(document.activeElement)).toBe(true)
  })
})
