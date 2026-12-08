import { describe, expect, it } from 'vitest'
import { PERSONALITIES, chooseComputerMove } from './personalities'
import type { Engine, SearchOptions, SearchResult } from './types'

function fakeEngine(lines: string[], bestMove: string | null = lines[0] ?? null) {
  const calls: SearchOptions[] = []
  const engine: Engine = {
    name: 'fake',
    status: () => 'ready',
    subscribeStatus: () => () => {},
    init: async () => {},
    newGame: async () => {},
    cancelAll: () => {},
    dispose: () => {},
    search: async (fen: string, options: SearchOptions = {}): Promise<SearchResult> => {
      calls.push(options)
      const count = options.multiPv ?? 1
      return {
        fen,
        bestMove,
        depth: options.depth ?? 1,
        lines: lines.slice(0, count).map((move, i) => ({ rank: i + 1, depth: 3, exact: true, score: { kind: 'cp', value: 50 - i * 30 }, pv: [move] })),
      }
    },
  }
  return { engine, calls }
}

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

describe('computer personalities', () => {
  it('uses the configured skill level, depth and time cap', async () => {
    const { engine, calls } = fakeEngine(['e7e5'])
    await chooseComputerMove(engine, FEN, PERSONALITIES.afiado)
    expect(calls[0]).toMatchObject({ skillLevel: 12, depth: 14, movetimeMs: 900, multiPv: 1 })
  })

  it('Equilibrado and Afiado always play the engine move', async () => {
    const { engine } = fakeEngine(['e7e5', 'c7c5'], 'c7c5')
    expect(await chooseComputerMove(engine, FEN, PERSONALITIES.equilibrado, { random: () => 0 })).toBe('c7c5')
  })

  it('Calmo sometimes picks among the 5 best moves', async () => {
    const { engine, calls } = fakeEngine(['e7e5', 'c7c5', 'e7e6', 'd7d5', 'g8f6', 'a7a6'])
    const randoms = [0.1, 0.99] // wander (0.1 < 0.35), then pick the last candidate
    const move = await chooseComputerMove(engine, FEN, PERSONALITIES.calmo, { random: () => randoms.shift() ?? 0 })
    expect(calls[0]).toMatchObject({ skillLevel: 0, multiPv: 5 })
    expect(move).toBe('g8f6')
  })

  it('Calmo plays its engine move when it does not wander', async () => {
    const { engine, calls } = fakeEngine(['e7e5', 'c7c5'], 'c7c5')
    const move = await chooseComputerMove(engine, FEN, PERSONALITIES.calmo, { random: () => 0.9 })
    expect(calls[0].multiPv).toBe(1)
    expect(move).toBe('c7c5')
  })

  it('returns null when there is no legal move', async () => {
    const { engine } = fakeEngine([], null)
    expect(await chooseComputerMove(engine, FEN, PERSONALITIES.equilibrado)).toBeNull()
  })
})
