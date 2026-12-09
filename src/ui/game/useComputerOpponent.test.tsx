import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeEngines, type FakeEngine, type FakeEngines } from '../../engine/FakeEngine'
import { PERSONALITIES, type PersonalityId } from '../../engine/personalities'
import { START_FEN } from '../../game/chessGame'
import type { Color, MoveRecord } from '../../game/types'
import { useChessGame } from '../../game/useChessGame'
import { SLOW_LOADING_MS, useComputerOpponent } from './useComputerOpponent'

interface HookProps {
  personality: PersonalityId | null
  color: Color | null
  gameId: number
}

let fakes: FakeEngines
let configureEngine: (engine: FakeEngine) => void = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  configureEngine = () => {}
  fakes = installFakeEngines((engine) => configureEngine(engine))
})

afterEach(() => {
  cleanup()
  fakes.restore()
  vi.useRealTimers()
})

function setup(props: Partial<HookProps> = {}) {
  const onMove = vi.fn<(record: MoveRecord) => void>()
  const hook = renderHook(
    (p: HookProps) => {
      const api = useChessGame()
      const opponent = useComputerOpponent(api, { ...p, onMove })
      return { api, opponent }
    },
    { initialProps: { personality: 'equilibrado', color: 'b', gameId: 0, ...props } as HookProps },
  )
  const current = () => hook.result.current
  return {
    ...hook,
    onMove,
    current,
    engine: () => fakes.latest('opponent')!,
    history: () => current().api.snapshot.history.map((record) => record.san),
    play: (move: string) =>
      act(() => {
        expect(current().api.moveFromNotation(move)).not.toBeNull()
      }),
  }
}

/** Lets timers and promise callbacks run. */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** The computer answers its pending search with `move`, and the reply lands. */
async function computerReplies(t: ReturnType<typeof setup>, move: string) {
  await wait(0)
  t.engine().latestPending()!.reply(move)
  await wait(5000)
}

describe('useComputerOpponent', () => {
  it('replies on its own turn only, never faster than the minimum thinking time', async () => {
    const t = setup({ personality: 'equilibrado', color: 'b' })
    await wait(0)
    // The human (White) starts: no search yet.
    expect(t.engine().searches).toHaveLength(0)
    expect(t.current().opponent.thinking).toBe(false)

    t.play('e4')
    await wait(0)
    expect(t.current().opponent.thinking).toBe(true)
    const search = t.engine().latestPending()!
    expect(search.fen).toBe(t.current().api.snapshot.fen)
    expect(search.options).toMatchObject({ skillLevel: 5, depth: 8, movetimeMs: 400 })

    search.reply('e7e5')
    await wait(PERSONALITIES.equilibrado.minThinkMs - 1)
    expect(t.history()).toEqual(['e4'])
    await wait(1)
    expect(t.history()).toEqual(['e4', 'e5'])
    expect(t.onMove).toHaveBeenCalledWith(expect.objectContaining({ san: 'e5', color: 'b' }))
    expect(t.current().opponent.thinking).toBe(false)

    // The human's turn again: the computer waits.
    await wait(5000)
    expect(t.engine().searches).toHaveLength(1)
  })

  it('opens the game when it plays White', async () => {
    const t = setup({ personality: 'afiado', color: 'w' })
    await wait(0)
    expect(t.current().opponent.thinking).toBe(true)
    const search = t.engine().latestPending()!
    expect(search.fen).toBe(START_FEN)
    expect(search.options).toMatchObject({ skillLevel: 12 })
    search.reply('e2e4')
    await wait(PERSONALITIES.afiado.minThinkMs)
    expect(t.history()).toEqual(['e4'])
  })

  it('starts loading the engine as soon as the game starts, and lets the human move meanwhile', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const t = setup({ color: 'b' })
    await wait(0)
    expect(t.engine().newGameCalls).toBe(1)
    expect(t.engine().initCalls).toBeGreaterThan(0)
    expect(t.current().opponent.status).toBe('loading')
    expect(t.current().opponent.thinking).toBe(false)

    t.play('e4')
    await wait(0)
    expect(t.current().opponent.status).toBe('loading')
    act(() => t.engine().finishLoading())
    expect(t.current().opponent.status).toBe('ready')
    t.engine().latestPending()!.reply('c7c5')
    await wait(PERSONALITIES.equilibrado.minThinkMs)
    expect(t.history()).toEqual(['e4', 'c5'])
  })

  it('stops thinking when the position changes (undo)', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    act(() => {
      t.current().api.undo(1)
    })
    expect(search.aborted).toBe(true)
    await wait(5000)
    expect(t.history()).toEqual([])
    expect(t.engine().searches).toHaveLength(1)
  })

  it('never plays a stale answer, even from an engine that ignores the cancel', async () => {
    configureEngine = (engine) => {
      engine.ignoreAbort = true
    }
    const t = setup()
    t.play('e4')
    await wait(0)
    const stale = t.engine().latestPending()!
    act(() => {
      t.current().api.undo(1)
    })
    t.play('d4')
    await wait(0)
    stale.reply('e7e5')
    await wait(5000)
    expect(t.history()).toEqual(['d4'])
    // The fresh search for the new position still works.
    t.engine().latestPending()!.reply('d7d5')
    await wait(5000)
    expect(t.history()).toEqual(['d4', 'd5'])
  })

  it('checks the live position before playing (a change React has not rendered yet)', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    // The controller moves on without a render: the answer no longer fits the position.
    t.current().api.game.undo(1)
    search.reply('e7e5')
    await wait(5000)
    expect(t.current().api.game.history()).toHaveLength(0)
    expect(t.current().api.game.fen()).toBe(START_FEN)
    expect(t.onMove).not.toHaveBeenCalled()
  })

  it('never plays the answer meant for another game at the same position', async () => {
    // The computer plays White: the old game and the new one both wait for its first move, on
    // the same FEN at the same ply. Only the move list itself tells the two games apart.
    configureEngine = (engine) => {
      engine.ignoreAbort = true
    }
    const t = setup({ personality: 'afiado', color: 'w' })
    await wait(0)
    const stale = t.engine().latestPending()!
    expect(stale.fen).toBe(START_FEN)
    // A new game reaches the controller before React renders it.
    t.current().api.game.reset()
    stale.reply('e2e4')
    await wait(5000)
    expect(t.current().api.game.history()).toHaveLength(0)
    expect(t.onMove).not.toHaveBeenCalled()
  })

  it('aborts on a new game and tells the engine about it', async () => {
    const t = setup()
    await wait(0)
    expect(t.engine().newGameCalls).toBe(1)
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    act(() => t.current().api.reset())
    t.rerender({ personality: 'equilibrado', color: 'b', gameId: 1 })
    await wait(0)
    expect(search.aborted).toBe(true)
    expect(t.engine().newGameCalls).toBe(2)
    await wait(5000)
    expect(t.history()).toEqual([])
  })

  it('aborts when the configuration changes and thinks again with the new personality', async () => {
    const t = setup({ personality: 'equilibrado', color: 'b' })
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    t.rerender({ personality: 'afiado', color: 'b', gameId: 0 })
    await wait(0)
    expect(search.aborted).toBe(true)
    expect(t.engine().latestPending()!.options).toMatchObject({ skillLevel: 12 })
  })

  it('aborts on unmount', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    t.unmount()
    expect(search.aborted).toBe(true)
  })

  it('cancel() stops the current search at once', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    const search = t.engine().latestPending()!
    act(() => t.current().opponent.cancel())
    expect(search.aborted).toBe(true)
    await wait(5000)
    expect(t.history()).toEqual(['e4'])
  })

  it('reports how much of the engine is downloaded while it loads', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const t = setup()
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'loading', progress: null })
    act(() => t.engine().reportProgress(0.42))
    expect(t.current().opponent.progress).toBe(0.42)
    act(() => t.engine().finishLoading())
    expect(t.current().opponent).toMatchObject({ status: 'ready', progress: null })
  })

  it('says when loading is slow, and counts again after a retry', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const t = setup()
    await wait(SLOW_LOADING_MS - 1)
    expect(t.current().opponent.slowLoading).toBe(false)
    await wait(1)
    expect(t.current().opponent.slowLoading).toBe(true)

    act(() => t.engine().failLoading())
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'error', slowLoading: false })
    act(() => t.current().opponent.retry())
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'loading', slowLoading: false })
    await wait(SLOW_LOADING_MS - 1)
    expect(t.current().opponent.slowLoading).toBe(false)
    await wait(1)
    expect(t.current().opponent.slowLoading).toBe(true)
    act(() => t.engine().finishLoading())
    expect(t.current().opponent).toMatchObject({ status: 'ready', slowLoading: false })
  })

  it('is never slow when the engine is already loaded', async () => {
    const t = setup()
    await wait(SLOW_LOADING_MS * 2)
    expect(t.current().opponent).toMatchObject({ status: 'ready', slowLoading: false, progress: null })
  })

  it('shows an error when the engine cannot load, and retries with a fresh engine', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const t = setup()
    t.play('e4')
    await wait(0)
    const first = t.engine()
    expect(t.current().opponent.failure).toBeNull()
    act(() => first.failLoading())
    await wait(0)
    expect(t.current().opponent.status).toBe('error')
    // It never got ready in this game.
    expect(t.current().opponent.failure).toBe('load')
    expect(t.current().opponent.thinking).toBe(false)

    act(() => t.current().opponent.retry())
    await wait(0)
    expect(first.disposed).toBe(true)
    const second = t.engine()
    expect(second).not.toBe(first)
    expect(second.newGameCalls).toBe(1)
    expect(t.current().opponent).toMatchObject({ status: 'loading', failure: null })
    expect(t.current().opponent.thinking).toBe(true)
    act(() => second.finishLoading())
    second.latestPending()!.reply('e7e5')
    await wait(PERSONALITIES.equilibrado.minThinkMs)
    expect(t.current().opponent).toMatchObject({ status: 'ready', failure: null })
    expect(t.history()).toEqual(['e4', 'e5'])
  })

  it('shows an error when a search fails for another reason than a cancel', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    t.engine().latestPending()!.fail(new Error('boom'))
    await wait(0)
    expect(t.current().opponent.status).toBe('error')
    // The engine was ready: the computer stopped, it did not fail to load.
    expect(t.current().opponent.failure).toBe('stopped')
    expect(t.current().opponent.thinking).toBe(false)
  })

  it('shows an error when the engine breaks while the human thinks', async () => {
    const t = setup()
    await wait(0)
    expect(t.current().opponent.status).toBe('ready')
    act(() => t.engine().setStatus('error'))
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'stopped' })
  })

  it('treats an illegal answer like a broken engine', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    t.engine().latestPending()!.reply('e2e4')
    await wait(5000)
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'stopped' })
    expect(t.history()).toEqual(['e4'])
  })

  it('treats a missing answer like a broken engine instead of thinking forever', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    t.engine().latestPending()!.reply(null)
    await wait(5000)
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'stopped' })
    expect(t.current().opponent.thinking).toBe(false)
    expect(t.history()).toEqual(['e4'])
  })

  it('once the computer worked in a game, a later failure is a stop, even if a retry cannot load it', async () => {
    const t = setup()
    t.play('e4')
    await computerReplies(t, 'e7e5')
    t.play('d4')
    await wait(0)
    t.engine().latestPending()!.fail(new Error('boom'))
    await wait(0)
    expect(t.current().opponent.failure).toBe('stopped')

    // The fresh engine of "Tentar de novo" does not load: still the same trouble, mid-game.
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    act(() => t.current().opponent.retry())
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'loading', failure: null })
    act(() => t.engine().failLoading())
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'stopped' })
    expect(t.history()).toEqual(['e4', 'e5', 'd4'])
  })

  it('a computer that only got ready after a retry has stopped when it fails later', async () => {
    configureEngine = (engine) => {
      engine.autoLoad = false
    }
    const t = setup()
    await wait(0)
    act(() => t.engine().failLoading())
    await wait(0)
    expect(t.current().opponent.failure).toBe('load')
    act(() => t.current().opponent.retry())
    await wait(0)
    act(() => t.engine().finishLoading())
    expect(t.current().opponent).toMatchObject({ status: 'ready', failure: null })
    t.play('e4')
    await wait(0)
    t.engine().latestPending()!.reply(null)
    await wait(5000)
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'stopped' })
  })

  it('counts per game: a new game whose computer never gets ready failed to load', async () => {
    const t = setup()
    t.play('e4')
    await computerReplies(t, 'e7e5')
    act(() => t.engine().setStatus('error'))
    expect(t.current().opponent.failure).toBe('stopped')

    // A new game: the engine starts loading again, and this time it never gets ready.
    t.engine().autoLoad = false
    act(() => t.current().api.reset())
    t.rerender({ personality: 'equilibrado', color: 'b', gameId: 1 })
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'loading', failure: null })
    act(() => t.engine().failLoading())
    await wait(0)
    expect(t.current().opponent).toMatchObject({ status: 'error', failure: 'load' })
  })

  it('starts every new game without the previous error', async () => {
    const t = setup()
    t.play('e4')
    await wait(0)
    t.engine().latestPending()!.fail(new Error('boom'))
    await wait(0)
    expect(t.current().opponent.status).toBe('error')
    act(() => t.current().api.reset())
    t.rerender({ personality: 'equilibrado', color: 'b', gameId: 1 })
    await wait(0)
    expect(t.current().opponent.status).toBe('ready')
  })

  it('does nothing at all without a computer (two friends)', async () => {
    const t = setup({ personality: null, color: null })
    t.play('e4')
    await wait(5000)
    expect(fakes.created.opponent).toHaveLength(0)
    expect(t.current().opponent).toMatchObject({ status: 'off', thinking: false })
    expect(t.history()).toEqual(['e4'])
  })

  it('never touches the analysis engine', async () => {
    const t = setup({ color: 'w' })
    await wait(0)
    t.engine().latestPending()!.reply('e2e4')
    await wait(5000)
    expect(fakes.created.analysis).toHaveLength(0)
  })
})
