import { act, cleanup, renderHook } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computeRadar } from '../coach/radar'
import { passTurnFen } from '../coach/see'
import { setEngineFactory } from '../engine/engineService'
import { scoreToCp, whiteBarFraction } from '../engine/score'
import {
  AbortError,
  type Engine,
  type EngineStatus,
  type PvLine,
  type Score,
  type SearchOptions,
  type SearchResult,
} from '../engine/types'
import { ChessGame } from '../game/chessGame'
import type { GameSnapshot, MoveInput } from '../game/types'
import { NARRATION_WAIT_MS, OWN_NARRATION_HOLD_MS, SUMMARY_WAIT_MS, WARNING_WAIT_MS } from './MentorSession'
import { PRESETS, type MentorSettings } from './settings'
import { resetSeatSettingsStore, setSeatSettings } from './settingsStore'
import type { MentorView, Seat } from './types'
import { useMentor, type MentorInput } from './useMentor'

// ---------------------------------------------------------------- fake analysis engine

const cp = (value: number): Score => ({ kind: 'cp', value })
const mate = (moves: number): Score => ({ kind: 'mate', moves })

interface Scripted {
  score: Score
  pv: string[]
}
interface PositionScript {
  /** Answer of a plain search (turn analysis, null-move threat). */
  best?: Scripted
  /** Lines returned for searchmoves (per-piece analysis). */
  moves?: Record<string, Scripted>
}

interface SearchCall {
  fen: string
  options: SearchOptions
  aborted: boolean
  settled: boolean
  release: () => void
}

/** Scripted engine. `manual`: searches wait for release(). `ignoreAbort`: aborted searches still answer later. */
class FakeEngine implements Engine {
  readonly name = 'fake-analysis'
  readonly calls: SearchCall[] = []
  manual = false
  ignoreAbort = false
  statusValue: EngineStatus = 'ready'
  private readonly script: Record<string, PositionScript>

  constructor(script: Record<string, PositionScript>) {
    this.script = script
  }

  status(): EngineStatus {
    return this.statusValue
  }
  subscribeStatus(): () => void {
    return () => {}
  }
  async init(): Promise<void> {}
  async newGame(): Promise<void> {}
  cancelAll(): void {}
  dispose(): void {}

  search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    return new Promise<SearchResult>((resolve, reject) => {
      const call: SearchCall = {
        fen,
        options,
        aborted: false,
        settled: false,
        release: () => {
          if (call.settled) return
          call.settled = true
          resolve(this.answer(fen, options))
        },
      }
      this.calls.push(call)
      const onAbort = () => {
        call.aborted = true
        if (this.ignoreAbort || call.settled) return
        call.settled = true
        reject(new AbortError())
      }
      if (options.signal?.aborted) onAbort()
      else options.signal?.addEventListener('abort', onAbort, { once: true })
      if (!this.manual) queueMicrotask(() => call.release())
    })
  }

  private answer(fen: string, options: SearchOptions): SearchResult {
    const entry = this.script[fen] ?? {}
    const lines: PvLine[] = options.searchMoves?.length
      ? options.searchMoves.flatMap((uci) => {
          const s = entry.moves?.[uci]
          return s ? [{ rank: 0, depth: options.depth ?? 10, exact: true, score: s.score, pv: [...s.pv] }] : []
        })
      : entry.best
        ? [{ rank: 1, depth: options.depth ?? 12, exact: true, score: entry.best.score, pv: [...entry.best.pv] }]
        : []
    lines.sort((a, b) => scoreToCp(b.score) - scoreToCp(a.score)).forEach((line, i) => (line.rank = i + 1))
    return { fen, bestMove: lines[0]?.pv[0] ?? null, lines, depth: options.depth ?? 0 }
  }

  pending(): SearchCall[] {
    return this.calls.filter((call) => !call.settled)
  }
}

// ---------------------------------------------------------------- positions

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) deepFreeze(child)
  }
  return value
}

/** A shared snapshot, deep-frozen: any write by the mentor would throw. */
function snapshotAfter(moves: string[], fen?: string): GameSnapshot {
  const game = new ChessGame(fen)
  for (const move of moves) if (!game.moveFromNotation(move)) throw new Error(`illegal move ${move}`)
  return deepFreeze(game.snapshot())
}

/** 1.e4 e5: White to move. */
const E4E5 = snapshotAfter(['e4', 'e5'])
const E4E5_NF3 = snapshotAfter(['e4', 'e5', 'Nf3'])
const E4E5_BA6 = snapshotAfter(['e4', 'e5', 'Ba6'])
const E4E5_QH5 = snapshotAfter(['e4', 'e5', 'Qh5'])
/** 1.e4 e5 2.Qh5 Nc6: White to move; 3.Bc4 threatens Qxf7#. */
const BEFORE_BC4 = snapshotAfter(['e4', 'e5', 'Qh5', 'Nc6'])
const E4E5_NF3_NC6 = snapshotAfter(['e4', 'e5', 'Nf3', 'Nc6'])
const AFTER_E4 = snapshotAfter(['e4'])
/** 1.e4 e5 2.Bc4 Nc6 3.Qh5: Black to move, White threatens Qxf7#. */
const SCHOLAR = snapshotAfter(['e4', 'e5', 'Bc4', 'Nc6', 'Qh5'])
/** White to move: the c3 knight is attacked by the b4 pawn, the d5 knight can be taken. */
const RADAR = snapshotAfter([], '4k3/8/8/3n4/1p6/2N5/8/4K3 w - - 0 1')
/** 1.f3 e5 2.g4 Qh4#: White is mated. */
const FOOLS_MATE = snapshotAfter(['f3', 'e5', 'g4', 'Qh4#'])

const SCRIPT: Record<string, PositionScript> = {
  [E4E5.fen]: {
    best: { score: cp(40), pv: ['g1f3', 'b8c6'] },
    moves: {
      g1f3: { score: cp(40), pv: ['g1f3', 'b8c6'] },
      g1e2: { score: cp(-30), pv: ['g1e2', 'g8f6'] },
      g1h3: { score: cp(-60), pv: ['g1h3', 'd7d5'] },
      f1c4: { score: cp(40), pv: ['f1c4', 'g8f6'] },
      f1b5: { score: cp(20), pv: ['f1b5', 'c7c6'] },
      f1e2: { score: cp(-15), pv: ['f1e2', 'g8f6'] },
      f1d3: { score: cp(-20), pv: ['f1d3', 'g8f6'] },
      f1a6: { score: cp(-260), pv: ['f1a6', 'b7a6', 'g1f3'] },
      d1h5: { score: cp(-250), pv: ['d1h5', 'g8f6'] },
    },
  },
  [BEFORE_BC4.fen]: { best: { score: cp(80), pv: ['f1c4', 'g7g6'] } },
  [E4E5_NF3_NC6.fen]: { best: { score: cp(35), pv: ['f1b5', 'a7a6'] } },
  [SCHOLAR.fen]: { best: { score: cp(-30), pv: ['d8e7', 'g1f3'] } },
  [passTurnFen(SCHOLAR.fen)!]: { best: { score: mate(1), pv: ['h5f7'] } },
}

const SOLO_W: Seat = { id: 'solo', color: 'w' }
const SOLO_B: Seat = { id: 'solo', color: 'b' }
const SEAT_A: Seat = { id: 'local-w', color: 'w' }
const SEAT_B: Seat = { id: 'local-b', color: 'b' }

const only = (...features: Array<keyof MentorSettings>): MentorSettings => {
  const settings = { ...PRESETS.off }
  for (const feature of features) settings[feature] = true
  return settings
}

// ---------------------------------------------------------------- harness

let engine: FakeEngine
let factory: ReturnType<typeof vi.fn<(role: string) => Engine>>

beforeEach(() => {
  localStorage.clear()
  resetSeatSettingsStore()
  engine = new FakeEngine(SCRIPT)
  factory = vi.fn(() => engine)
  setEngineFactory(factory)
})

afterEach(() => {
  cleanup()
  setEngineFactory(null)
  vi.useRealTimers()
})

function StrictWrapper({ children }: { children: ReactNode }) {
  return <StrictMode>{children}</StrictMode>
}

function renderMentor(initial: MentorInput, options: { strict?: boolean } = {}) {
  const views: Array<{ viewer: Seat | null; view: MentorView }> = []
  const hook = renderHook(
    (props: MentorInput) => {
      const handle = useMentor(props)
      views.push({ viewer: props.viewer, view: handle.view })
      return handle
    },
    { initialProps: initial, wrapper: options.strict ? StrictWrapper : undefined },
  )
  let props = initial
  return {
    views,
    view: () => hook.result.current.view,
    actions: () => hook.result.current.actions,
    summary: (seat: Seat) => hook.result.current.getSummary(seat),
    set: (patch: Partial<MentorInput>) => {
      props = { ...props, ...patch }
      hook.rerender(props)
    },
    unmount: hook.unmount,
  }
}

/** Lets every pending promise (engine, explainer) settle. */
const flush = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 0)))
/** Same, under fake timers. */
const flushFake = () =>
  act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })

/** Answers every search waiting in the manual engine (after letting new ones start). */
async function releaseAll() {
  await flush()
  await act(async () => {
    for (const call of engine.pending()) call.release()
  })
  await flush()
}

const OFF_VIEW_OF = (settings: MentorSettings) => ({
  settings,
  enabled: false,
  engineStatus: 'idle',
  overlays: {},
  thermometer: null,
  message: null,
  warning: null,
  canHint: false,
  thinking: false,
})

// ---------------------------------------------------------------- tests

describe('useMentor: feature gating', () => {
  it('with "Sem mentor" nothing is computed or shown and no engine is ever created', async () => {
    setSeatSettings('solo', PRESETS.off)
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', selectedSquare: null })
    await flush()
    expect(t.view()).toEqual(OFF_VIEW_OF(PRESETS.off))
    t.set({ selectedSquare: 'f1' })
    let verdict: boolean | undefined
    await act(async () => {
      t.actions().requestHint()
      verdict = await t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    expect(verdict).toBe(true)
    expect(t.view()).toEqual(OFF_VIEW_OF(PRESETS.off))
    expect(factory).not.toHaveBeenCalled()
    expect(engine.calls).toEqual([])
  })

  it('the radar alone shows rings at once, without the engine', async () => {
    const t = renderMentor({ snapshot: RADAR, viewer: SOLO_W, opponent: 'computer', settings: only('radar') })
    expect(t.view().overlays).toEqual({ rings: { c3: 'danger', d5: 'opportunity' } })
    const radar = computeRadar(RADAR.fen, 'w')
    expect(radar.danger.map((d) => d.square)).toEqual(['c3'])
    expect(t.view()).toMatchObject({ enabled: true, engineStatus: 'idle', canHint: false, thermometer: null })
    t.set({ settings: PRESETS.off })
    expect(t.view().overlays).toEqual({})
    await flush()
    expect(factory).not.toHaveBeenCalled()
  })

  it('radar rings only during the viewer’s own turn', () => {
    const t = renderMentor({ snapshot: RADAR, viewer: { id: 'solo', color: 'b' }, opponent: 'computer', settings: only('radar') })
    expect(t.view().overlays).toEqual({})
  })

  it('the narration alone searches only the threat; the turn analysis is skipped', async () => {
    const t = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_B, opponent: 'computer', settings: only('narration') })
    await flush()
    expect(t.view().message?.text).toContain('as Brancas ameaçam dar xeque-mate com a Dama em f7')
    expect(engine.calls.map((c) => c.fen)).toEqual([passTurnFen(SCHOLAR.fen)])
    expect(t.view()).toMatchObject({ thermometer: null, canHint: false, warning: null, overlays: {} })
  })

  it('turning a feature off hides its result at once', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: PRESETS.full, selectedSquare: 'f1' })
    await flush()
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().overlays.halos).toBeDefined()
    expect(t.view().overlays.arrows).toHaveLength(1)
    expect(t.view().message?.text).toMatch(/^Dica:/)
    expect(t.view().thermometer).not.toBeNull()
    t.set({ settings: { ...PRESETS.full, trafficLight: false, hint: false, thermometer: false } })
    expect(t.view().overlays.halos).toBeUndefined()
    expect(t.view().overlays.arrows).toBeUndefined()
    expect(t.view().message).toBeNull()
    expect(t.view().thermometer).toBeNull()
    expect(t.view().canHint).toBe(false)
  })
})

describe('useMentor: traffic light (semáforo)', () => {
  it('shows pending halos, then classifies every move of the selected piece in one full-strength search', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight'), selectedSquare: null })
    await flush()
    expect(engine.calls.map((c) => c.options)).toEqual([expect.objectContaining({ depth: 12, movetimeMs: 800, multiPv: 1 })])
    expect(t.view().thinking).toBe(true)
    t.set({ selectedSquare: 'f1' })
    await flush()
    expect(t.view().overlays.halos).toEqual({ e2: 'pending', d3: 'pending', c4: 'pending', b5: 'pending', a6: 'pending' })
    await releaseAll() // turn analysis, then the piece search starts
    expect(engine.pending()).toHaveLength(1)
    const piece = engine.pending()[0].options
    expect(piece).toMatchObject({ depth: 10, movetimeMs: 700, multiPv: 6 })
    expect([...(piece.searchMoves ?? [])].sort()).toEqual(['f1a6', 'f1b5', 'f1c4', 'f1d3', 'f1e2', 'g1f3'])
    await releaseAll()
    expect(t.view().overlays.halos).toEqual({ c4: 'good', b5: 'good', e2: 'ok', d3: 'ok', a6: 'bad' })
    expect(t.view().thinking).toBe(false)
    // Full strength only: no search ever sets a Skill Level on the analysis engine.
    expect(engine.calls.every((c) => c.options.skillLevel === undefined)).toBe(true)
  })

  it('reuses the cached analysis and keeps at most one piece search running', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight'), selectedSquare: null })
    await releaseAll()
    t.set({ selectedSquare: 'f1' })
    await flush()
    const first = engine.pending()[0]
    t.set({ selectedSquare: 'g1' })
    await flush()
    expect(first.aborted).toBe(true)
    expect(engine.pending().filter((c) => !c.aborted)).toHaveLength(1)
    await releaseAll()
    expect(t.view().overlays.halos).toEqual({ f3: 'good', e2: 'ok', h3: 'ok' })
    t.set({ selectedSquare: null })
    expect(t.view().overlays.halos).toBeUndefined()
    const searches = engine.calls.length
    t.set({ selectedSquare: 'g1' })
    await flush()
    expect(t.view().overlays.halos).toEqual({ f3: 'good', e2: 'ok', h3: 'ok' })
    expect(engine.calls).toHaveLength(searches)
  })

  it('re-selecting a piece keeps its pending halos until the new analysis answers', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight'), selectedSquare: null })
    await releaseAll() // turn analysis
    t.set({ selectedSquare: 'f1' })
    await flush()
    const [first] = engine.pending()
    t.set({ selectedSquare: null })
    t.set({ selectedSquare: 'f1' })
    await flush()
    expect(first.aborted).toBe(true) // its late "nothing" must not wipe the new run's halos
    expect(t.view().overlays.halos).toEqual({ e2: 'pending', d3: 'pending', c4: 'pending', b5: 'pending', a6: 'pending' })
    await releaseAll()
    expect(t.view().overlays.halos).toMatchObject({ a6: 'bad', c4: 'good' })
  })

  it('works through actions.selectPiece too (no selectedSquare input)', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight') })
    await flush()
    await act(async () => t.actions().selectPiece('f1'))
    await flush()
    expect(t.view().overlays.halos).toMatchObject({ a6: 'bad', c4: 'good' })
    await act(async () => t.actions().selectPiece(null))
    expect(t.view().overlays.halos).toBeUndefined()
  })

  it('with only the warnings on, the piece is analysed but no halo is shown', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: 'f1' })
    await flush()
    expect(engine.calls.some((c) => c.options.searchMoves?.includes('f1a6'))).toBe(true)
    expect(t.view().overlays).toEqual({})
  })
})

describe('useMentor: warnings before the mistake', () => {
  async function warnOn(move: MoveInput) {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: 'f1' })
    await flush()
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove(move)
    })
    await flush()
    return { t, verdict }
  }

  it('a red move waits: "Escolher outro lance" cancels it and counts a mistake avoided', async () => {
    const { t, verdict } = await warnOn({ from: 'f1', to: 'a6' })
    expect(t.view().warning).toEqual({
      move: { from: 'f1', to: 'a6' },
      message: {
        text: 'Se o seu Bispo for para a6, o Peão das Pretas captura o Bispo.',
        tone: 'danger',
        terms: [],
        why: 'Em a6, seu Bispo fica atacado pelo Peão das Pretas em b7 e sem nenhuma defesa. O Bispo vale 3 pontos.',
      },
    })
    await act(async () => t.actions().resolveWarning(false))
    await expect(verdict).resolves.toBe(false)
    expect(t.view().warning).toBeNull()
    expect((await t.summary(SOLO_W)).mistakesAvoided).toBe(1)
  })

  it('"Jogar mesmo assim" lets the move go', async () => {
    const { t, verdict } = await warnOn({ from: 'f1', to: 'a6' })
    await act(async () => t.actions().resolveWarning(true))
    await expect(verdict).resolves.toBe(true)
    expect((await t.summary(SOLO_W)).mistakesAvoided).toBe(0)
  })

  it('a green or amber move goes straight through', async () => {
    const { t, verdict } = await warnOn({ from: 'f1', to: 'd3' })
    await expect(verdict).resolves.toBe(true)
    expect(t.view().warning).toBeNull()
  })

  it('waits for an analysis that is still running', async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: null })
    await flushFake()
    let settled = false
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
      void verdict.then(() => (settled = true))
    })
    await act(async () => vi.advanceTimersByTimeAsync(500))
    await act(async () => {
      for (const call of engine.pending()) call.release() // turn analysis
    })
    await flushFake()
    await act(async () => {
      for (const call of engine.pending()) call.release() // the bishop's moves
    })
    await flushFake()
    expect(settled).toBe(false)
    expect(t.view().warning?.message.tone).toBe('danger')
    await act(async () => t.actions().resolveWarning(false))
    await expect(verdict).resolves.toBe(false)
  })

  it(`lets the move go when the analysis is still unknown after ${WARNING_WAIT_MS} ms`, async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: null })
    await flushFake()
    let verdict: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    expect(t.view().thinking).toBe(true)
    await act(async () => vi.advanceTimersByTimeAsync(WARNING_WAIT_MS))
    await expect(verdict).resolves.toBe(true)
    expect(t.view().warning).toBeNull()
  })

  it.each<EngineStatus>(['loading', 'error', 'idle'])(
    'lets the move go at once while the engine is not ready (%s), instead of holding it for nothing',
    async (status) => {
      vi.useFakeTimers()
      engine.manual = true
      engine.statusValue = status
      const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: null })
      await flushFake()
      let verdict: boolean | null = null
      await act(async () => {
        void t.actions().beforeMove({ from: 'f1', to: 'a6' }).then((answer) => (verdict = answer))
      })
      await flushFake()
      // No time has passed: the move was not held for WARNING_WAIT_MS.
      expect(verdict).toBe(true)
      expect(t.view().warning).toBeNull()
    },
  )

  it('a piece analysed before the engine went away still gets its warning', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: 'f1' })
    await flush() // the bishop's moves are analysed (and cached)
    engine.statusValue = 'loading' // e.g. the engine is being loaded again
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    expect(t.view().warning?.move).toEqual({ from: 'f1', to: 'a6' })
    await act(async () => t.actions().resolveWarning(false))
    await expect(verdict).resolves.toBe(false)
  })

  it('only the latest move attempt can open a warning; an older one is not played', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: null })
    await releaseAll() // turn analysis
    let first: Promise<boolean> = Promise.resolve(true)
    let second: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      first = t.actions().beforeMove({ from: 'f1', to: 'a6' }) // red, but replaced...
      second = t.actions().beforeMove({ from: 'f1', to: 'd3' }) // ...by an amber move
    })
    await flush()
    expect(engine.pending()).toHaveLength(1) // both wait for the same search
    await releaseAll()
    await expect(first).resolves.toBe(false)
    await expect(second).resolves.toBe(true)
    expect(t.view().warning).toBeNull()
  })

  it('an attempt that gives up waiting does not cancel the search a newer attempt waits for', async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: null })
    await act(async () => {
      for (const call of engine.pending()) call.release() // turn analysis
    })
    await flushFake()
    let first: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      first = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flushFake()
    const [search] = engine.pending()
    await act(async () => vi.advanceTimersByTimeAsync(WARNING_WAIT_MS - 500))
    let second: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      second = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await act(async () => vi.advanceTimersByTimeAsync(600)) // the first attempt times out
    await expect(first).resolves.toBe(false)
    expect(search.aborted).toBe(false)
    await act(async () => search.release())
    await flushFake()
    expect(t.view().warning?.move).toEqual({ from: 'f1', to: 'a6' })
    await act(async () => t.actions().resolveWarning(false))
    await expect(second).resolves.toBe(false)
  })

  it('with the warnings off, every move goes through without any analysis', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('radar'), selectedSquare: 'f1' })
    let verdict: boolean | undefined
    await act(async () => {
      verdict = await t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    expect(verdict).toBe(true)
    expect(engine.calls).toEqual([])
  })
})

describe('useMentor: hint', () => {
  it('shows the best move as an arrow and explains it, until the next move', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    expect(t.view().canHint).toBe(true)
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().overlays).toEqual({ arrows: [{ from: 'g1', to: 'f3', kind: 'hint' }] })
    expect(t.view().message).toEqual({
      text: 'Dica: leve seu Cavalo para f3 para ameaçar capturar o Peão em e5.',
      tone: 'info',
      terms: [],
      why: 'O Peão em e5 não tem defesa suficiente: você ganharia 1 ponto.',
    })
    await act(async () => t.actions().dismissMessage())
    expect(t.view().message).toBeNull()
    expect(t.view().overlays.arrows).toHaveLength(1)
    t.set({ snapshot: E4E5_NF3 })
    expect(t.view().overlays).toEqual({})
    expect(t.view().canHint).toBe(false) // not the viewer's turn
  })

  it('waits for the turn analysis when it is still running', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    await act(async () => t.actions().requestHint())
    expect(t.view().message).toBeNull()
    expect(t.view().thinking).toBe(true)
    await releaseAll()
    expect(t.view().overlays.arrows).toEqual([{ from: 'g1', to: 'f3', kind: 'hint' }])
    expect(engine.calls).toHaveLength(1) // the hint reused the turn analysis
  })

  it('says the mate the hinted move threatens (chess.js, no extra search)', async () => {
    const t = renderMentor({ snapshot: BEFORE_BC4, viewer: SOLO_W, opponent: 'computer', opponentName: 'Calmo', settings: only('hint') })
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().overlays.arrows).toEqual([{ from: 'f1', to: 'c4', kind: 'hint' }])
    expect(t.view().message).toMatchObject({
      text: 'Dica: leve seu Bispo para c4 para ameaçar dar xeque-mate com a Dama em f7.',
      why: 'Se você pudesse jogar de novo depois desse lance, a Dama capturaria o Peão em f7 e daria xeque-mate.',
      terms: ['xeque-mate'],
    })
    expect(engine.calls).toHaveLength(1)
  })

  it('does not exist when the hint is off', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('thermometer') })
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().canHint).toBe(false)
    expect(t.view().message).toBeNull()
    expect(t.view().overlays.arrows).toBeUndefined()
  })
})

describe('useMentor: thermometer', () => {
  it('shows White’s share of the bar from the viewer’s best score', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('thermometer') })
    expect(t.view().thermometer).toBeNull() // unknown yet
    await flush()
    expect(t.view().thermometer).toBeCloseTo(whiteBarFraction(cp(40)))
    // Black viewer: -30 for Black is +30 for White.
    const b = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_B, opponent: 'computer', settings: only('thermometer') })
    await flush()
    expect(b.view().thermometer).toBeCloseTo(whiteBarFraction(cp(30)))
  })

  it('keeps the last value while the computer thinks and shows the result at the end', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('thermometer') })
    await flush()
    t.set({ snapshot: E4E5_NF3 })
    expect(t.view().thermometer).toBeCloseTo(whiteBarFraction(cp(40)))
    t.set({ snapshot: FOOLS_MATE })
    expect(t.view().thermometer).toBe(0)
  })

  it('is null when off', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    await flush()
    expect(t.view().thermometer).toBeNull()
  })
})

describe('useMentor: narration', () => {
  it('tells the opponent’s move and the threat found with a null move', async () => {
    const t = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_B, opponent: 'computer', settings: PRESETS.full })
    await flush()
    expect(t.view().message).toEqual({
      text: 'As Brancas jogaram a Dama para h5. Cuidado: as Brancas ameaçam dar xeque-mate com a Dama em f7.',
      tone: 'danger',
      terms: ['xeque-mate'],
      why: 'Se as Brancas pudessem jogar de novo agora, a Dama capturaria seu Peão em f7 e daria xeque-mate.',
    })
    // The threat search ran first, before the turn analysis.
    expect(engine.calls.map((c) => c.fen)).toEqual([passTurnFen(SCHOLAR.fen), SCHOLAR.fen])
    expect(engine.calls[0].options).toMatchObject({ depth: 8, multiPv: 1 })
  })

  it('speaks without the threat when the engine is too slow', async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('narration') })
    await flushFake()
    expect(t.view().message).toBeNull()
    await act(async () => vi.advanceTimersByTimeAsync(NARRATION_WAIT_MS))
    expect(t.view().message?.text).toBe('As Pretas jogaram o Peão para e5, disputando o centro.')
    expect(engine.calls[0].aborted).toBe(true) // the slow search was stopped
  })

  it('a slow engine still leaves the checkmate in one, which chess.js sees at once', async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_B, opponent: 'computer', settings: only('narration') })
    await flushFake()
    await act(async () => vi.advanceTimersByTimeAsync(NARRATION_WAIT_MS))
    expect(t.view().message?.text).toBe('As Brancas jogaram a Dama para h5. Cuidado: as Brancas ameaçam dar xeque-mate com a Dama em f7.')
  })

  it('names the computer by its personality, with singular verbs', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', opponentName: 'Calmo', settings: only('narration') })
    await flush()
    expect(t.view().message?.text).toBe('O Calmo jogou o Peão para e5, disputando o centro.')
    const w = renderMentor({
      snapshot: E4E5,
      viewer: SOLO_W,
      opponent: 'computer',
      opponentName: 'Calmo',
      settings: only('warnings'),
      selectedSquare: 'f1',
    })
    await flush()
    await act(async () => {
      void w.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    expect(w.view().warning?.message.text).toBe('Se o seu Bispo for para a6, o Peão do Calmo captura o Bispo.')
  })

  it('tells the viewer’s own move against the computer, never in hot-seat', async () => {
    const solo = renderMentor({ snapshot: AFTER_E4, viewer: SOLO_W, opponent: 'computer', settings: only('narration') })
    await flush()
    expect(solo.view().message?.text).toBe('Seu Peão em e4 disputa o centro (e4 e d5).')
    expect(engine.calls.map((c) => c.fen)).toEqual([passTurnFen(AFTER_E4.fen)]) // the mate it threatens: none
    const friend = renderMentor({ snapshot: AFTER_E4, viewer: SEAT_A, opponent: 'friend', settings: only('narration') })
    await flush()
    expect(friend.view().message).toBeNull()
    expect(engine.calls).toHaveLength(1)
  })

  it('tells the mate the viewer’s own move threatens', async () => {
    const t = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_W, opponent: 'computer', settings: only('narration') })
    await flush()
    expect(t.view().message).toMatchObject({
      text: 'Você jogou a Dama para h5. Agora você ameaça dar xeque-mate com a Dama em f7.',
      tone: 'praise',
      terms: ['xeque-mate'],
    })
    expect(engine.calls.map((c) => c.fen)).toEqual([passTurnFen(SCHOLAR.fen)])
  })

  it('no praise for the viewer’s own move when its mentor judged it red before it was played', async () => {
    const t = renderMentor({
      snapshot: E4E5,
      viewer: SOLO_W,
      opponent: 'computer',
      settings: only('trafficLight', 'narration'),
      selectedSquare: 'd1',
    })
    await flush()
    expect(t.view().overlays.halos).toMatchObject({ h5: 'bad' })
    const searches = engine.calls.length
    t.set({ snapshot: E4E5_QH5, selectedSquare: null })
    await flush()
    // Without the light it would be "Agora você ameaça capturar o Peão em e5" (praise).
    expect(t.view().message).toMatchObject({
      text: 'Você jogou a Dama para h5. Atenção: segundo o motor, havia lances bem melhores nesta posição.',
      tone: 'warning',
      why: 'Segundo o motor, esse lance deixa sua posição cerca de 2,9 pontos pior do que o melhor lance.',
    })
    // The piece's line came from its analysis: only the threat search was new.
    expect(engine.calls.slice(searches).map((c) => c.fen)).toEqual([passTurnFen(E4E5_QH5.fen)])
  })

  it('says nothing and searches nothing when off', async () => {
    const t = renderMentor({ snapshot: SCHOLAR, viewer: SOLO_B, opponent: 'computer', settings: only('thermometer') })
    await flush()
    expect(t.view().message).toBeNull()
    expect(engine.calls.map((c) => c.fen)).toEqual([SCHOLAR.fen])
  })

  it('a hint asked meanwhile is not replaced by a slower narration', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('narration', 'hint') })
    await flush()
    const [threat, turn] = engine.pending()
    await act(async () => turn.release())
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().message?.text).toMatch(/^Dica:/)
    await act(async () => threat.release())
    await flush()
    expect(t.view().message?.text).toMatch(/^Dica:/)
  })
})

describe('useMentor: the narration of the viewer’s own move against the computer', () => {
  /** The viewer plays 1.e4 and its narration shows; returns that message. */
  async function ownMove(settings: MentorSettings) {
    vi.useFakeTimers()
    const t = renderMentor({ snapshot: AFTER_E4, viewer: SOLO_W, opponent: 'computer', settings })
    await flushFake()
    const mine = t.view().message
    expect(mine?.text).toBe('Seu Peão em e4 disputa o centro (e4 e d5).')
    return { t, mine }
  }
  const REPLY = 'As Pretas jogaram o Peão para e5, disputando o centro.'

  it(`stays at least ${OWN_NARRATION_HOLD_MS} ms when the computer answers at once, without blinking`, async () => {
    const { t, mine } = await ownMove(only('narration'))
    await act(async () => vi.advanceTimersByTimeAsync(700)) // the Calmo answers after 700 ms
    const from = t.views.length
    t.set({ snapshot: E4E5 })
    await flushFake()
    // The reply's narration is ready but waits: every render since the reply still shows mine.
    expect(t.views.length).toBeGreaterThan(from)
    expect(t.views.slice(from).every(({ view }) => view.message === mine)).toBe(true)
    await act(async () => vi.advanceTimersByTimeAsync(OWN_NARRATION_HOLD_MS - 700 - 10))
    expect(t.view().message).toBe(mine)
    await act(async () => vi.advanceTimersByTimeAsync(10))
    expect(t.view().message?.text).toBe(REPLY)
  })

  it('a reply that comes once it was read replaces it at once', async () => {
    const { t } = await ownMove(only('narration'))
    await act(async () => vi.advanceTimersByTimeAsync(OWN_NARRATION_HOLD_MS))
    t.set({ snapshot: E4E5 })
    await flushFake()
    expect(t.view().message?.text).toBe(REPLY)
  })

  it('a hint asked meanwhile shows at once, and the waiting narration does not replace it', async () => {
    const { t } = await ownMove(only('narration', 'hint'))
    t.set({ snapshot: E4E5 })
    await flushFake()
    await act(async () => t.actions().requestHint())
    await flushFake()
    expect(t.view().message?.text).toMatch(/^Dica:/)
    await act(async () => vi.advanceTimersByTimeAsync(OWN_NARRATION_HOLD_MS))
    expect(t.view().message?.text).toMatch(/^Dica:/)
  })

  it('"Dispensar" ends the wait: the reply’s narration shows', async () => {
    const { t } = await ownMove(only('narration'))
    t.set({ snapshot: E4E5 })
    await flushFake()
    await act(async () => t.actions().dismissMessage())
    expect(t.view().message?.text).toBe(REPLY)
  })

  it('is carried only into the reply to that move: not after "Desfazer", not with the narration off', async () => {
    vi.useFakeTimers()
    const t = renderMentor({ snapshot: E4E5_NF3, viewer: SOLO_W, opponent: 'computer', settings: only('narration') })
    await flushFake()
    const mine = t.view().message
    expect(mine?.text).toMatch(/^Bom desenvolvimento/)
    t.set({ snapshot: E4E5 }) // "Desfazer": back to the position before Nf3
    await flushFake()
    expect(t.view().message?.text).toBe(REPLY)
    const off = await ownMove(only('narration'))
    off.t.set({ snapshot: E4E5, settings: only('hint') })
    await flushFake()
    expect(off.t.view().message).toBeNull()
  })
})

describe('useMentor: aborts and late results', () => {
  it('aborts the running analysis when the position changes', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight'), selectedSquare: null })
    await flush()
    const [turn] = engine.pending()
    t.set({ snapshot: E4E5_NF3 })
    await flush()
    expect(turn.aborted).toBe(true)
    expect(t.view().thinking).toBe(false)
  })

  it('drops results that arrive after the position changed', async () => {
    engine.manual = true
    engine.ignoreAbort = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint', 'thermometer') })
    await act(async () => t.actions().requestHint())
    const [oldTurn] = engine.pending()
    t.set({ snapshot: E4E5_NF3_NC6 }) // White to move again, another position
    await flush()
    await act(async () => oldTurn.release()) // the old answer arrives late
    await flush()
    expect(t.view().overlays).toEqual({})
    expect(t.view().message).toBeNull()
    expect(t.view().thermometer).toBeNull()
    await releaseAll() // the new position's own analysis
    expect(t.view().thermometer).toBeCloseTo(whiteBarFraction(cp(35)))
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().overlays.arrows).toEqual([{ from: 'f1', to: 'b5', kind: 'hint' }])
  })

  it('aborts everything on unmount', async () => {
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: PRESETS.full, selectedSquare: 'f1' })
    await flush()
    t.unmount()
    expect(engine.calls.length).toBeGreaterThan(0)
    expect(engine.calls.every((c) => c.aborted)).toBe(true)
  })

  it('works under StrictMode (effects run twice in development)', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: PRESETS.full, selectedSquare: 'f1' }, { strict: true })
    await flush()
    expect(t.view().overlays.halos).toMatchObject({ a6: 'bad' })
    expect(t.view().message?.text).toBe('As Pretas jogaram o Peão para e5, disputando o centro.')
  })

  it('reports the engine status only when an engine feature is on', async () => {
    engine.statusValue = 'loading'
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    expect(t.view().engineStatus).toBe('loading')
    t.set({ settings: only('radar') })
    expect(t.view().engineStatus).toBe('idle')
  })
})

describe('useMentor: private summary', () => {
  it('judges the moves played with only the hint on, so not every analysed move is the best one', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    await flush() // turn analysis: the best move is Nf3
    const searches = engine.calls.length
    t.set({ snapshot: E4E5_BA6 }) // the player played Ba6 instead
    await flush()
    // One short, low-priority search judges the played move, against the best one.
    expect(engine.calls.slice(searches).map((c) => [c.fen, c.options])).toEqual([
      [E4E5.fen, expect.objectContaining({ depth: 10, movetimeMs: 300, multiPv: 2, searchMoves: ['f1a6', 'g1f3'] })],
    ])
    expect(t.view().thinking).toBe(false)
    expect(await t.summary(SOLO_W)).toMatchObject({ movesPlayed: 2, analysedMoves: 1, goodMoves: 0 })
  })

  it('judges at the summary what the game left unjudged (hot-seat: nobody looks after the move)', async () => {
    setSeatSettings('local-w', only('hint'))
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend' })
    await flush()
    t.set({ snapshot: E4E5_BA6, viewer: null }) // the curtain: nothing runs for A now
    await flush()
    const searches = engine.calls.length
    expect(await t.summary(SEAT_A)).toMatchObject({ analysedMoves: 1, goodMoves: 0 })
    expect(engine.calls).toHaveLength(searches + 1)
    expect(await t.summary(SEAT_B)).toMatchObject({ analysedMoves: 0 }) // B's own records: none
    expect(engine.calls).toHaveLength(searches + 1)
  })

  it(`the summary waits at most ${SUMMARY_WAIT_MS} ms for those searches`, async () => {
    vi.useFakeTimers()
    engine.manual = true
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint') })
    await flushFake()
    await act(async () => {
      for (const call of engine.pending()) call.release() // turn analysis
    })
    await flushFake()
    t.set({ snapshot: E4E5_BA6, viewer: null })
    await flushFake()
    let done = false
    const summary = t.summary(SOLO_W).then((s) => {
      done = true
      return s
    })
    await flushFake()
    expect(done).toBe(false)
    await act(async () => vi.advanceTimersByTimeAsync(SUMMARY_WAIT_MS))
    expect(await summary).toMatchObject({ analysedMoves: 0 })
    expect(engine.calls[engine.calls.length - 1].aborted).toBe(true)
  })

  it('a new game that reaches positions analysed before counts them again (cached analyses)', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('hint'), gameId: 1 })
    await flush()
    t.set({ snapshot: E4E5_NF3 })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ analysedMoves: 1, goodMoves: 1 })
    const searches = engine.calls.length
    // "Jogar de novo", and the same moves again: every analysis comes from the cache.
    t.set({ gameId: 2, snapshot: snapshotAfter(['e4', 'e5']) })
    await flush()
    t.set({ snapshot: snapshotAfter(['e4', 'e5', 'Nf3']) })
    await flush()
    expect(engine.calls).toHaveLength(searches)
    expect(await t.summary(SOLO_W)).toMatchObject({ analysedMoves: 1, goodMoves: 1 })
    // A new game in the very same position: what the context knows is recorded again.
    const same = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('trafficLight'), selectedSquare: 'f1', gameId: 1 })
    await flush()
    same.set({ gameId: 2 })
    await flush()
    same.set({ snapshot: E4E5_BA6, selectedSquare: null })
    await flush()
    expect(await same.summary(SOLO_W)).toMatchObject({ analysedMoves: 1, goodMoves: 0 })
  })
})

describe('useMentor: which helps the summary may talk about', () => {
  it('"Mentor discreto": the moves are judged, but the warnings, which were off, are never mentioned', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: PRESETS.discreet })
    await flush()
    t.set({ snapshot: E4E5_BA6 })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ analysisUsed: true, warningsUsed: false, warningsKept: 0, analysedMoves: 1 })
  })

  it('helps that never analyse the turn (radar, narration) leave no counts, and say so', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('radar', 'narration') })
    await flush()
    t.set({ snapshot: E4E5_BA6 })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ analysisUsed: false, warningsUsed: false, analysedMoves: 0, movesPlayed: 2 })
  })

  it('counts a warning played anyway only while that move stands, and forgets every help at a new game', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: only('warnings'), selectedSquare: 'f1', gameId: 1 })
    await flush()
    let verdict: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    await act(async () => t.actions().resolveWarning(true)) // "Jogar mesmo assim"
    await expect(verdict).resolves.toBe(true)
    t.set({ snapshot: E4E5_BA6, selectedSquare: null })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ warningsUsed: true, warningsKept: 1, mistakesAvoided: 0 })
    // "Desfazer": that move no longer belongs to the game.
    t.set({ snapshot: E4E5 })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ warningsUsed: true, warningsKept: 0 })
    // A new game played without warnings: none of the last game's helps is remembered.
    t.set({ gameId: 2, settings: PRESETS.off, snapshot: snapshotAfter([]) })
    await flush()
    t.set({ snapshot: AFTER_E4 })
    await flush()
    expect(await t.summary(SOLO_W)).toMatchObject({ warningsUsed: false, analysisUsed: false, warningsKept: 0 })
  })

  it('hot-seat: each seat records only its own helps', async () => {
    setSeatSettings('local-w', PRESETS.full)
    setSeatSettings('local-b', PRESETS.off)
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend' })
    await flush()
    t.set({ snapshot: E4E5_NF3, viewer: SEAT_B })
    await flush()
    t.set({ snapshot: E4E5_NF3_NC6, viewer: null })
    await flush()
    expect(await t.summary(SEAT_A)).toMatchObject({ warningsUsed: true, analysisUsed: true })
    expect(await t.summary(SEAT_B)).toMatchObject({ warningsUsed: false, analysisUsed: false, analysedMoves: 0 })
  })
})

describe('useMentor: privacy between players', () => {
  function everythingOf(view: MentorView) {
    return {
      halos: view.overlays.halos,
      arrows: view.overlays.arrows,
      message: view.message,
      warning: view.warning,
      thermometer: view.thermometer,
    }
  }

  it('nothing of seat A ever reaches seat B, even results of an analysis interrupted midway', async () => {
    setSeatSettings('local-w', PRESETS.full)
    setSeatSettings('local-b', PRESETS.off)
    engine.manual = true
    engine.ignoreAbort = true
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend', selectedSquare: null })
    await releaseAll() // A: threat + turn analysis
    t.set({ selectedSquare: 'f1' })
    await releaseAll() // A: the bishop's moves
    await act(async () => t.actions().requestHint())
    await flush()
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    // Seat A sees all of its help...
    expect(t.view().settings).toEqual(PRESETS.full)
    expect(t.view().overlays.halos).toMatchObject({ a6: 'bad' })
    expect(t.view().overlays.arrows).toHaveLength(1)
    expect(t.view().warning).not.toBeNull()
    expect(t.view().thermometer).not.toBeNull()
    await act(async () => t.actions().resolveWarning(false))
    await expect(verdict).resolves.toBe(false)
    // ...then picks the knight (its analysis is still running) and plays Nf3.
    t.set({ selectedSquare: 'g1' })
    await flush()
    expect(engine.pending()).toHaveLength(1)
    const [knight] = engine.pending()
    const views = t.views.length
    t.set({ snapshot: E4E5_NF3, viewer: null, selectedSquare: null }) // the curtain
    await flush()
    expect(knight.aborted).toBe(true)
    await releaseAll() // A's interrupted analysis answers late
    t.set({ viewer: SEAT_B }) // B dismisses the curtain
    await flush()
    expect(t.view()).toEqual(OFF_VIEW_OF(PRESETS.off))
    for (const { view } of t.views.slice(views)) {
      expect(everythingOf(view)).toEqual({ halos: undefined, arrows: undefined, message: null, warning: null, thermometer: null })
      expect(view.settings).toEqual(PRESETS.off)
      expect(view.enabled).toBe(false)
    }
    expect(factory).toHaveBeenCalledTimes(1)
    // Private summaries stay with their seat.
    expect((await t.summary(SEAT_A)).mistakesAvoided).toBe(1)
    expect((await t.summary(SEAT_B)).mistakesAvoided).toBe(0)
  })

  it('switching viewers recomputes from scratch: B only gets what B asked for', async () => {
    setSeatSettings('local-w', PRESETS.full)
    setSeatSettings('local-b', PRESETS.discreet)
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend', selectedSquare: 'f1' })
    await flush()
    await act(async () => t.actions().requestHint())
    await flush()
    expect(t.view().message?.text).toMatch(/^Dica:/)
    t.set({ snapshot: E4E5_BA6, viewer: SEAT_B, selectedSquare: null })
    const firstB = t.views[t.views.length - 1].view
    expect(firstB.settings).toEqual(PRESETS.discreet)
    expect(everythingOf(firstB)).toEqual({ halos: undefined, arrows: undefined, message: null, warning: null, thermometer: null })
    // B's own radar: the a6 bishop can be taken by the b7 pawn.
    expect(firstB.overlays.rings).toEqual({ a6: 'opportunity' })
    expect(firstB.canHint).toBe(true)
    await flush()
    expect(t.view().message).toBeNull() // B has no narration
    expect(t.view().thermometer).toBeNull() // B has no thermometer
  })

  it('MentorView only ever carries the viewer’s own settings', () => {
    setSeatSettings('local-w', PRESETS.full)
    setSeatSettings('local-b', { ...PRESETS.off, thermometer: true })
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend' })
    expect(t.view().settings).toEqual(PRESETS.full)
    t.set({ viewer: null })
    expect(t.view().settings).toEqual(PRESETS.off)
    t.set({ snapshot: E4E5_NF3, viewer: SEAT_B })
    expect(t.view().settings).toEqual({ ...PRESETS.off, thermometer: true })
    for (const { viewer, view } of t.views) {
      const expected = viewer === null ? PRESETS.off : viewer.id === 'local-w' ? PRESETS.full : { ...PRESETS.off, thermometer: true }
      expect(view.settings).toEqual(expected)
    }
  })

  it('never modifies the shared game snapshot', async () => {
    const before = JSON.stringify(E4E5)
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend', settings: PRESETS.full, selectedSquare: 'f1' })
    await flush()
    await act(async () => {
      t.actions().requestHint()
      void t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    await act(async () => t.actions().resolveWarning(false))
    await t.summary(SEAT_A)
    expect(Object.isFrozen(E4E5.history)).toBe(true)
    expect(JSON.stringify(E4E5)).toBe(before)
  })

  it('with "Sem mentor" for both players no engine search ever starts', async () => {
    setSeatSettings('local-w', PRESETS.off)
    setSeatSettings('local-b', PRESETS.off)
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend', selectedSquare: 'f1' })
    await act(async () => {
      t.actions().requestHint()
      await t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    t.set({ snapshot: E4E5_NF3, viewer: SEAT_B, selectedSquare: 'b8' })
    await flush()
    expect(factory).not.toHaveBeenCalled()
    expect(engine.calls).toEqual([])
  })

  it('with `seats`, the engine loads as soon as ANY seat needs it, whoever is looking', async () => {
    setSeatSettings('local-w', PRESETS.off)
    setSeatSettings('local-b', only('hint'))
    const init = vi.spyOn(engine, 'init')
    const seats = [SEAT_A, SEAT_B]
    const t = renderMentor({ snapshot: E4E5, viewer: null, opponent: 'friend', seats })
    await flush()
    // Loaded behind the curtain already: B's "Preparando o mentor…" never depends on A's settings.
    expect(factory).toHaveBeenCalledTimes(1)
    expect(init).toHaveBeenCalledTimes(1)
    t.set({ viewer: SEAT_A })
    await flush()
    expect(t.view()).toEqual(OFF_VIEW_OF(PRESETS.off)) // A sees nothing of it...
    expect(engine.calls).toEqual([]) // ...and nothing is searched for A.
  })

  it('with `seats` all on "Sem mentor", the engine is never created', async () => {
    setSeatSettings('local-w', PRESETS.off)
    setSeatSettings('local-b', PRESETS.off)
    renderMentor({ snapshot: E4E5, viewer: null, opponent: 'friend', seats: [SEAT_A, SEAT_B] })
    await flush()
    expect(factory).not.toHaveBeenCalled()
  })

  it('a warning left open is dropped (and the move not played) when the viewer changes', async () => {
    setSeatSettings('local-w', PRESETS.full)
    const t = renderMentor({ snapshot: E4E5, viewer: SEAT_A, opponent: 'friend', selectedSquare: 'f1' })
    await flush()
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    expect(t.view().warning).not.toBeNull()
    t.set({ viewer: null })
    await flush()
    await expect(verdict).resolves.toBe(false)
    expect(t.view().warning).toBeNull()
    expect((await t.summary(SEAT_A)).mistakesAvoided).toBe(0)
  })

  it('a new game forgets every seat’s private stats', async () => {
    const t = renderMentor({ snapshot: E4E5, viewer: SOLO_W, opponent: 'computer', settings: PRESETS.full, selectedSquare: 'f1', gameId: 1 })
    await flush()
    let verdict: Promise<boolean> = Promise.resolve(true)
    await act(async () => {
      verdict = t.actions().beforeMove({ from: 'f1', to: 'a6' })
    })
    await flush()
    await act(async () => t.actions().resolveWarning(false))
    await verdict
    expect((await t.summary(SOLO_W)).mistakesAvoided).toBe(1)
    t.set({ gameId: 2 })
    await flush()
    expect((await t.summary(SOLO_W)).mistakesAvoided).toBe(0)
  })
})
