// @vitest-environment node
/**
 * Integration test against the real Stockfish lite single-threaded build (the same engine the
 * browser runs in a Web Worker), loaded through the stockfish npm package's Node entry.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { UciEngine } from './UciEngine'
import { isAbortError, type UciTransport } from './types'

const require = createRequire(import.meta.url)

function createNodeTransport(): UciTransport {
  let engine: { processCommand(cmd: string): void; terminate?: () => void } | null = null
  return {
    start(onLine) {
      const init = require('stockfish') as (type: string, onMessage: (line: string) => void) => typeof engine
      engine = init('lite-single', (line: string) => onLine(String(line)))
    },
    send(command) {
      engine?.processCommand(command)
    },
    terminate() {
      engine?.terminate?.()
      engine = null
    },
  }
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const engine = new UciEngine('node-stockfish', createNodeTransport)

afterAll(() => engine.dispose())

describe('Stockfish lite (real engine)', () => {
  it('finds a legal best move from the start position', async () => {
    const result = await engine.search(START, { depth: 8 })
    expect(result.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]$/)
    expect(result.lines[0].pv[0]).toBe(result.bestMove)
    expect(result.depth).toBeGreaterThanOrEqual(8)
  }, 30_000)

  it('evaluates only the requested root moves with MultiPV + searchmoves', async () => {
    const result = await engine.search(START, { depth: 8, multiPv: 2, searchMoves: ['g1f3', 'g1h3'] })
    expect(result.lines.map((l) => l.pv[0]).sort()).toEqual(['g1f3', 'g1h3'])
    const [best, worst] = result.lines
    expect(best.pv[0]).toBe('g1f3')
    expect(best.score.kind === 'cp' && worst.score.kind === 'cp' && best.score.value > worst.score.value).toBe(true)
  }, 30_000)

  it('sees a mate in one (Fool’s Mate threat)', async () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'
    const result = await engine.search(fen, { depth: 6 })
    expect(result.bestMove).toBe('d8h4')
    expect(result.lines[0].score).toEqual({ kind: 'mate', moves: 1 })
  }, 30_000)

  it('reports no best move in a checkmated position', async () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'
    const result = await engine.search(fen, { depth: 4 })
    expect(result.bestMove).toBeNull()
  }, 30_000)

  it("puts the engine's own best move first, never a shallower line with a better score", async () => {
    // Positions where a line printed at depth 1 or 2 by another move scores higher than the final
    // line: lines[0] must still be the move the engine plays.
    const positions = [
      'rnbqkbnr/pp4p1/3p4/2p1pP1p/2P5/P4P1N/1P1PP2P/RNBQKB1R w KQkq - 0 7',
      'rnbqkb1r/pp1ppppp/5n2/2p5/8/N1P5/PPQPPPPP/R1B1KBNR b KQkq - 3 3',
      'r1bqkbnr/pppp1ppp/2n5/4p3/8/3P3P/PPP1PPP1/RNBQKBNR w KQkq - 1 3',
      'rnbqkb1r/ppppp1p1/5p2/5n1p/3P4/P1P4P/RP2PPP1/1NBQKBNR b Kkq - 0 5',
    ]
    for (const fen of positions) {
      await engine.newGame()
      const result = await engine.search(fen, { depth: 10 })
      expect(result.lines).toHaveLength(1)
      expect(result.lines[0].pv[0]).toBe(result.bestMove)
      expect(result.lines[0].depth).toBe(10)
    }
  }, 60_000)

  it('returns exactly the MultiPV lines asked for, one per move', async () => {
    await engine.newGame()
    const result = await engine.search(START, { depth: 6, multiPv: 5 })
    const moves = result.lines.map((line) => line.pv[0])
    expect(moves).toHaveLength(5)
    expect(new Set(moves).size).toBe(5)
    expect(result.lines.map((line) => line.rank)).toEqual([1, 2, 3, 4, 5])
    expect(moves[0]).toBe(result.bestMove)
  }, 30_000)

  it('can be aborted and keeps answering afterwards', async () => {
    const controller = new AbortController()
    const long = engine.search(START, { depth: 40, signal: controller.signal })
    setTimeout(() => controller.abort(), 100)
    await expect(long).rejects.toSatisfy(isAbortError)
    const next = await engine.search(START, { depth: 4, skillLevel: 0 })
    expect(next.bestMove).toMatch(/^[a-h][1-8][a-h][1-8]$/)
  }, 30_000)
})

describe('Stockfish browser build', () => {
  it('reports its download progress on a MessagePort (the loading watchdog relies on it)', () => {
    // The same file scripts/copy-stockfish.mjs copies to public/stockfish/stockfish.js.
    const pkgDir = dirname(require.resolve('stockfish/package.json'))
    const binDir = join(pkgDir, 'bin')
    const file = readdirSync(binDir).find((name) => /^stockfish-[\d.]+-lite-single\.js$/.test(name))
    expect(file).toBeDefined()
    const source = readFileSync(join(binDir, file!), 'utf8')
    expect(source).toContain('progressPort')
    expect(source).toContain('percent')
  })
})
