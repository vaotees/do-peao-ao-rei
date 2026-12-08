/**
 * Engine-facing types. The rest of the app talks to chess engines only through the
 * `Engine` interface, so Stockfish can be swapped (e.g. for a fallback engine) freely.
 * Moves are always in UCI long algebraic notation ("e2e4", "e7e8q").
 */

/** Evaluation from the point of view of the side to move. */
export type Score =
  /** Centipawns (100 = one pawn). */
  | { kind: 'cp'; value: number }
  /** Forced mate: > 0 the side to move mates in N; < 0 it gets mated in |N|; 0 it is checkmated. */
  | { kind: 'mate'; moves: number }

export interface PvLine {
  /**
   * Position of this line in the engine's own MultiPV order (1 = the engine's best line). The
   * order is the engine's, not re-sorted by score: when a search stops in the middle of an
   * iteration, a deeper line can carry a lower (or only a bound) score than a shallower one below it.
   */
  rank: number
  depth: number
  score: Score
  /** False when the engine only reported a lower/upper bound for this line. */
  exact: boolean
  /** Principal variation; pv[0] is the root move this line evaluates. */
  pv: string[]
}

export interface SearchResult {
  fen: string
  /**
   * Engine's chosen move, or null when the side to move has no legal move. At full strength it is
   * lines[0]'s move; with a Skill Level below 20 the engine may pick a weaker one on purpose.
   */
  bestMove: string | null
  /**
   * The engine's final MultiPV lines, best first in the engine's own order (see PvLine.rank): one
   * line per root move, at most `multiPv` of them. Lines printed at earlier depths by moves that
   * are no longer in the set are never included.
   */
  lines: PvLine[]
  /** Deepest depth reported. */
  depth: number
}

export interface SearchOptions {
  depth?: number
  movetimeMs?: number
  /** Number of best lines to report (MultiPV). Default 1. */
  multiPv?: number
  /** Restrict the search to these root moves (UCI "searchmoves"). */
  searchMoves?: readonly string[]
  /**
   * Stockfish "Skill Level" 0..20. Only the opponent uses less than 20:
   * analysis (traffic light, hint, thermometer) always runs at full strength.
   */
  skillLevel?: number
  signal?: AbortSignal
}

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface Engine {
  readonly name: string
  status(): EngineStatus
  /** Subscribes to status changes ("Preparando o mentor..." indicator). Returns an unsubscribe function. */
  subscribeStatus(listener: (status: EngineStatus) => void): () => void
  /**
   * How much of the engine's download is done (0..1) while it loads, or null when that is unknown
   * (nothing reported yet, or a transport that downloads nothing). Optional.
   */
  loadProgress?(): number | null
  /** Subscribes to loadProgress() changes. Returns an unsubscribe function. Optional. */
  subscribeLoadProgress?(listener: (progress: number | null) => void): () => void
  /**
   * Loads the engine (idempotent). Resolves once it answered "readyok". Rejects when it cannot
   * load: an error from the transport, or no sign of life for a while (see UciEngine).
   */
  init(): Promise<void>
  /** Tells the engine a new game starts (clears its hash). */
  newGame(): Promise<void>
  /** Queues a search. Searches run one at a time; an aborted search rejects with AbortError. */
  search(fen: string, options?: SearchOptions): Promise<SearchResult>
  /** Aborts every queued and running search. */
  cancelAll(): void
  dispose(): void
}

/** Line-based connection to a UCI engine (a Web Worker in the browser, a module in tests). */
export interface UciTransport {
  send(command: string): void
  /**
   * Starts the engine. `onProgress` (optional) receives how much of the engine's download is done
   * (0..1) while it downloads; the browser's Worker transport reports it, others may never call it.
   */
  start(onLine: (line: string) => void, onError: (error: Error) => void, onProgress?: (fraction: number) => void): void
  terminate(): void
}

export class AbortError extends Error {
  constructor(message = 'Busca cancelada') {
    super(message)
    this.name = 'AbortError'
  }
}

export const isAbortError = (error: unknown): boolean => error instanceof Error && error.name === 'AbortError'
