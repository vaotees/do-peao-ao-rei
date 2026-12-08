import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOAD_FIRST_SIGN_MS, LOAD_HANDSHAKE_MS, LOAD_LIMIT_MS, LOAD_STALL_MS, UciEngine } from './UciEngine'
import { isAbortError, type UciTransport } from './types'

/** Scripted fake engine: answers uci/isready, and "go" after a short delay unless stopped. */
class FakeTransport implements UciTransport {
  sent: string[] = []
  private onLine: (line: string) => void = () => {}
  private pendingGo: ReturnType<typeof setTimeout> | null = null
  private readonly goDelayMs: number

  constructor(goDelayMs = 30) {
    this.goDelayMs = goDelayMs
  }

  start(onLine: (line: string) => void, _onError?: (error: Error) => void): void {
    this.onLine = onLine
  }

  send(command: string): void {
    this.sent.push(command)
    const emit = (line: string) => queueMicrotask(() => this.onLine(line))
    if (command === 'uci') {
      emit('id name Fake')
      emit('uciok')
    } else if (command === 'isready') emit('readyok')
    else if (command.startsWith('go')) {
      const moves = command.includes('searchmoves') ? command.split('searchmoves ')[1].split(' ') : ['e2e4']
      this.pendingGo = setTimeout(() => {
        this.pendingGo = null
        moves.forEach((move, i) => {
          this.onLine(`info depth 5 seldepth 6 multipv ${i + 1} score cp ${100 - i * 150} nodes 10 pv ${move} e7e5`)
        })
        this.onLine(`bestmove ${moves[0]} ponder e7e5`)
      }, this.goDelayMs)
    } else if (command === 'stop' && this.pendingGo) {
      clearTimeout(this.pendingGo)
      this.pendingGo = null
      emit('bestmove e2e4')
    }
  }

  terminate(): void {}
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('UciEngine', () => {
  it('initialises with uci/isready and reports status', async () => {
    const transport = new FakeTransport()
    const engine = new UciEngine('test', () => transport)
    const statuses: string[] = []
    engine.subscribeStatus((s) => statuses.push(s))
    await engine.init()
    expect(transport.sent.slice(0, 2)).toEqual(['uci', 'isready'])
    expect(engine.status()).toBe('ready')
    expect(statuses).toEqual(['loading', 'ready'])
  })

  it("runs a search and returns the engine's lines in its own order", async () => {
    const transport = new FakeTransport()
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { depth: 5, multiPv: 2, searchMoves: ['g1f3', 'g1h3'] })
    expect(result.bestMove).toBe('g1f3')
    expect(result.lines.map((l) => l.pv[0])).toEqual(['g1f3', 'g1h3'])
    expect(result.lines.map((l) => l.rank)).toEqual([1, 2])
    expect(transport.sent).toContain('setoption name MultiPV value 2')
    expect(transport.sent).toContain(`position fen ${START}`)
    expect(transport.sent).toContain('go depth 5 searchmoves g1f3 g1h3')
  })

  it('only sends options when they change and sets the skill level', async () => {
    const transport = new FakeTransport()
    const engine = new UciEngine('test', () => transport)
    await engine.search(START, { depth: 3, skillLevel: 5 })
    await engine.search(START, { depth: 3, skillLevel: 5 })
    expect(transport.sent.filter((c) => c.startsWith('setoption name Skill Level'))).toEqual([
      'setoption name Skill Level value 5',
    ])
  })

  it('aborts a running search with "stop" and keeps working afterwards', async () => {
    const transport = new FakeTransport(500)
    const engine = new UciEngine('test', () => transport)
    const controller = new AbortController()
    const running = engine.search(START, { depth: 20, signal: controller.signal })
    await new Promise((r) => setTimeout(r, 20))
    controller.abort()
    await expect(running).rejects.toSatisfy(isAbortError)
    expect(transport.sent).toContain('stop')
    const fast = new FakeTransport()
    const engine2 = new UciEngine('test2', () => fast)
    await expect(engine2.search(START, { depth: 2 })).resolves.toMatchObject({ bestMove: 'e2e4' })
  })

  it('rejects queued searches on cancelAll and runs later ones', async () => {
    const transport = new FakeTransport(50)
    const engine = new UciEngine('test', () => transport)
    const first = engine.search(START, { depth: 3 })
    const second = engine.search(START, { depth: 3 })
    engine.cancelAll()
    await expect(first).rejects.toSatisfy(isAbortError)
    await expect(second).rejects.toSatisfy(isAbortError)
    await expect(engine.search(START, { depth: 3 })).resolves.toMatchObject({ bestMove: 'e2e4' })
  })

  it('rejects immediately when the signal is already aborted', async () => {
    const engine = new UciEngine('test', () => new FakeTransport())
    const controller = new AbortController()
    controller.abort()
    await expect(engine.search(START, { signal: controller.signal })).rejects.toSatisfy(isAbortError)
  })

  it('fails pending work when the transport errors, then recovers with a fresh transport', async () => {
    let created = 0
    let failNext: ((e: Error) => void) | null = null
    const engine = new UciEngine('test', () => {
      created++
      const t = new FakeTransport(1000)
      const start = t.start.bind(t)
      t.start = (onLine: (line: string) => void, onError?: (error: Error) => void) => {
        start(onLine)
        failNext = onError ?? null
      }
      return t
    })
    const pending = engine.search(START, { depth: 3 })
    await new Promise((r) => setTimeout(r, 20))
    failNext!(new Error('boom'))
    await expect(pending).rejects.toThrow('boom')
    expect(engine.status()).toBe('error')
    const retry = engine.search(START, { depth: 3 })
    await new Promise((r) => setTimeout(r, 20))
    expect(created).toBe(2)
    engine.cancelAll()
    await expect(retry).rejects.toSatisfy(isAbortError)
  })
})

/**
 * A transport driven by the test: every "go" gets the next scripted list of lines at once (then
 * nothing more: the script ends with its own "bestmove", or the test answers later); "uci" and
 * "isready" are answered right away unless `holdHandshake` is set.
 */
class ScriptedTransport implements UciTransport {
  sent: string[] = []
  terminated = false
  holdHandshake = false
  readonly goScripts: string[][]
  private onLine: (line: string) => void = () => {}
  private onError: (error: Error) => void = () => {}
  private onProgress: (fraction: number) => void = () => {}

  constructor(goScripts: string[][] = []) {
    this.goScripts = goScripts
  }

  start(onLine: (line: string) => void, onError: (error: Error) => void, onProgress?: (fraction: number) => void): void {
    this.onLine = onLine
    this.onError = onError
    this.onProgress = onProgress ?? (() => {})
  }

  send(command: string): void {
    this.sent.push(command)
    if (command === 'uci' && !this.holdHandshake) this.later('uciok')
    else if (command === 'isready' && (!this.holdHandshake || this.sent.includes('uciok-sent'))) this.later('readyok')
    else if (command.startsWith('go')) {
      const script = this.goScripts.shift() ?? []
      for (const line of script) this.onLine(line)
    }
  }

  terminate(): void {
    this.terminated = true
  }

  /** The engine finished loading: it answers the handshake it was sent. */
  finishLoading(): void {
    this.sent.push('uciok-sent')
    this.onLine('id name Scripted')
    this.onLine('uciok')
  }

  emit(line: string): void {
    this.onLine(line)
  }

  progress(fraction: number): void {
    this.onProgress(fraction)
  }

  error(error: Error): void {
    this.onError(error)
  }

  private later(line: string): void {
    queueMicrotask(() => this.onLine(line))
  }
}

const info = (depth: number, multipv: number, score: string, pv: string) =>
  `info depth ${depth} seldepth ${depth + 2} multipv ${multipv} score ${score} nodes 100 nps 1000 time 10 pv ${pv}`

describe('UciEngine search lines', () => {
  it('keeps only the final line, not a shallower one with a better score (MultiPV 1)', async () => {
    const transport = new ScriptedTransport([
      [info(1, 1, 'cp 50', 'a2a3'), info(2, 1, 'cp 20', 'e2e4 e7e5'), 'bestmove e2e4 ponder e7e5'],
    ])
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { depth: 2 })
    expect(result.bestMove).toBe('e2e4')
    expect(result.lines).toEqual([
      { rank: 1, depth: 2, score: { kind: 'cp', value: 20 }, exact: true, pv: ['e2e4', 'e7e5'] },
    ])
    expect(result.depth).toBe(2)
  })

  it('drops a move that left the MultiPV set at a later depth', async () => {
    const transport = new ScriptedTransport([
      [
        info(1, 1, 'cp 50', 'a2a3'),
        info(1, 2, 'cp 40', 'e2e4'),
        info(2, 1, 'cp 30', 'e2e4 e7e5'),
        info(2, 2, 'cp 25', 'd2d4 d7d5'),
        'bestmove e2e4',
      ],
    ])
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { depth: 2, multiPv: 2 })
    expect(result.lines.map((line) => [line.rank, line.pv[0], line.depth])).toEqual([
      [1, 'e2e4', 2],
      [2, 'd2d4', 2],
    ])
  })

  it("keeps the engine's order when a search stops in the middle of an iteration", async () => {
    // Slot 1 was searched one depth deeper (only a bound) than slot 2 when the time ran out:
    // the engine still plays slot 1's move, although slot 2 shows the higher score.
    const transport = new ScriptedTransport([
      [
        info(6, 1, 'cp 55', 'c1g5 h7h6'),
        info(6, 2, 'cp 50', 'c1e3 e7e5'),
        info(7, 1, 'cp 45 upperbound', 'c1e3 e7e5'),
        info(6, 2, 'cp 55', 'c1g5 h7h6'),
        'bestmove c1e3 ponder e7e5',
      ],
    ])
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { movetimeMs: 100, multiPv: 2 })
    expect(result.lines[0].pv[0]).toBe(result.bestMove)
    expect(result.lines.map((line) => [line.pv[0], line.depth, line.exact])).toEqual([
      ['c1e3', 7, false],
      ['c1g5', 6, true],
    ])
    expect(result.depth).toBe(7)
  })

  it('never lets a bound replace an exact line of the same depth in a slot', async () => {
    const transport = new ScriptedTransport([
      [info(5, 1, 'cp 30', 'e2e4'), info(5, 1, 'cp 80 lowerbound', 'd2d4'), 'bestmove e2e4'],
    ])
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { depth: 5 })
    expect(result.lines.map((line) => [line.pv[0], line.exact])).toEqual([['e2e4', true]])
  })

  it('lists a root move once, keeping its deeper line', async () => {
    const transport = new ScriptedTransport([
      [info(7, 1, 'cp 30', 'e2e4'), info(6, 2, 'cp 35', 'e2e4'), info(6, 3, 'cp 10', 'd2d4'), 'bestmove e2e4'],
    ])
    const engine = new UciEngine('test', () => transport)
    const result = await engine.search(START, { depth: 7, multiPv: 3 })
    expect(result.lines.map((line) => [line.rank, line.pv[0], line.depth])).toEqual([
      [1, 'e2e4', 7],
      [2, 'd2d4', 6],
    ])
  })
})

/** Lets timers and promise callbacks run with fake timers. */
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms)

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('UciEngine loading', () => {
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'visibilityState')
  })

  /** Starts loading and records how init() settles. */
  function startLoading(transport: ScriptedTransport) {
    const engine = new UciEngine('test', () => transport)
    const outcome: { value: 'pending' | 'ready' | Error } = { value: 'pending' }
    engine.init().then(
      () => {
        outcome.value = 'ready'
      },
      (error: Error) => {
        outcome.value = error
      },
    )
    return { engine, outcome }
  }

  it('waits for a slow download that keeps moving, however long it takes', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { engine, outcome } = startLoading(transport)
    const progress: (number | null)[] = []
    engine.subscribeLoadProgress((value) => progress.push(value))
    // 1.85 MB at a crawl: the first bytes after 2 s, then a little more every 12 s for two minutes.
    await tick(2_000)
    transport.progress(0.004)
    for (let step = 1; step <= 10; step++) {
      await tick(12_000)
      transport.progress(step / 10 - 0.004)
    }
    expect(outcome.value).toBe('pending')
    expect(engine.status()).toBe('loading')
    expect(engine.loadProgress()).toBe(0.99)
    transport.progress(1)
    await tick(3_000) // compiling
    transport.finishLoading()
    await tick(0)
    expect(outcome.value).toBe('ready')
    expect(engine.status()).toBe('ready')
    // Whole percents only.
    expect(progress.slice(0, 4)).toEqual([0, 0.09, 0.19, 0.29])
    expect(progress.at(-1)).toBe(1)
  })

  it('gives up when there is no sign of life at all (a missing file, no connection)', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { engine, outcome } = startLoading(transport)
    await tick(LOAD_FIRST_SIGN_MS - 1)
    expect(outcome.value).toBe('pending')
    await tick(1)
    expect(outcome.value).toBeInstanceOf(Error)
    expect(engine.status()).toBe('error')
    expect(transport.terminated).toBe(true)
  })

  it('gives up when the download stops moving', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { engine, outcome } = startLoading(transport)
    await tick(5_000)
    transport.progress(0.3)
    await tick(LOAD_STALL_MS - 1)
    expect(outcome.value).toBe('pending')
    await tick(1)
    expect((outcome.value as Error).message).toBe('O download do motor de xadrez parou.')
    expect(engine.status()).toBe('error')
  })

  it('gives the engine a short while to answer once the download is complete', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { outcome } = startLoading(transport)
    transport.progress(1)
    await tick(LOAD_HANDSHAKE_MS)
    expect((outcome.value as Error).message).toBe('O motor de xadrez não respondeu a tempo.')
  })

  it('gives up after the overall limit, even while bytes trickle in', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { outcome } = startLoading(transport)
    await tick(1_000)
    let fraction = 0.001
    transport.progress(fraction)
    let elapsed = 1_000
    while (outcome.value === 'pending' && fraction < 0.9) {
      await tick(10_000)
      elapsed += 10_000
      fraction += 0.004
      transport.progress(fraction)
    }
    expect((outcome.value as Error).message).toBe('O motor de xadrez demorou demais para carregar.')
    expect(elapsed).toBe(LOAD_LIMIT_MS + 1_000)
  })

  it('fails at once when the transport reports an error, and a later init starts afresh', async () => {
    vi.useFakeTimers()
    let created = 0
    const transports: ScriptedTransport[] = []
    const engine = new UciEngine('test', () => {
      created++
      const transport = new ScriptedTransport()
      transport.holdHandshake = created === 1
      transports.push(transport)
      return transport
    })
    const first = engine.init()
    first.catch(() => {})
    transports[0].error(new Error('HTTP 404'))
    await expect(first).rejects.toThrow('HTTP 404')
    expect(engine.status()).toBe('error')
    await expect(engine.init()).resolves.toBeUndefined()
    expect(created).toBe(2)
    expect(engine.status()).toBe('ready')
  })

  it('ignores whatever a thrown-away transport still says', async () => {
    vi.useFakeTimers()
    const transports: ScriptedTransport[] = []
    const engine = new UciEngine('test', () => {
      const transport = new ScriptedTransport()
      transport.holdHandshake = transports.length === 0
      transports.push(transport)
      return transport
    })
    engine.init().catch(() => {})
    transports[0].error(new Error('boom'))
    await tick(0)
    await engine.init()
    // The old worker's late words change nothing.
    transports[0].error(new Error('late'))
    transports[0].emit('readyok')
    expect(engine.status()).toBe('ready')
  })

  it('does not count the time the page spent in the background', async () => {
    vi.useFakeTimers()
    const transport = new ScriptedTransport()
    transport.holdHandshake = true
    const { engine, outcome } = startLoading(transport)
    transport.progress(0.2)
    setVisibility('hidden') // the phone switched apps: the page and its worker are frozen
    await tick(60_000)
    expect(outcome.value).toBe('pending')
    setVisibility('visible')
    await tick(LOAD_STALL_MS - 1)
    expect(outcome.value).toBe('pending')
    transport.progress(1)
    transport.finishLoading()
    await tick(0)
    expect(outcome.value).toBe('ready')
    expect(engine.status()).toBe('ready')
  })
})

describe('UciEngine deadlines', () => {
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'visibilityState')
  })

  /** A ready engine whose next search never answers by itself. */
  async function readyEngine() {
    const transport = new ScriptedTransport([[info(1, 1, 'cp 10', 'e2e4')]])
    const engine = new UciEngine('test', () => transport)
    await engine.init()
    return { transport, engine }
  }

  it('declares a silent engine broken once a search runs out of time', async () => {
    vi.useFakeTimers()
    const { engine } = await readyEngine()
    const search = engine.search(START, { movetimeMs: 900 })
    search.catch(() => {})
    await tick(900 + 20_000 - 1)
    expect(engine.status()).toBe('ready')
    await tick(1)
    await expect(search).rejects.toThrow('O motor não respondeu a "go" a tempo')
    expect(engine.status()).toBe('error')
  })

  it('keeps waiting when the page was hidden during the search, and takes the late answer', async () => {
    vi.useFakeTimers()
    const { transport, engine } = await readyEngine()
    const search = engine.search(START, { movetimeMs: 900 })
    await tick(300)
    setVisibility('hidden')
    await tick(25_000) // the page sleeps past the deadline
    setVisibility('visible')
    await tick(5_000)
    expect(engine.status()).toBe('ready')
    transport.emit('bestmove e2e4')
    await expect(search).resolves.toMatchObject({ bestMove: 'e2e4' })
    expect(engine.status()).toBe('ready')
  })

  it('also survives a freeze it only notices afterwards ("freeze" event, or a timer that fires late)', async () => {
    vi.useFakeTimers()
    const { transport, engine } = await readyEngine()
    const frozen = engine.search(START, { movetimeMs: 900 })
    await tick(300)
    document.dispatchEvent(new Event('freeze'))
    await tick(25_000)
    expect(engine.status()).toBe('ready')
    transport.emit('bestmove e2e4')
    await expect(frozen).resolves.toMatchObject({ bestMove: 'e2e4' })

    // No event at all (a suspension the browser did not announce): the clock jumps, and the
    // overdue timer finds itself late.
    transport.goScripts.push([info(1, 1, 'cp 10', 'd2d4')])
    const silent = engine.search(START, { movetimeMs: 900 })
    await tick(1_000)
    vi.setSystemTime(Date.now() + 40_000)
    await tick(20_000)
    expect(engine.status()).toBe('ready')
    transport.emit('bestmove d2d4')
    await expect(silent).resolves.toMatchObject({ bestMove: 'd2d4' })
  })
})
