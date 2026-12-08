/**
 * Generic UCI engine client over a line transport (Web Worker in the browser).
 * - Searches are queued and run one at a time (UCI engines are sequential).
 * - Each search can be aborted (AbortSignal or cancelAll): the engine receives "stop" and the
 *   promise rejects with AbortError once the engine confirmed with "bestmove", so the
 *   protocol never gets out of sync.
 * - Loading has no fixed deadline, because on a slow connection the download alone may take
 *   minutes. It fails only when nothing happens for a while (no download progress and no word
 *   from the engine): LOAD_FIRST_SIGN_MS before the first sign of life, LOAD_STALL_MS while the
 *   download moves, LOAD_HANDSHAKE_MS once it is complete; or after LOAD_LIMIT_MS in all.
 * - No deadline counts the time the page spent suspended in the background (see watchdog.ts):
 *   a phone waking up never finds a healthy engine "timed out".
 * - A transport failure rejects everything and lets the next call start a fresh engine.
 */
import {
  AbortError,
  type Engine,
  type EngineStatus,
  type PvLine,
  type SearchOptions,
  type SearchResult,
  type UciTransport,
} from './types'
import { parseBestMove, parseInfo } from './uci'
import { startWatchdog, type Watchdog } from './watchdog'

interface Job {
  /** Work to run once the engine is free (a search, or "ucinewgame"). */
  run: (job: Job) => Promise<unknown>
  resolve: (value: never) => void
  reject: (error: unknown) => void
  aborted: boolean
  started: boolean
  cleanup: () => void
}

interface Waiter {
  match: (line: string) => boolean
  resolve: (line: string) => void
  reject: (error: Error) => void
}

/** Loading, step by step: what to blame when its watchdog runs out. */
type LoadPhase = 'waiting' | 'downloading' | 'starting'

interface LoadWatch {
  progress: (fraction: number) => void
  line: () => void
  stop: () => void
}

/** No sign of life at all (no download progress, no engine output): a missing file, no connection. */
export const LOAD_FIRST_SIGN_MS = 10_000
/** The download stopped moving. */
export const LOAD_STALL_MS = 15_000
/** Downloaded (or already talking), but the UCI handshake does not finish. */
export const LOAD_HANDSHAKE_MS = 10_000
/** Even a download that keeps trickling in gives up after this. */
export const LOAD_LIMIT_MS = 180_000
/** "isready" once loaded (new game, option changes). */
const READY_TIMEOUT_MS = 30_000
/** A search may take its movetime plus this before the engine counts as stuck. */
const SEARCH_GRACE_MS = 20_000
const DEFAULT_DEPTH = 12

const QUIET_LOAD_ERROR: Record<LoadPhase, string> = {
  waiting: 'O motor de xadrez não começou a carregar.',
  downloading: 'O download do motor de xadrez parou.',
  starting: 'O motor de xadrez não respondeu a tempo.',
}

export class UciEngine implements Engine {
  readonly name: string
  private readonly createTransport: () => UciTransport
  private transport: UciTransport | null = null
  private initPromise: Promise<void> | null = null
  private currentStatus: EngineStatus = 'idle'
  private progress: number | null = null
  private loadWatch: LoadWatch | null = null
  private waiters: Waiter[] = []
  private lineListener: ((line: string) => void) | null = null
  private queue: Job[] = []
  private current: Job | null = null
  private options = { multiPv: 1, skillLevel: 20 }
  private disposed = false
  private statusListeners = new Set<(status: EngineStatus) => void>()
  private progressListeners = new Set<(progress: number | null) => void>()

  constructor(name: string, createTransport: () => UciTransport) {
    this.name = name
    this.createTransport = createTransport
  }

  status(): EngineStatus {
    return this.currentStatus
  }

  subscribeStatus(listener: (status: EngineStatus) => void): () => void {
    this.statusListeners.add(listener)
    return () => {
      this.statusListeners.delete(listener)
    }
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

  private setStatus(status: EngineStatus): void {
    if (this.currentStatus === status) return
    this.currentStatus = status
    for (const listener of this.statusListeners) listener(status)
  }

  /** Whole percents only: the screen shows "45%", so finer steps would only cost renders. */
  private setLoadProgress(value: number | null): void {
    const next = value === null ? null : Math.min(1, Math.max(0, Math.floor(value * 100) / 100))
    if (next === this.progress) return
    this.progress = next
    for (const listener of this.progressListeners) listener(next)
  }

  init(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('Motor encerrado'))
    if (!this.initPromise) {
      this.setStatus('loading')
      const attempt = this.load()
      this.initPromise = attempt
      attempt.catch(() => {
        // Allow a later retry with a fresh transport.
        if (this.initPromise === attempt) this.initPromise = null
      })
    }
    return this.initPromise
  }

  private async load(): Promise<void> {
    const transport = this.createTransport()
    this.transport = transport
    this.options = { multiPv: 1, skillLevel: 20 }
    this.setLoadProgress(null)
    const watch = this.watchLoading()
    try {
      // Callbacks of a transport that was already thrown away are ignored.
      transport.start(
        (line) => {
          if (this.transport === transport) this.handleLine(line)
        },
        (error) => {
          if (this.transport === transport) this.fail(error)
        },
        (fraction) => {
          if (this.transport === transport) this.handleProgress(fraction)
        },
      )
      // No deadline of their own: the loading watchdog decides when the engine is lost.
      await this.request('uci', (line) => line.startsWith('uciok'), null)
      await this.request('isready', (line) => line.startsWith('readyok'), null)
    } catch (error) {
      // Whatever went wrong (e.g. a transport that throws while starting), this engine is
      // unusable: treat it like a transport failure, unless that already happened.
      if (this.transport === transport) this.fail(error instanceof Error ? error : new Error(String(error)))
      throw error
    } finally {
      watch.stop()
    }
    this.setStatus('ready')
  }

  /**
   * Fails the loading when nothing happens for too long. Every download progress report and
   * every engine line counts as a sign of life and starts the quiet period again.
   */
  private watchLoading(): LoadWatch {
    let phase: LoadPhase = 'waiting'
    const fail = (message: string) => this.fail(new Error(message))
    const quiet: Watchdog = startWatchdog(LOAD_FIRST_SIGN_MS, () => fail(QUIET_LOAD_ERROR[phase]))
    const limit: Watchdog = startWatchdog(LOAD_LIMIT_MS, () => fail('O motor de xadrez demorou demais para carregar.'))
    const watch: LoadWatch = {
      progress: (fraction) => {
        if (phase !== 'starting') phase = fraction >= 1 ? 'starting' : 'downloading'
        quiet.restart(phase === 'starting' ? LOAD_HANDSHAKE_MS : LOAD_STALL_MS)
      },
      line: () => {
        phase = 'starting'
        quiet.restart(LOAD_HANDSHAKE_MS)
      },
      stop: () => {
        quiet.stop()
        limit.stop()
        if (this.loadWatch === watch) this.loadWatch = null
      },
    }
    this.loadWatch = watch
    return watch
  }

  newGame(): Promise<void> {
    this.cancelAll()
    return this.enqueue<void>(async () => {
      await this.init()
      this.send('ucinewgame')
      await this.request('isready', (line) => line.startsWith('readyok'), READY_TIMEOUT_MS)
    })
  }

  search(fen: string, options: SearchOptions = {}): Promise<SearchResult> {
    return this.enqueue<SearchResult>((job) => this.execute(job, fen, options), options.signal)
  }

  private enqueue<T>(run: (job: Job) => Promise<T>, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.disposed) {
        reject(new Error('Motor encerrado'))
        return
      }
      if (signal?.aborted) {
        reject(new AbortError())
        return
      }
      const job: Job = {
        run,
        resolve: resolve as (value: never) => void,
        reject,
        aborted: false,
        started: false,
        cleanup: () => {},
      }
      if (signal) {
        const onAbort = () => this.abortJob(job)
        signal.addEventListener('abort', onAbort, { once: true })
        job.cleanup = () => signal.removeEventListener('abort', onAbort)
      }
      this.queue.push(job)
      void this.pump()
    })
  }

  cancelAll(): void {
    for (const job of [...this.queue]) this.abortJob(job)
    if (this.current) this.abortJob(this.current)
  }

  dispose(): void {
    this.disposed = true
    this.cancelAll()
    this.teardown(new Error('Motor encerrado'))
    this.statusListeners.clear()
    this.progressListeners.clear()
  }

  // ---------------------------------------------------------------------------

  private abortJob(job: Job): void {
    if (job.aborted) return
    job.aborted = true
    if (!job.started) {
      this.queue = this.queue.filter((queued) => queued !== job)
      job.cleanup()
      job.reject(new AbortError())
    } else if (this.current === job) {
      // The engine answers "stop" with "bestmove"; execute() then rejects the job.
      this.send('stop')
    }
  }

  private async pump(): Promise<void> {
    if (this.current || this.disposed) return
    const job = this.queue.shift()
    if (!job) return
    this.current = job
    job.started = true
    try {
      const result = await job.run(job)
      if (job.aborted) job.reject(new AbortError())
      else job.resolve(result as never)
    } catch (error) {
      job.reject(error)
    } finally {
      job.cleanup()
      this.current = null
      void this.pump()
    }
  }

  private async execute(job: Job, fen: string, options: SearchOptions): Promise<SearchResult> {
    await this.init()
    if (job.aborted) throw new AbortError()
    const multiPv = Math.max(1, Math.min(256, Math.round(options.multiPv ?? 1)))
    const skillLevel = Math.max(0, Math.min(20, Math.round(options.skillLevel ?? 20)))
    let changed = false
    if (multiPv !== this.options.multiPv) {
      this.send(`setoption name MultiPV value ${multiPv}`)
      this.options.multiPv = multiPv
      changed = true
    }
    if (skillLevel !== this.options.skillLevel) {
      this.send(`setoption name Skill Level value ${skillLevel}`)
      this.options.skillLevel = skillLevel
      changed = true
    }
    if (changed) await this.request('isready', (line) => line.startsWith('readyok'), READY_TIMEOUT_MS)
    if (job.aborted) throw new AbortError()

    const go = ['go']
    if (options.depth) go.push('depth', String(Math.max(1, Math.round(options.depth))))
    if (options.movetimeMs) go.push('movetime', String(Math.max(10, Math.round(options.movetimeMs))))
    if (!options.depth && !options.movetimeMs) go.push('depth', String(DEFAULT_DEPTH))
    if (options.searchMoves?.length) go.push('searchmoves', ...options.searchMoves)

    // The latest print of each MultiPV slot. Stockfish prints every slot again at the end of each
    // iteration and when it stops, so these all come from its final batch: one line per root
    // move, in its own order. (Keeping the latest line of every root move ever printed would mix
    // in lines from earlier, shallower iterations, often with optimistic scores, of moves that
    // dropped out of the set.)
    const slots = new Map<number, PvLine>()
    let maxDepth = 0
    this.lineListener = (line) => {
      const info = parseInfo(line)
      if (!info) return
      maxDepth = Math.max(maxDepth, info.depth)
      const slot = Number.isInteger(info.multipv) && info.multipv >= 1 ? info.multipv : 1
      const previous = slots.get(slot)
      const exact = info.bound === null
      // A bound-only line never replaces an exact line of the same depth.
      if (previous && previous.depth === info.depth && previous.exact && !exact) return
      slots.set(slot, { rank: slot, depth: info.depth, score: info.score, exact, pv: info.pv })
    }

    this.send(`position fen ${fen}`)
    const timeout = (options.movetimeMs ?? 0) + SEARCH_GRACE_MS
    let bestLine: string
    try {
      bestLine = await this.request(go.join(' '), (line) => line.startsWith('bestmove'), timeout)
    } finally {
      this.lineListener = null
    }
    if (job.aborted) throw new AbortError()

    const best = parseBestMove(bestLine)
    return { fen, bestMove: best?.move ?? null, lines: finalLines(slots), depth: maxDepth }
  }

  private send(command: string): void {
    this.transport?.send(command)
  }

  /**
   * Sends a command and resolves with the first line matching `match`. `timeoutMs` null: no
   * deadline of its own (loading has its watchdog instead).
   */
  private request(command: string, match: (line: string) => boolean, timeoutMs: number | null): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      if (!this.transport) {
        // The engine already failed: answer at once instead of waiting for a deadline.
        reject(new Error('O motor de xadrez não está disponível.'))
        return
      }
      let watchdog: Watchdog | null = null
      const waiter: Waiter = {
        match,
        resolve: (line) => {
          watchdog?.stop()
          resolve(line)
        },
        reject: (error) => {
          watchdog?.stop()
          reject(error)
        },
      }
      if (timeoutMs !== null) {
        watchdog = startWatchdog(timeoutMs, () => {
          this.waiters = this.waiters.filter((w) => w !== waiter)
          const error = new Error(`O motor não respondeu a "${command.split(' ')[0]}" a tempo`)
          reject(error)
          this.fail(error)
        })
      }
      this.waiters.push(waiter)
      this.send(command)
    })
  }

  private handleLine(raw: string): void {
    const line = raw.trim()
    if (!line) return
    this.loadWatch?.line()
    this.lineListener?.(line)
    const index = this.waiters.findIndex((w) => w.match(line))
    if (index >= 0) {
      const [waiter] = this.waiters.splice(index, 1)
      waiter.resolve(line)
    }
  }

  private handleProgress(fraction: number): void {
    if (!Number.isFinite(fraction)) return
    this.setLoadProgress(fraction)
    this.loadWatch?.progress(fraction)
  }

  /** Fatal transport error: reject everything and allow a fresh start later. */
  private fail(error: Error): void {
    this.teardown(error)
    if (!this.disposed) this.setStatus('error')
  }

  private teardown(error: Error): void {
    this.loadWatch?.stop()
    const waiters = this.waiters
    this.waiters = []
    for (const waiter of waiters) waiter.reject(error)
    const queued = this.queue
    this.queue = []
    for (const job of queued) {
      job.cleanup()
      job.reject(error)
    }
    this.transport?.terminate()
    this.transport = null
    this.initPromise = null
    this.lineListener = null
  }
}

/**
 * The search's lines in slot order, renumbered from 1. A root move appears once: should two slots
 * ever hold the same move (an incomplete final batch), the deeper print stays.
 */
function finalLines(slots: ReadonlyMap<number, PvLine>): PvLine[] {
  const lines: PvLine[] = []
  const indexOfMove = new Map<string, number>()
  for (const slot of [...slots.keys()].sort((a, b) => a - b)) {
    const line = slots.get(slot)!
    const key = line.pv[0] ?? '(none)'
    const index = indexOfMove.get(key)
    if (index === undefined) {
      indexOfMove.set(key, lines.length)
      lines.push(line)
    } else if (line.depth > lines[index].depth) {
      lines[index] = line
    }
  }
  return lines.map((line, index) => ({ ...line, rank: index + 1 }))
}
