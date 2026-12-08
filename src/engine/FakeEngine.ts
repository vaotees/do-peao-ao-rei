/**
 * Scriptable in-memory Engine for tests (never used by the app). Install it with
 * installFakeEngines() / setEngineFactory(). Loading and searches stay pending until the test
 * answers them, so a test decides exactly when the "engine" is ready and what it replies.
 */
import { setEngineFactory, type EngineRole } from './engineService'
import { AbortError, type Engine, type EngineStatus, type SearchOptions, type SearchResult } from './types'

export interface FakeSearch {
  fen: string
  options: SearchOptions
  /** Answered, failed or aborted. */
  settled: boolean
  aborted: boolean
  /** Answers with this best move (one PV line), or "no legal move" for null. */
  reply(move: string | null): void
  /** Answers with a full result (several lines, real scores). */
  answer(result: Omit<SearchResult, 'fen'>): void
  fail(error?: Error): void
}

/** Answers a search at once (see FakeEngine.responder); null leaves it pending for the test. */
export type FakeResponder = (fen: string, options: SearchOptions) => Omit<SearchResult, 'fen'> | null

interface Deferred {
  promise: Promise<void>
  resolve: () => void
  reject: (error: Error) => void
}

function resultOf(fen: string, options: SearchOptions, move: string | null): SearchResult {
  const depth = options.depth ?? 1
  return {
    fen,
    bestMove: move,
    depth,
    lines: move ? [{ rank: 1, depth, score: { kind: 'cp', value: 0 }, exact: true, pv: [move] }] : [],
  }
}

function deferred(): Deferred {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

export class FakeEngine implements Engine {
  readonly name: string
  /** Every search asked so far, oldest first. */
  readonly searches: FakeSearch[] = []
  initCalls = 0
  newGameCalls = 0
  disposed = false
  /** Loads at once (default) or waits for finishLoading() / failLoading(). */
  autoLoad = true
  /** Searches ignore their AbortSignal: lets tests deliver a stale answer on purpose. */
  ignoreAbort = false
  /**
   * When set, every new search is answered at once with its result (a null result leaves the
   * search pending). Handy for an engine that is asked many things, like the mentor's analysis.
   */
  responder: FakeResponder | null = null
  private currentStatus: EngineStatus = 'idle'
  private readonly listeners = new Set<(status: EngineStatus) => void>()
  private progress: number | null = null
  private readonly progressListeners = new Set<(progress: number | null) => void>()
  private loading: Deferred | null = null

  constructor(name = 'fake') {
    this.name = name
  }

  status(): EngineStatus {
    return this.currentStatus
  }

  subscribeStatus(listener: (status: EngineStatus) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  setStatus(status: EngineStatus): void {
    if (status === this.currentStatus) return
    this.currentStatus = status
    for (const listener of [...this.listeners]) listener(status)
  }

  loadProgress(): number | null {
    return this.progress
  }

  subscribeLoadProgress(listener: (progress: number | null) => void): () => void {
    this.progressListeners.add(listener)
    return () => {
      this.progressListeners.delete(listener)
    }
  }

  /** Reports how much of the download is done (0..1), like a slow connection would. */
  reportProgress(progress: number | null): void {
    if (progress === this.progress) return
    this.progress = progress
    for (const listener of [...this.progressListeners]) listener(progress)
  }

  init(): Promise<void> {
    this.initCalls++
    if (this.disposed) return Promise.reject(new Error('Motor encerrado'))
    if (this.currentStatus === 'ready') return Promise.resolve()
    if (!this.loading) {
      this.loading = deferred()
      this.setStatus('loading')
      if (this.autoLoad) this.finishLoading()
    }
    return this.loading?.promise ?? Promise.resolve()
  }

  /** Completes a pending load (autoLoad = false). */
  finishLoading(): void {
    const loading = this.loading
    if (!loading) return
    this.loading = null
    this.setStatus('ready')
    loading.resolve()
  }

  /** Fails a pending load, like a Worker that could not start: pending searches fail too. */
  failLoading(error: Error = new Error('Não foi possível carregar o motor de xadrez')): void {
    const loading = this.loading
    this.loading = null
    this.setStatus('error')
    loading?.reject(error)
    for (const search of this.pending()) search.fail(error)
  }

  async newGame(): Promise<void> {
    this.newGameCalls++
    this.cancelAll()
    await this.init()
  }

  search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    if (this.disposed) return Promise.reject(new Error('Motor encerrado'))
    // Like UciEngine, a search loads the engine first if needed.
    this.init().catch(() => {})
    return new Promise<SearchResult>((resolve, reject) => {
      const { signal } = options
      const settle = (finish: () => void) => {
        if (search.settled) return
        search.settled = true
        signal?.removeEventListener('abort', onAbort)
        finish()
      }
      const onAbort = () => {
        if (this.ignoreAbort) return
        search.aborted = true
        settle(() => reject(new AbortError()))
      }
      const search: FakeSearch = {
        fen,
        options,
        settled: false,
        aborted: false,
        reply: (move) => settle(() => resolve(resultOf(fen, options, move))),
        answer: (result) => settle(() => resolve({ ...result, fen })),
        fail: (error = new Error('O motor falhou')) => settle(() => reject(error)),
      }
      this.searches.push(search)
      if (signal?.aborted) {
        search.aborted = true
        settle(() => reject(new AbortError()))
        return
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      const answer = this.responder?.(fen, options)
      if (answer) search.answer(answer)
    })
  }

  /** The searches still waiting for an answer, oldest first. */
  pending(): FakeSearch[] {
    return this.searches.filter((search) => !search.settled)
  }

  /** The latest search still waiting for an answer. */
  latestPending(): FakeSearch | undefined {
    return this.pending().at(-1)
  }

  cancelAll(): void {
    for (const search of this.pending()) {
      search.aborted = true
      search.fail(new AbortError())
    }
  }

  dispose(): void {
    this.disposed = true
    for (const search of this.pending()) search.fail(new Error('Motor encerrado'))
    this.listeners.clear()
    this.progressListeners.clear()
  }
}

export interface FakeEngines {
  /** Every engine created so far for a role, oldest first. */
  created: Record<EngineRole, FakeEngine[]>
  /** The latest engine created for a role (the one getEngine returns). */
  latest(role: EngineRole): FakeEngine | undefined
  /** Puts the real Stockfish factory back (call after unmounting). */
  restore(): void
}

/** Makes getEngine() hand out FakeEngines; `configure` runs on each new one. */
export function installFakeEngines(configure?: (engine: FakeEngine, role: EngineRole) => void): FakeEngines {
  const created: Record<EngineRole, FakeEngine[]> = { analysis: [], opponent: [] }
  setEngineFactory((role) => {
    const engine = new FakeEngine(role)
    configure?.(engine, role)
    created[role].push(engine)
    return engine
  })
  return {
    created,
    latest: (role) => created[role].at(-1),
    restore: () => setEngineFactory(null),
  }
}
