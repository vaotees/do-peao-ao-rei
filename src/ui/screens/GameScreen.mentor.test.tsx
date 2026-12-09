/**
 * The private mentor on the game screen, end to end. The analysis engine is a FakeEngine that
 * answers every search at once with a tiny material search (enough for halos, rings, hints,
 * warnings, the thermometer and the summaries). Privacy first: each player sees only their own
 * help, nothing of it reaches the shared parts of the screen, and a feature that is off does not
 * exist at all.
 */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { Chess } from 'chess.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sounds, type SoundName } from '../../audio/sounds'
import { installFakeEngines, type FakeEngines } from '../../engine/FakeEngine'
import type { PvLine, Score, SearchOptions, SearchResult } from '../../engine/types'
import { ChessGame } from '../../game/chessGame'
import type { GameConfig } from '../../game/config'
import type { GameSnapshot, Square } from '../../game/types'
import { MENTOR_FEATURES, PRESET_LABEL, PRESETS, presetOf, type MentorFeature, type MentorSettings } from '../../mentor/settings'
import { resetSeatSettingsStore } from '../../mentor/settingsStore'
import { MENTOR_KEY_PREFIX, mentorStorageKey } from '../../mentor/storage'
import type { SeatId } from '../../mentor/types'
import type { BoardViewProps } from '../board/types'
import { STATUS_ERROR } from '../mentor/mentorText'
import { mockMatchMedia, visibleText } from '../mentor/testing'
import { GameScreen } from './GameScreen'
import { CURTAIN_CHOICE_KEY } from './useHotSeat'

// Whole games through the screen: a few seconds each alone, several times that when the full
// suite runs in parallel on a busy machine (the first one went past 20 s once). Above 5 s one
// test timing out would leave its act() pending and break every test after it in this file.
vi.setConfig({ testTimeout: 60_000 })

// The real board has its own tests. This stand-in exposes the BoardView contract, the mentor's
// overlays included: data-halo and data-ring on the squares, one [data-arrow] per arrow.
vi.mock('../board/BoardView', () => ({
  BoardView: (props: BoardViewProps) => {
    const squares: Square[] = []
    for (let rank = 8; rank >= 1; rank--) for (const file of 'abcdefgh') squares.push(`${file}${rank}` as Square)
    const halos = props.overlays?.halos ?? {}
    const rings = props.overlays?.rings ?? {}
    return (
      <div role="grid" aria-label={props.label} className={props.className}>
        {squares.map((square) => {
          const piece = props.pieces.find((p) => p.square === square)
          return (
            <button
              key={square}
              type="button"
              role="gridcell"
              tabIndex={square === (props.orientation === 'w' ? 'a1' : 'h8') ? 0 : -1}
              data-square={square}
              data-halo={halos[square]}
              data-ring={rings[square]}
              onClick={() => props.onSquareActivate(square)}
            >
              {square}
              {piece ? ` ${piece.color}${piece.type}` : ''}
            </button>
          )
        })}
        {props.overlays?.arrows?.map((arrow) => (
          <span key={`${arrow.from}${arrow.to}`} data-arrow={`${arrow.from}${arrow.to}`} />
        ))}
      </div>
    )
  },
}))

// ---------------------------------------------------------------- the fake analysis engine

const VALUE: Record<string, number> = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 }
const MATE = 100_000

function material(chess: Chess, color: 'w' | 'b'): number {
  let total = 0
  for (const row of chess.board()) for (const piece of row) if (piece) total += (piece.color === color ? 1 : -1) * VALUE[piece.type]
  return total
}

/** The same positions are searched again and again (halos, warnings, hints, summaries). */
const scores = new Map<string, number>()

/**
 * Two plies from the mover's side: the material after the opponent's best capture in reply,
 * MATE for a mate given, -MATE for a mate allowed.
 */
function scoreMove(fen: string, uci: string): number {
  const key = `${fen} ${uci}`
  const known = scores.get(key)
  if (known !== undefined) return known
  const score = searchMove(fen, uci)
  scores.set(key, score)
  return score
}

function searchMove(fen: string, uci: string): number {
  const chess = new Chess(fen)
  const mover = chess.turn()
  const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' })
  if (move.san.endsWith('#')) return MATE
  const now = material(chess, mover)
  let worst = now
  for (const reply of chess.moves({ verbose: true })) {
    if (reply.san.endsWith('#')) return -MATE
    if (reply.captured) worst = Math.min(worst, now - VALUE[reply.captured])
  }
  return worst
}

const toScore = (cp: number): Score =>
  cp >= MATE ? { kind: 'mate', moves: 1 } : cp <= -MATE ? { kind: 'mate', moves: -1 } : { kind: 'cp', value: cp }

/** Every analysis search is answered at once, best lines first. */
function analyse(fen: string, options: SearchOptions): Omit<SearchResult, 'fen'> {
  const candidates = options.searchMoves?.length
    ? [...options.searchMoves]
    : new Chess(fen).moves({ verbose: true }).map((move) => move.lan)
  const lines: PvLine[] = candidates
    .map((uci) => ({ uci, cp: scoreMove(fen, uci) }))
    .sort((a, b) => b.cp - a.cp)
    .slice(0, Math.max(1, options.multiPv ?? 1))
    .map(({ uci, cp }, index) => ({ rank: index + 1, depth: options.depth ?? 1, exact: true, score: toScore(cp), pv: [uci] }))
  return { bestMove: lines[0]?.pv[0] ?? null, lines, depth: options.depth ?? 1 }
}

// ---------------------------------------------------------------- helpers

const FRIENDS: GameConfig = { opponent: 'friend' }
const CALMO_WHITE: GameConfig = { opponent: 'computer', personality: 'calmo', humanColor: 'w' }

let fakes: FakeEngines

/** Phone or desktop. Reduced motion, so the mentor's words show at once (no typing). */
function useLayout(wide: boolean) {
  mockMatchMedia((query) => (wide && query.includes('min-width: 960px')) || query.includes('prefers-reduced-motion: reduce'))
}

function saveSettings(seat: SeatId, settings: MentorSettings) {
  localStorage.setItem(mentorStorageKey(seat), JSON.stringify(settings))
}

/** Lets timers and promise callbacks run. */
const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

function squareButton(square: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-square="${square}"]`)
  if (!element) throw new Error(`square ${square} not found`)
  return element
}

const pieceOn = (square: string) => squareButton(square).textContent?.slice(square.length).trim() ?? ''

/** Picks the piece, then its destination; lets a move that waits for the mentor land. */
async function move(from: string, to: string) {
  fireEvent.click(squareButton(from))
  await flush()
  fireEvent.click(squareButton(to))
  await flush()
}

const halos = () => [...document.querySelectorAll<HTMLElement>('[data-halo]')].map((el) => `${el.dataset.square}:${el.dataset.halo}`)
const rings = () => [...document.querySelectorAll<HTMLElement>('[data-ring]')].map((el) => `${el.dataset.square}:${el.dataset.ring}`)
const arrows = () => [...document.querySelectorAll<HTMLElement>('[data-arrow]')].map((el) => el.dataset.arrow)

/** Every button in the page with this name, whatever the accessibility tree says (inert...). */
const buttonsNamed = (name: string) =>
  [...document.querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') ?? visibleText(b)).trim() === name)

/** Every part of the mentor's UI (the shared parts of the screen excluded). */
function mentorParts() {
  return {
    thermometer: document.querySelector('.thermometer') !== null,
    hint: buttonsNamed('Dica').length > 0,
    mentor: buttonsNamed('Mentor').length > 0,
    peek: document.querySelector('.mentor-peek-anchor') !== null,
    card: document.querySelector('.mentor-card') !== null,
    sheet: document.querySelector('.mentor-sheet') !== null,
    warning: screen.queryByRole('alertdialog', { name: 'Cuidado com esse lance' }) !== null,
    halos: halos().length > 0,
    rings: rings().length > 0,
    arrows: arrows().length > 0,
  }
}

const NO_MENTOR = {
  thermometer: false,
  hint: false,
  mentor: false,
  peek: false,
  card: false,
  sheet: false,
  warning: false,
  halos: false,
  rings: false,
  arrows: false,
}

/**
 * The hot-seat curtain ("Vez das Pretas"): it comes once the move has landed, takes no tap for
 * a moment, then a click lifts it.
 */
async function liftCurtain(title: string) {
  for (let waited = 0; !screen.queryByRole('button', { name: title }) && waited < 3000; waited += 100) await flush(100)
  await flush(500)
  fireEvent.click(screen.getByRole('button', { name: title }))
  await flush(400)
}

/** Records the sounds the screen plays (instead of playing them). */
function recordSounds(): SoundName[] {
  const played: SoundName[] = []
  vi.spyOn(sounds, 'play').mockImplementation((name) => {
    played.push(name)
    return () => {}
  })
  return played
}

const setupLayer = () => {
  const layer = document.querySelector<HTMLElement>('.game-setup-layer')
  if (!layer) throw new Error('the private setup is not showing')
  return within(layer)
}

/** The private setup through the UI: the curtain switch, then each player's own choice, each after a handover. */
function privateSetup({ curtain, white, black }: { curtain: boolean; white: string; black: string }) {
  const curtainSwitch = setupLayer().getByRole('switch', { name: 'Cortina entre os turnos' })
  if ((curtainSwitch.getAttribute('aria-checked') === 'true') !== curtain) fireEvent.click(curtainSwitch)
  fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(setupLayer().getByRole('radio', { name: white }))
  fireEvent.click(setupLayer().getByRole('button', { name: 'Pronto' }))
  fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
  fireEvent.click(setupLayer().getByRole('radio', { name: black }))
  fireEvent.click(setupLayer().getByRole('button', { name: 'Começar a partida' }))
}

/** The text of the mentor's current message (card or peek), or ''. */
const mentorMessage = () =>
  visibleText(document.querySelector('.mentor-card .mentor-content, .mentor-peek-text')).replace(/^Abrir o mentor:\s*/, '').trim()

/**
 * The parts every player shares: chips, status line, move list, the game's announcements and
 * the end-of-game dialog. Ids differ between renders (useId), so they are left out.
 */
function sharedParts(): string {
  const html = [
    ...document.querySelectorAll('.player-chip, .game-status, .game-history'),
    // The screen's own live region is the first one on the page (mounted with the screen).
    document.querySelector('[role="status"]'),
    screen.queryByRole('dialog', { name: /venceram|Empate/ }),
  ]
    .map((element) => element?.outerHTML ?? '')
    .join('\n')
  return html.replace(/\s(id|for|aria-controls|aria-labelledby|aria-describedby)="[^"]*"/g, '').replace(/_r_[0-9a-z]+_/g, 'id')
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetSeatSettingsStore()
  useLayout(false)
  fakes = installFakeEngines((engine, role) => {
    if (role === 'analysis') engine.responder = analyse
  })
})

afterEach(() => {
  cleanup()
  fakes.restore()
  vi.useRealTimers()
  vi.restoreAllMocks()
  Reflect.deleteProperty(window, 'matchMedia')
})

// ---------------------------------------------------------------- two friends, one device

describe('Two friends on one device', () => {
  it('shows each player only their own help, and nothing while the device changes hands', async () => {
    render(<GameScreen config={FRIENDS} />)
    await flush()
    // The private setup covers the game: nothing of the mentor yet, and the board takes no input.
    expect(screen.getByRole('heading', { name: 'Dois jogadores, um aparelho' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Dois jogadores, um aparelho' }))
    expect(mentorParts()).toEqual(NO_MENTOR)
    // The curtain is on by default.
    expect(setupLayer().getByRole('switch', { name: 'Cortina entre os turnos' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    // Both looked at that step: handing the device to White before any choice shows.
    const whiteHandover = setupLayer().getByRole('heading', { name: 'Passe o aparelho para as Brancas' })
    expect(document.activeElement).toBe(whiteHandover)
    expect(document.querySelector('.mentor-settings')).toBeNull()
    expect(mentorParts()).toEqual(NO_MENTOR)
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    fireEvent.click(setupLayer().getByRole('radio', { name: 'Mentor completo' }))
    fireEvent.click(setupLayer().getByRole('button', { name: 'Pronto' }))
    // Handing the device over: still nothing.
    expect(setupLayer().getByRole('heading', { name: 'Passe o aparelho para as Pretas' })).toBeTruthy()
    expect(mentorParts()).toEqual(NO_MENTOR)
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    fireEvent.click(setupLayer().getByRole('radio', { name: 'Sem mentor' }))
    fireEvent.click(setupLayer().getByRole('button', { name: 'Começar a partida' }))
    await flush()

    // White starts and Black held the device last: the curtain comes at once.
    expect(document.querySelector('.game-setup-layer')).toBeNull()
    expect(screen.getByRole('button', { name: 'Vez das Brancas' })).toBeTruthy()
    expect(mentorParts()).toEqual(NO_MENTOR)
    await liftCurtain('Vez das Brancas')
    expect(document.activeElement?.closest('[role="grid"]')).not.toBeNull()

    // White's turn: White's own help.
    expect(screen.getByRole('meter', { name: 'Termômetro de vantagem' })).toBeTruthy()
    expect(buttonsNamed('Dica')).toHaveLength(1)
    expect(buttonsNamed('Mentor')).toHaveLength(1)
    expect(document.querySelector('.mentor-peek-anchor')).not.toBeNull()
    fireEvent.click(squareButton('e2'))
    await flush()
    expect(halos()).toEqual(expect.arrayContaining(['e3:good', 'e4:good']))
    fireEvent.click(buttonsNamed('Dica')[0])
    await flush()
    expect(arrows()).toHaveLength(1)
    const whiteHint = mentorMessage()
    expect(whiteHint).not.toBe('')

    // White moves: White's help is gone at once, before the curtain comes down.
    fireEvent.click(squareButton('e4'))
    await flush()
    expect(pieceOn('e4')).toBe('wp')
    expect(mentorParts()).toEqual(NO_MENTOR)
    expect(document.body.textContent).not.toContain(whiteHint)
    await flush(300)
    expect(screen.getByRole('button', { name: 'Vez das Pretas' })).toBeTruthy()
    expect(mentorParts()).toEqual(NO_MENTOR)
    // The board takes no input under the curtain.
    fireEvent.click(squareButton('e7'))
    fireEvent.click(squareButton('e5'))
    expect(pieceOn('e7')).toBe('bp')

    // Black's turn ("Sem mentor"): nothing of the mentor, and nothing of White's.
    await liftCurtain('Vez das Pretas')
    expect(mentorParts()).toEqual(NO_MENTOR)
    fireEvent.click(squareButton('d7'))
    await flush()
    expect(mentorParts()).toEqual(NO_MENTOR)
    expect(document.body.textContent).not.toContain(whiteHint)
    expect(document.body.textContent).not.toContain('Mentor completo')
    // "Seu mentor" is still there for Black, with Black's own settings.
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Seu mentor' }))
    await flush()
    const settings = screen.getByRole('dialog', { name: /Seu mentor/ })
    expect(within(settings).getByRole<HTMLInputElement>('radio', { name: 'Sem mentor' }).checked).toBe(true)
    expect(within(settings).getByRole<HTMLInputElement>('radio', { name: 'Mentor completo' }).checked).toBe(false)
    fireEvent.keyDown(document, { key: 'Escape' })
    await flush(400)

    // Black moves at once (no warnings to wait for); then White's help comes back after the curtain.
    await move('e7', 'e5')
    expect(pieceOn('e5')).toBe('bp')
    await flush(300)
    expect(mentorParts()).toEqual(NO_MENTOR)
    await liftCurtain('Vez das Brancas')
    expect(screen.getByRole('meter', { name: 'Termômetro de vantagem' })).toBeTruthy()
    expect(buttonsNamed('Dica')).toHaveLength(1)
    expect(buttonsNamed('Mentor')).toHaveLength(1)
  })

  it('without the curtain, the help follows the side to move at once', async () => {
    saveSettings('local-w', PRESETS.off)
    saveSettings('local-b', PRESETS.full)
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: false, white: 'Sem mentor', black: 'Mentor completo' })
    await flush()
    expect(screen.queryByRole('button', { name: 'Vez das Brancas' })).toBeNull()
    expect(localStorage.getItem(CURTAIN_CHOICE_KEY)).toBe('false')
    // White: no help.
    expect(mentorParts()).toEqual(NO_MENTOR)
    await move('d2', 'd4')
    // Black: full help, right away.
    expect(screen.getByRole('meter', { name: 'Termômetro de vantagem' })).toBeTruthy()
    expect(buttonsNamed('Dica')).toHaveLength(1)
    fireEvent.click(squareButton('g8'))
    await flush()
    expect(halos().length).toBeGreaterThan(0)
    // "Desfazer" takes back White's move: White to move again, and the help follows (none).
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await flush()
    expect(pieceOn('d2')).toBe('wp')
    expect(mentorParts()).toEqual(NO_MENTOR)
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('says "Só você vê" only with the curtain: without it, the help shows in front of both (%s)', async (_layout, wide) => {
    useLayout(wide)
    const NO_CURTAIN = 'Sem a cortina, os dois veem a ajuda de quem está na vez.'
    /** What the viewer's mentor shows: the card on a desktop, the sheet (opened, then closed) on a phone. */
    async function mentorText(): Promise<string> {
      if (wide) return visibleText(document.querySelector('.mentor-card'))
      fireEvent.click(screen.getByRole('button', { name: 'Mentor' }))
      await flush()
      const text = visibleText(screen.getByRole('dialog', { name: 'Seu mentor' }))
      fireEvent.keyDown(document, { key: 'Escape' })
      await flush(400)
      return text
    }
    /**
     * "Seu mentor", the viewer's own settings (the side column's button on a desktop, the Menu's
     * on a phone): its name and text, opened, then closed.
     */
    async function settingsSheet(): Promise<{ name: string; text: string }> {
      if (wide) {
        fireEvent.click(screen.getByRole('button', { name: 'Seu mentor' }))
      } else {
        fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
        fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Seu mentor' }))
      }
      await flush()
      const settings = screen.getByRole('dialog', { name: /^Seu mentor/ })
      const name = visibleText(document.getElementById(settings.getAttribute('aria-labelledby')!)).trim()
      const text = visibleText(settings)
      fireEvent.keyDown(document, { key: 'Escape' })
      await flush(400)
      return { name, text }
    }

    // With the curtain: White's help, once White lifted it, is White's alone, and says so.
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: true, white: 'Mentor completo', black: 'Mentor completo' })
    await flush()
    await liftCurtain('Vez das Brancas')
    expect(await mentorText()).toContain('Só você vê')
    // White's own settings too.
    const privateSettings = await settingsSheet()
    expect(privateSettings.name).toBe('Seu mentor (só você vê)')
    expect(privateSettings.text).toContain('Ninguém mais vê suas escolhas.')
    expect(privateSettings.text).not.toContain(NO_CURTAIN)

    // Without it: the shared step says what that means as soon as the switch is off...
    cleanup()
    render(<GameScreen config={FRIENDS} />)
    fireEvent.click(setupLayer().getByRole('switch', { name: 'Cortina entre os turnos' }))
    expect(setupLayer().getByText(/Sem a cortina, os dois veem a ajuda de quem está na vez\./)).toBeTruthy()
    expect(document.body.textContent).not.toContain('Ninguém fica sabendo')
    // ...and so does each private step, instead of promising privacy.
    const layerText = () => document.querySelector('.game-setup-layer')?.textContent ?? ''
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    expect(setupLayer().getByText(NO_CURTAIN)).toBeTruthy()
    expect(setupLayer().queryByText('Ninguém mais vê suas escolhas.')).toBeNull()
    expect(layerText()).not.toMatch(/só você vê/i)
    fireEvent.click(setupLayer().getByRole('button', { name: 'Pronto' }))
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    expect(setupLayer().getByText(NO_CURTAIN)).toBeTruthy()
    expect(layerText()).not.toMatch(/só você vê/i)
    fireEvent.click(setupLayer().getByRole('button', { name: 'Começar a partida' }))
    await flush()

    // White's help shows at once, in front of both: nothing says "Só você vê" (card, bubble, sheet).
    expect(screen.queryByRole('button', { name: 'Vez das Brancas' })).toBeNull()
    expect(document.querySelector(wide ? '.mentor-card' : '.mentor-peek-anchor')).not.toBeNull()
    expect(document.body.textContent).not.toMatch(/só você vê/i)
    expect(await mentorText()).not.toMatch(/só você vê/i)
    // Nor White's own settings, which both see too.
    const sharedSettings = await settingsSheet()
    expect(sharedSettings.name).toBe('Seu mentor')
    expect(sharedSettings.text).not.toMatch(/só você vê/i)
    expect(sharedSettings.text).not.toContain('Ninguém mais vê suas escolhas.')
    expect(sharedSettings.text).toContain(NO_CURTAIN)
    // Black's turn: the same.
    await move('e2', 'e4')
    await flush(10)
    expect(document.querySelector(wide ? '.mentor-card' : '.mentor-peek-anchor')).not.toBeNull()
    expect(await mentorText()).not.toMatch(/só você vê/i)
    expect(document.body.textContent).not.toMatch(/só você vê/i)
  })

  it("no sound tells anyone about the other player's help: the warning is silent", async () => {
    const played = recordSounds()
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: false, white: 'Mentor completo', black: 'Sem mentor' })
    await flush()
    await move('f2', 'f3')
    await move('e7', 'e5')
    // 2.g4 allows a mate: White's own mentor warns, without a sound Black would hear.
    await move('g2', 'g4')
    const warning = screen.getByRole('alertdialog', { name: 'Cuidado com esse lance' })
    expect(played).toEqual(['move', 'move'])
    fireEvent.click(within(warning).getByRole('button', { name: 'Jogar mesmo assim' }))
    await flush(400)
    expect(pieceOn('g4')).toBe('wp')
    expect(played).toEqual(['move', 'move', 'move'])
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('after the end, "Desfazer" brings the curtain back before any help (%s)', async (_layout, wide) => {
    useLayout(wide)
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: true, white: 'Sem mentor', black: 'Mentor completo' })
    await flush()
    for (const [curtain, from, to] of [
      ['Vez das Brancas', 'f2', 'f3'],
      ['Vez das Pretas', 'e7', 'e5'],
      ['Vez das Brancas', 'g2', 'g4'],
    ]) {
      await liftCurtain(curtain)
      await move(from, to)
      expect(pieceOn(to)).not.toBe('')
    }
    await liftCurtain('Vez das Pretas')
    expect(screen.getByRole('meter', { name: 'Termômetro de vantagem' })).toBeTruthy()
    await move('d8', 'h4') // mate
    await flush(1000)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).getByRole('button', { name: 'Ver tabuleiro' }))
    await flush(400)
    expect(mentorParts()).toEqual(NO_MENTOR)

    // Taking back the mate gives the turn to Black again: the curtain first, nothing of Black's help.
    fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }))
    await flush()
    expect(pieceOn('h4')).toBe('')
    expect(mentorParts()).toEqual(NO_MENTOR)
    expect(buttonsNamed('Seu mentor')).toHaveLength(0)
    expect(document.body.textContent).not.toContain('Mentor:')
    await flush(300)
    expect(screen.getByRole('button', { name: 'Vez das Pretas' })).toBeTruthy()
    expect(mentorParts()).toEqual(NO_MENTOR)
    expect(document.body.textContent).not.toContain('Mentor:')
    // The board takes no input meanwhile.
    fireEvent.click(squareButton('d8'))
    fireEvent.click(squareButton('h4'))
    expect(pieceOn('h4')).toBe('')

    // Black's own tap brings Black's help back.
    await liftCurtain('Vez das Pretas')
    expect(screen.getByRole('meter', { name: 'Termômetro de vantagem' })).toBeTruthy()
    expect(buttonsNamed(wide ? 'Seu mentor' : 'Mentor')).toHaveLength(1)
  })

  it("starts every new game's private steps from the default, never from last game's choices", async () => {
    useLayout(true)
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: false, white: 'Sem mentor', black: 'Mentor discreto' })
    await flush()
    for (const [from, to] of [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4'],
    ]) {
      await move(from, to)
    }
    await flush(1000)
    // The choices are kept per seat for the game itself...
    expect(JSON.parse(localStorage.getItem(mentorStorageKey('local-w'))!)).toEqual(PRESETS.off)
    expect(JSON.parse(localStorage.getItem(mentorStorageKey('local-b'))!)).toEqual(PRESETS.discreet)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).getByRole('button', { name: 'Jogar de novo' }))
    await flush(400)

    // ...but the next game's steps show nothing of them (the players may have swapped colors).
    const checked = () =>
      setupLayer()
        .getAllByRole<HTMLInputElement>('radio')
        .filter((radio) => radio.checked)
        .map((radio) => visibleText(document.getElementById(radio.getAttribute('aria-labelledby')!)))
    expect(setupLayer().getByRole('switch', { name: 'Cortina entre os turnos' }).getAttribute('aria-checked')).toBe('false')
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    expect(setupLayer().getByRole('heading', { name: 'Passe o aparelho para as Brancas' })).toBeTruthy()
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    expect(setupLayer().getByRole('heading', { name: /Brancas, escolha seu mentor/ })).toBeTruthy()
    expect(checked()).toEqual(['Mentor completo'])
    fireEvent.click(setupLayer().getByRole('button', { name: 'Pronto' }))
    fireEvent.click(setupLayer().getByRole('button', { name: 'Continuar' }))
    expect(setupLayer().getByRole('heading', { name: /Pretas, escolha seu mentor/ })).toBeTruthy()
    expect(checked()).toEqual(['Mentor completo'])
  })

  it('keeps the shared parts free of help: the same screen whatever anyone chose', async () => {
    useLayout(true)

    /** Plays the Fool's mate on a desktop and records the shared parts after every move. */
    async function foolsMate(white: MentorSettings, black: MentorSettings): Promise<string[]> {
      cleanup()
      localStorage.clear()
      resetSeatSettingsStore()
      saveSettings('local-w', white)
      saveSettings('local-b', black)
      localStorage.setItem(CURTAIN_CHOICE_KEY, 'false')
      render(<GameScreen config={FRIENDS} />)
      const label = (settings: MentorSettings) => PRESET_LABEL[presetOf(settings)]
      privateSetup({ curtain: false, white: label(white), black: label(black) })
      await flush()
      const shared = [sharedParts()]
      for (const [from, to] of [
        ['f2', 'f3'],
        ['e7', 'e5'],
        ['g2', 'g4'],
        ['d8', 'h4'],
      ]) {
        await move(from, to)
        // A warning before 2.g4 (White's own mentor): White plays it anyway.
        const warning = screen.queryByRole('alertdialog', { name: 'Cuidado com esse lance' })
        if (warning) {
          fireEvent.click(within(warning).getByRole('button', { name: 'Jogar mesmo assim' }))
          await flush(400)
        }
        expect(pieceOn(to)).not.toBe('')
        shared.push(sharedParts())
      }
      await flush(1000)
      expect(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).toBeTruthy()
      shared.push(sharedParts())
      return shared
    }

    const snapshots: GameSnapshot[] = []
    const snapshot = ChessGame.prototype.snapshot
    vi.spyOn(ChessGame.prototype, 'snapshot').mockImplementation(function (this: ChessGame) {
      const taken = snapshot.call(this)
      snapshots.push(taken)
      return taken
    })

    const withHelp = await foolsMate(PRESETS.full, PRESETS.discreet)
    // Each player's settings live under their own key, and nothing else of the mentor is stored.
    expect(JSON.parse(localStorage.getItem(mentorStorageKey('local-w'))!)).toEqual(PRESETS.full)
    expect(JSON.parse(localStorage.getItem(mentorStorageKey('local-b'))!)).toEqual(PRESETS.discreet)
    expect(Object.keys(localStorage).filter((key) => key.startsWith(MENTOR_KEY_PREFIX)).sort()).toEqual([
      'dpr.mentor.local-b',
      'dpr.mentor.local-w',
    ])
    // The shared snapshot is the game and only the game.
    expect(snapshots.length).toBeGreaterThan(4)
    for (const taken of snapshots) {
      expect(Object.keys(taken).sort()).toEqual(
        ['capturedBy', 'checkSquare', 'fen', 'history', 'inCheck', 'lastMove', 'materialBalance', 'pieces', 'result', 'turn'].sort(),
      )
      expect(JSON.stringify(taken)).not.toMatch(/halo|ring|arrow|hint|mentor|warning|thermo|good|bad/i)
    }

    const withoutHelp = await foolsMate(PRESETS.off, PRESETS.off)
    expect(withHelp).toHaveLength(6)
    // What is compared: the chips, the status line, the move list, the announcements, the dialog.
    expect(withHelp[1]).toContain('As Brancas jogaram f3')
    expect(withHelp[4]).toContain('Dh4#')
    expect(withHelp[5]).toContain('As Pretas venceram!')
    expect(withHelp).toEqual(withoutHelp)
    expect(withHelp.join('\n')).not.toMatch(/mentor|thermometer|data-halo|data-ring|data-arrow|Dica/i)
  })

  it("shows each player's own summary, only after the handover", async () => {
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: true, white: 'Mentor completo', black: 'Mentor completo' })
    await flush()
    await liftCurtain('Vez das Brancas')
    await move('f2', 'f3') // good
    await flush(300)
    await liftCurtain('Vez das Pretas')
    await move('e7', 'e5') // good
    await flush(300)
    await liftCurtain('Vez das Brancas')
    // 2.g4 allows a mate: White's mentor warns. "Escolher outro lance" once, then play it anyway.
    await move('g2', 'g4')
    const warning = screen.getByRole('alertdialog', { name: 'Cuidado com esse lance' })
    fireEvent.click(within(warning).getByRole('button', { name: 'Escolher outro lance' }))
    await flush(400)
    expect(pieceOn('g2')).toBe('wp')
    fireEvent.click(squareButton('g4'))
    await flush()
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Cuidado com esse lance' })).getByRole('button', { name: 'Jogar mesmo assim' }))
    await flush(400)
    expect(pieceOn('g4')).toBe('wp')
    await liftCurtain('Vez das Pretas')
    await move('d8', 'h4') // mate: good
    await flush(1000)

    // The end: nobody's help shows any more, and "Ver meu resumo" is the same for everyone.
    const over = screen.getByRole('dialog', { name: 'As Pretas venceram!' })
    expect(mentorParts()).toEqual(NO_MENTOR)

    async function openSummary(player: 'Brancas' | 'Pretas') {
      fireEvent.click(within(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).getByRole('button', { name: 'Ver meu resumo' }))
      await flush()
      const chooser = screen.getByRole('dialog', { name: 'De quem é o resumo?' })
      fireEvent.click(within(chooser).getByRole('button', { name: player }))
      await flush()
      // The handover first: nothing of the summary is on the page yet.
      expect(screen.getByRole('button', { name: `Resumo das ${player}` })).toBeTruthy()
      expect(document.querySelector('.private-summary')).toBeNull()
      expect(document.body.textContent).not.toMatch(/lances analisados|Lances bons/)
      await liftCurtain(`Resumo das ${player}`)
      const summary = screen.getByRole('dialog', { name: `${player}, este é o seu resumo` })
      return visibleText(summary)
    }

    const white = await openSummary('Brancas')
    expect(white).toContain('1 de 2 lances analisados.')
    expect(white).not.toContain('2 de 2')
    // g4 was taken back once, then played anyway: no mistake was avoided in the end, and the
    // summary says the warning was seen and the move played anyway.
    expect(white).toMatch(/Erros evitados com o mentor\s*0/)
    expect(white).toContain('Você não trocou nenhum lance depois de um aviso. Em 1 lance, você viu o aviso e jogou mesmo assim.')
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    await flush(400)
    // Back to the end of the game, the focus on "Ver meu resumo".
    expect(document.querySelector('.private-summary')).toBeNull()
    expect(document.activeElement).toBe(within(over).getByRole('button', { name: 'Ver meu resumo' }))

    const black = await openSummary('Pretas')
    expect(black).toContain('2 de 2 lances analisados.')
    expect(black).not.toContain('1 de 2')
    expect(black).toMatch(/Erros evitados com o mentor\s*0/)
    expect(black).toContain('Você não trocou nenhum lance depois de um aviso.')
    expect(black).not.toContain('jogou mesmo assim')
  })

  it('each summary talks only about the helps its player used', async () => {
    render(<GameScreen config={FRIENDS} />)
    privateSetup({ curtain: false, white: 'Mentor discreto', black: 'Sem mentor' })
    await flush()
    for (const [from, to] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) {
      await move(from, to)
      await flush(300)
    }
    await flush(1000)
    async function openSummary(player: 'Brancas' | 'Pretas') {
      fireEvent.click(within(screen.getByRole('dialog', { name: 'As Pretas venceram!' })).getByRole('button', { name: 'Ver meu resumo' }))
      await flush()
      fireEvent.click(within(screen.getByRole('dialog', { name: 'De quem é o resumo?' })).getByRole('button', { name: player }))
      await flush()
      await liftCurtain(`Resumo das ${player}`)
      const text = visibleText(screen.getByRole('dialog', { name: `${player}, este é o seu resumo` }))
      fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
      await flush(400)
      return text
    }

    // "Mentor discreto" (no warnings): its moves are judged, the warnings are never mentioned.
    const white = await openSummary('Brancas')
    // Only the hint uses the engine here: both moves are judged, not only a best-move match.
    expect(white).toContain('1 de 2 lances analisados.')
    expect(white).not.toMatch(/aviso|Erros evitados/i)
    expect(white).toContain('Aprendizado do dia')

    // "Sem mentor": no counts, a true reason, no promise, and still the lesson of the day.
    const black = await openSummary('Pretas')
    expect(black).toContain('Nesta partida, o motor não avaliou nenhum lance seu: as ajudas que usam o motor ficaram desligadas.')
    expect(black).not.toMatch(/Lances bons|aviso|Erros evitados|Na próxima/i)
    expect(black).toContain('Aprendizado do dia')
    expect(black).toContain('Você deu xeque-mate no lance 2, com a Dama em h4.')
  })
})

// ---------------------------------------------------------------- against the computer

/** What the mentor shows in one position (1.e4 d5: the e4 Pawn hangs), on a desktop. */
async function observe(settings: MentorSettings) {
  saveSettings('solo', settings)
  render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'd5']} />)
  await flush(10)
  const seen = {
    card: document.querySelector('.mentor-card') !== null,
    thermometer: document.querySelector('.thermometer') !== null,
    rings: rings().length > 0,
    narration: document.querySelector('.mentor-card .mentor-idle') === null && mentorMessage() !== '',
    why: buttonsNamed('Por quê?').length > 0,
    hint: buttonsNamed('Dica').length > 0,
    halos: false,
    arrow: false,
    warning: false,
  }
  fireEvent.click(squareButton('g1'))
  await flush()
  seen.halos = halos().length > 0
  if (seen.hint) {
    fireEvent.click(buttonsNamed('Dica')[0])
    await flush()
  }
  seen.arrow = arrows().length > 0
  // 2.Ba6?? gives a Bishop away.
  await move('f1', 'a6')
  seen.warning = screen.queryByRole('alertdialog', { name: 'Cuidado com esse lance' }) !== null
  return seen
}

const EVERYTHING = {
  card: true,
  thermometer: true,
  rings: true,
  narration: true,
  why: true,
  hint: true,
  halos: true,
  arrow: true,
  warning: true,
}

/** What disappears with each feature (and nothing else does). */
const PARTS_OF: Record<MentorFeature, Array<keyof typeof EVERYTHING>> = {
  trafficLight: ['halos'],
  radar: ['rings'],
  warnings: ['warning'],
  hint: ['hint', 'arrow'],
  narration: ['narration', 'why'],
  thermometer: ['thermometer'],
}

describe('Against the computer', () => {
  beforeEach(() => {
    useLayout(true)
  })

  it('shows every help of the full mentor', async () => {
    expect(await observe(PRESETS.full)).toEqual(EVERYTHING)
  })

  it.each(MENTOR_FEATURES)('without "%s", its part of the mentor does not exist', async (feature) => {
    const seen = await observe({ ...PRESETS.full, [feature]: false })
    const expected = { ...EVERYTHING }
    for (const part of PARTS_OF[feature]) expected[part] = false
    expect(seen).toEqual(expected)
  })

  it('the warning has its own sound against the computer, once', async () => {
    const played = recordSounds()
    const seen = await observe(PRESETS.full)
    expect(seen.warning).toBe(true)
    expect(played.filter((name) => name === 'warning')).toHaveLength(1)
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Cuidado com esse lance' })).getByRole('button', { name: 'Escolher outro lance' }))
    await flush(400)
    expect(played.filter((name) => name === 'warning')).toHaveLength(1)
  })

  it('without warnings there is no warning sound either', async () => {
    const played = recordSounds()
    await observe({ ...PRESETS.full, warnings: false })
    expect(played).not.toContain('warning')
    expect(played).toContain('move')
  })

  it('"Sem mentor" leaves no mentor UI at all, and the computer still answers', async () => {
    const seen = await observe(PRESETS.off)
    expect(seen).toEqual(Object.fromEntries(Object.keys(EVERYTHING).map((part) => [part, false])))
    expect(mentorParts()).toEqual(NO_MENTOR)
    // The risky move was played at once, and the computer thinks about its answer.
    expect(pieceOn('a6')).toBe('wb')
    expect(fakes.latest('opponent')?.latestPending()).toBeTruthy()
    // "Seu mentor" is the way back.
    expect(screen.getByRole('button', { name: 'Seu mentor' })).toBeTruthy()
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('says "Só você vê" as always: the help is the human’s alone (%s)', async (_layout, wide) => {
    useLayout(wide)
    render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'd5']} />)
    await flush(10)
    if (wide) {
      expect(visibleText(document.querySelector('.mentor-card-sub'))).toContain('Só você vê')
      fireEvent.click(screen.getByRole('button', { name: 'Seu mentor' }))
    } else {
      fireEvent.click(screen.getByRole('button', { name: 'Mentor' }))
      await flush()
      expect(within(screen.getByRole('dialog', { name: 'Seu mentor' })).getByText('Só você vê')).toBeTruthy()
      fireEvent.keyDown(document, { key: 'Escape' })
      await flush(400)
      fireEvent.click(screen.getByRole('button', { name: 'Menu' }))
      fireEvent.click(within(screen.getByRole('dialog', { name: 'Menu' })).getByRole('button', { name: 'Seu mentor' }))
    }
    await flush()
    // The settings too: the choices are the human's alone.
    const settings = screen.getByRole('dialog', { name: 'Seu mentor (só você vê)' })
    expect(within(settings).getByText('Ninguém mais vê suas escolhas.')).toBeTruthy()
    expect(document.body.textContent).not.toContain('Sem a cortina')
  })

  it('"Seu mentor" changes the help at once, and only the help', async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'd5']} />)
    await flush(10)
    expect(document.querySelector('.mentor-card')).not.toBeNull()
    const control = screen.getByRole('button', { name: 'Seu mentor' })
    control.focus()
    fireEvent.click(control)
    await flush()
    const settings = screen.getByRole('dialog', { name: /Seu mentor/ })
    fireEvent.click(within(settings).getByRole('radio', { name: 'Sem mentor' }))
    await flush()
    expect(mentorParts()).toEqual(NO_MENTOR)
    expect(JSON.parse(localStorage.getItem(mentorStorageKey('solo'))!)).toEqual(PRESETS.off)
    fireEvent.click(within(settings).getByRole('radio', { name: 'Mentor completo' }))
    await flush(10)
    expect(document.querySelector('.mentor-card')).not.toBeNull()
    expect(document.querySelector('.thermometer')).not.toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    await flush(400)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Seu mentor' }))
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('"Dispensar mensagem" never drops the keyboard focus to the page (%s)', async (_, wide) => {
    useLayout(wide)
    render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'd5']} />)
    await flush(10)
    expect(mentorMessage()).toContain('d5')
    const close = buttonsNamed('Dispensar mensagem')[0]
    close.focus()
    fireEvent.click(close)
    await flush()
    expect(buttonsNamed('Dispensar mensagem')).toHaveLength(0)
    expect(document.activeElement).toBe(wide ? screen.getByRole('heading', { name: 'Seu mentor' }) : screen.getByRole('button', { name: 'Mentor' }))
  })

  it.each([
    ['phone', false],
    ['desktop', true],
  ])('while another screen shows, the mentor says nothing, and repeats nothing on return (%s)', async (_, wide) => {
    useLayout(wide)
    saveSettings('solo', PRESETS.full)
    // Every live region on the page: the game's own, and the mentor's (card or bubble) on <body>.
    const liveTexts = () => [...document.querySelectorAll('[aria-live]')].map((el) => el.textContent ?? '').filter(Boolean)
    const { rerender } = render(<GameScreen config={CALMO_WHITE} />)
    await flush(10)
    await move('e2', 'e4')
    await flush(10)
    expect(liveTexts().some((text) => text.startsWith('Mentor:'))).toBe(true)

    // Another screen shows: every region empties at once, and the computer's answer, which lands
    // meanwhile, is not announced.
    rerender(<GameScreen config={CALMO_WHITE} hidden />)
    expect(liveTexts()).toEqual([])
    fakes.latest('opponent')!.latestPending()!.reply('d7d5')
    await flush(3000)
    expect(pieceOn('d5')).toBe('bp')
    expect(mentorMessage()).toContain('d5')
    expect(liveTexts()).toEqual([])

    // Back on screen: nothing said meanwhile comes back, what comes next is said.
    rerender(<GameScreen config={CALMO_WHITE} />)
    await flush(10)
    expect(liveTexts()).toEqual([])
    await move('g1', 'f3')
    await flush(10)
    expect(liveTexts().some((text) => text.startsWith('Mentor:'))).toBe(true)
  })

  it('held sideways, the mentor’s words stay in view beside the board, next to the hint’s arrow', async () => {
    mockMatchMedia((query) => query.includes('min-aspect-ratio: 6/5') || query.includes('prefers-reduced-motion: reduce'))
    render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'd5']} />)
    await flush(10)
    // One bubble only, in the side column of the board's grid (not over the action rail).
    const anchors = document.querySelectorAll('.mentor-peek-anchor')
    expect(anchors).toHaveLength(1)
    expect(anchors[0].closest('.game-stage')).not.toBeNull()
    expect(mentorMessage()).toContain('d5')
    fireEvent.click(buttonsNamed('Dica')[0])
    await flush()
    expect(arrows()).toHaveLength(1)
    expect(mentorMessage()).toMatch(/^Dica:/)
    expect(document.querySelector('.mentor-sheet')).toBeNull()
  })

  it('shows the human their own summary at once', async () => {
    render(<GameScreen config={CALMO_WHITE} initialMoves={['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']} />)
    await flush(10)
    await move('h5', 'f7') // mate
    await flush(1000)
    const over = screen.getByRole('dialog', { name: 'Você venceu!' })
    fireEvent.click(within(over).getByRole('button', { name: 'Ver meu resumo' }))
    await flush()
    // No chooser and no handover: only one player here.
    expect(screen.queryByRole('dialog', { name: 'De quem é o resumo?' })).toBeNull()
    const summary = screen.getByRole('dialog', { name: 'Seu resumo da partida' })
    expect(visibleText(summary)).toContain('Seu único lance analisado foi bom.')
    fireEvent.click(within(summary).getByRole('button', { name: 'Fechar' }))
    await flush(400)
    expect(document.activeElement).toBe(within(over).getByRole('button', { name: 'Ver meu resumo' }))
  })
})

// ---------------------------------------------------------------- an analysis that fails

describe('When the analysis cannot be prepared, on a phone', () => {
  /** What the mentor's bubble shows now ('' when nothing). */
  const bubble = () => visibleText(document.querySelector('.mentor-peek-anchor')).trim()

  /** The bar's "Dica", and the line screen readers hear with it (null when none). */
  function hint() {
    const button = buttonsNamed('Dica')[0] as HTMLButtonElement | undefined
    const id = button?.getAttribute('aria-describedby')
    return { button, reason: id ? (document.getElementById(id)?.textContent ?? null) : null }
  }

  /** The analysis engine fails (a Worker that crashed), and every new try fails to load too. */
  function breakAnalysis() {
    const engine = fakes.latest('analysis')!
    engine.autoLoad = false
    act(() => engine.failLoading())
  }

  it('the bubble says so, like the desktop card, and "Dica" tells screen readers why it waits', async () => {
    saveSettings('solo', PRESETS.discreet)
    render(<GameScreen config={CALMO_WHITE} />)
    await flush(10)
    expect(bubble()).toBe('')
    expect(hint().button?.disabled).toBe(false)
    expect(hint().reason).toBeNull()

    breakAnalysis()
    await flush()
    expect(bubble()).toBe(STATUS_ERROR)
    expect(hint().button?.disabled).toBe(true)
    expect(hint().reason).toBe(STATUS_ERROR)
    // As it says, the game goes on.
    await move('e2', 'e4')
    expect(pieceOn('e4')).toBe('wp')
  })

  it("between friends, only the player on turn whose own help needs it hears of it", async () => {
    // White's help needs no engine (the radar is chess.js only); Black's "Dica" needs it.
    saveSettings('local-w', { ...PRESETS.off, radar: true })
    saveSettings('local-b', PRESETS.discreet)
    render(<GameScreen config={FRIENDS} privateSetupDone={{ curtain: false }} />)
    await flush(10)
    breakAnalysis()
    await flush()
    // White's turn: White's mentor is there, and nothing of the failure, not even hidden.
    expect(document.querySelector('.mentor-peek-anchor')).not.toBeNull()
    expect(bubble()).toBe('')
    expect(buttonsNamed('Dica')).toHaveLength(0)
    expect(document.body.textContent).not.toContain(STATUS_ERROR)

    // Black's turn: Black's own mentor tries again, then says it could not.
    await move('e2', 'e4')
    expect(bubble()).toBe('Preparando o mentor…')
    act(() => fakes.latest('analysis')!.failLoading())
    await flush()
    expect(bubble()).toBe(STATUS_ERROR)
    expect(hint().button?.disabled).toBe(true)
    expect(hint().reason).toBe(STATUS_ERROR)

    // White's turn again: gone at once.
    await move('e7', 'e5')
    expect(bubble()).toBe('')
    expect(document.body.textContent).not.toContain(STATUS_ERROR)
  })
})
