/**
 * MentorSession: the stateful, framework-agnostic half of the private mentor. useMentor.ts is
 * the React binding and documents the whole pipeline.
 *
 * Privacy by construction:
 * - The session works for ONE context at a time: a seat (the active viewer) looking at one
 *   position. Entering another context (other seat, other position) first aborts every search
 *   and drops every result of the previous one.
 * - Each async step remembers the key of the context it started in and re-checks it before
 *   touching the state, so a late result is simply dropped.
 * - Caches and private records are keyed by seat: what was computed for seat A is never read
 *   while seat B is the viewer.
 * - The shared GameSnapshot is only read, never written.
 */
import { analyzeMove } from '../coach/analyzeMove'
import type { TrafficLight } from '../coach/trafficLight'
import type { Explainer, MentorMessage, MoveFacts } from '../coach/types'
import { getEngine } from '../engine/engineService'
import { toWhitePerspective, whiteBarFraction } from '../engine/score'
import { isAbortError, type Engine } from '../engine/types'
import type { GameSnapshot, MoveInput, MoveRecord, Square } from '../game/types'
import type { BoardArrow, HaloKind } from '../ui/board/types'
import {
  PLAYED_SEARCH,
  analyseMoves,
  analysePiece,
  analyseTurn,
  findThreat,
  halosOf,
  mateInOneThreat,
  mateThreatAfter,
  moveToUci,
  pendingHalos,
  pieceMoves,
  type NarrationThreat,
  type PieceAnalysis,
  type TurnAnalysis,
} from './analysis'
import type { MentorSettings } from './settings'
import {
  buildSummary,
  createSeatStats,
  playedMoveLight,
  playedMovesToJudge,
  recordAvoided,
  recordBestMove,
  recordKept,
  recordLights,
  type SeatStats,
} from './summary'
import type { PendingWarning, PrivateSummary, Seat, SeatId } from './types'

export type OpponentKind = 'computer' | 'friend'
export type MessageSource = 'narration' | 'hint'

/** How long a move waits for its piece's analysis before it is let through (ms). */
export const WARNING_WAIT_MS = 1500
/** How long the narration waits for the threat search before it speaks without it (ms). */
export const NARRATION_WAIT_MS = 1500
/** How long "Ver meu resumo" waits for the played moves still to be judged (ms). */
export const SUMMARY_WAIT_MS = 1500
/**
 * How long the narration of the viewer's own move stays at least, once shown, before the
 * narration of the opponent's reply replaces it (ms). The computer answers fast: without this,
 * the player could not finish reading about their own move.
 */
export const OWN_NARRATION_HOLD_MS = 3000
/** Played moves judged per context in the background (normally just the previous one). */
const JUDGE_PER_CONTEXT = 2
/** Played moves judged at most when a summary is opened (the last ones of the game). */
const SUMMARY_JUDGE_LIMIT = 4
const CACHE_SIZE = 64

export interface MentorContext {
  seat: Seat
  /** Shared game state: read only. */
  snapshot: GameSnapshot
  /** The seat's own settings. */
  settings: MentorSettings
  opponent: OpponentKind
  /** Against the computer: its personality's name ("Calmo"), so the mentor names it. */
  opponentName?: string
  explainer: Explainer
}

export interface SelectionHalos {
  square: Square
  halos: Partial<Record<Square, HaloKind>>
  /** False while the piece's analysis runs (the halos are 'pending'). */
  done: boolean
}

export interface SessionState {
  /** Context every field below belongs to (null: no viewer). See contextKey. */
  key: string | null
  /** Seat of that context. */
  seat: SeatId | null
  /** Start-of-turn analysis of this position. */
  turn: TurnAnalysis | null
  /** Traffic-light halos of the selected piece. */
  selection: SelectionHalos | null
  /**
   * The single message shown (narration or hint) and the feature that produced it. `own`: the
   * narration of the viewer's own move (it may stay a moment into the opponent's reply).
   */
  message: { source: MessageSource; message: MentorMessage; own?: boolean } | null
  hintArrow: BoardArrow | null
  warning: PendingWarning | null
  thinking: boolean
  /** White's share of the bar from this seat's latest analysed position (kept between turns). */
  evaluation: number | null
}

const EMPTY_STATE: SessionState = {
  key: null,
  seat: null,
  turn: null,
  selection: null,
  message: null,
  hintArrow: null,
  warning: null,
  thinking: false,
  evaluation: null,
}

/** Identity of a context: seat, position and the move that led to it. */
export function contextKey(ctx: Pick<MentorContext, 'seat' | 'snapshot'>): string {
  const { seat, snapshot } = ctx
  return `${seat.id}|${seat.color}|${snapshot.fen}|${snapshot.lastMove?.uci ?? '-'}`
}

export const isMyTurn = (ctx: Pick<MentorContext, 'seat' | 'snapshot'>): boolean =>
  ctx.snapshot.result === null && ctx.snapshot.turn === ctx.seat.color

/** Features that need the start-of-turn analysis. */
export const needsTurnAnalysis = (s: MentorSettings): boolean => s.trafficLight || s.warnings || s.hint || s.thermometer

/** Features that use the engine at all (the narration searches the opponent's threat). */
export const usesEngine = (s: MentorSettings): boolean => needsTurnAnalysis(s) || s.narration

/** Who needs a piece's analysis: the selection, or one move attempt waiting for it. */
type Holder = 'selection' | { readonly attempt: number }

interface PieceTask {
  controller: AbortController
  promise: Promise<PieceAnalysis | null>
  holders: Set<Holder>
}

interface PendingAnswer {
  key: string
  fen: string
  uci: string
  resolve: (playAnyway: boolean) => void
}

/** Small LRU map (recently used entries survive). */
class Lru<V> {
  private readonly map = new Map<string, V>()
  private readonly limit: number

  constructor(limit: number) {
    this.limit = limit
  }

  has(key: string): boolean {
    return this.map.has(key)
  }

  get(key: string): V | undefined {
    if (!this.map.has(key)) return undefined
    const value = this.map.get(key) as V
    this.map.delete(key)
    this.map.set(key, value)
    return value
  }

  set(key: string, value: V): void {
    this.map.delete(key)
    this.map.set(key, value)
    if (this.map.size > this.limit) {
      const oldest = this.map.keys().next()
      if (!oldest.done) this.map.delete(oldest.value)
    }
  }
}

/** Resolves with `fallback` when `promise` takes longer than `ms`. */
function raceTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

const positionKey = (ctx: MentorContext) => `${ctx.seat.id}|${ctx.snapshot.fen}`
const pieceKey = (ctx: MentorContext, square: Square) => `${positionKey(ctx)}|${square}`
/** Messages name the opponent: the same facts give another text against another personality. */
const wordsKey = (ctx: MentorContext) => ctx.opponentName ?? ''

export class MentorSession {
  private readonly engineOf: () => Engine
  private readonly listeners = new Set<() => void>()
  private state: SessionState = EMPTY_STATE
  private ctx: MentorContext | null = null
  private key: string | null = null

  // Work of the current context (reset by leave()).
  private selected: Square | null = null
  private analysedSquare: Square | null = null
  /** Identity of the current selection's analysis: an older one that answers late is ignored. */
  private selectionRun: object | null = null
  private narrationStarted = false
  private narrationTask: AbortController | null = null
  private turnTask: { controller: AbortController; promise: Promise<TurnAnalysis | null> } | null = null
  private turnFailed = false
  private readonly pieceTasks = new Map<Square, PieceTask>()
  private hintTask: AbortController | null = null
  /** Background judging of the seat's played moves (see judgePlayed). */
  private judgeTask: { controller: AbortController; promise: Promise<void> } | null = null
  private judgeStarted = false
  private pendingWarning: PendingAnswer | null = null
  /** Move attempts: only the latest one may open a warning. */
  private attempt = 0
  private busy = new Set<object>()
  /** Messages: a newer request always wins over an older one that answers later. */
  private ticket = 0
  private shownTicket = 0
  /** When the narration of the viewer's own move was shown (Date.now()). */
  private ownShownAt = 0
  /** The own narration carried into the opponent's reply holds the next narration until then. */
  private hold: { timer: ReturnType<typeof setTimeout>; carried: NonNullable<SessionState['message']> } | null = null
  /** The opponent's narration, ready but waiting for the hold to end. */
  private held: { source: MessageSource; message: MentorMessage; ticket: number } | null = null

  // Caches and private records, keyed by seat.
  private readonly turns = new Lru<TurnAnalysis>(CACHE_SIZE)
  private readonly pieces = new Lru<PieceAnalysis>(CACHE_SIZE * 2)
  private readonly threats = new Lru<NarrationThreat | null>(CACHE_SIZE)
  private readonly narrations = new Lru<MentorMessage>(CACHE_SIZE)
  private readonly hints = new Lru<{ message: MentorMessage; arrow: BoardArrow }>(CACHE_SIZE)
  private readonly evaluations = new Map<SeatId, number>()
  private readonly stats = new Map<SeatId, SeatStats>()
  /** Facts of public moves (chess.js only, no engine data, no settings). */
  private readonly publicFacts = new Lru<MoveFacts>(256)

  constructor(engineOf: () => Engine = () => getEngine('analysis')) {
    this.engineOf = engineOf
  }

  // ------------------------------------------------------------------ external store

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getState = (): SessionState => this.state

  private setState(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  // ------------------------------------------------------------------ context

  /** Sets the current context (null: nobody is looking). Starts and aborts work as needed. */
  update(next: MentorContext | null): void {
    const key = next ? contextKey(next) : null
    if (key !== this.key) {
      const carried = next ? this.carriedNarration(next) : null
      this.leave()
      this.ctx = next
      this.key = key
      const seat = next?.seat.id ?? null
      this.setState({
        ...EMPTY_STATE,
        key,
        seat,
        evaluation: seat ? (this.evaluations.get(seat) ?? null) : null,
        message: carried,
      })
      if (carried) this.holdFor(carried, this.ownShownAt + OWN_NARRATION_HOLD_MS - Date.now())
    } else {
      this.ctx = next
    }
    if (this.ctx) this.reconcile()
  }

  /**
   * A new game: forgets every seat's private records and evaluations. `nextKey` is the context
   * the new game starts in (contextKey). When it is the current one (a new game in the very same
   * position), what that context already knows (its cached analyses, its helps) is recorded again
   * for the new game. Otherwise the current context belongs to the last game, and the update() to
   * the new one records what that one knows.
   */
  resetGame(nextKey: string | null = this.key): void {
    this.stats.clear()
    this.evaluations.clear()
    if (this.state.evaluation !== null) this.setState({ evaluation: null })
    if (nextKey === this.key) this.recordKnown()
  }

  /** Records the current context's cached analyses in its seat's private records. */
  private recordKnown(): void {
    const ctx = this.ctx
    if (!ctx || !isMyTurn(ctx)) return
    this.noteHelp(ctx)
    const turn = this.turns.get(positionKey(ctx))
    if (turn?.bestMove) recordBestMove(this.statsOf(ctx.seat.id), turn.fen, turn.bestMove)
    const piece = this.analysedSquare ? this.pieces.get(pieceKey(ctx, this.analysedSquare)) : undefined
    if (piece) recordLights(this.statsOf(ctx.seat.id), piece.fen, piece.lights)
  }

  /** Aborts everything that belongs to the current context. */
  private leave(): void {
    this.endHold(false)
    this.narrationTask?.abort()
    this.narrationTask = null
    this.turnTask?.controller.abort()
    this.turnTask = null
    this.turnFailed = false
    for (const task of this.pieceTasks.values()) task.controller.abort()
    this.pieceTasks.clear()
    this.hintTask?.abort()
    this.hintTask = null
    this.stopJudging()
    const pending = this.pendingWarning
    this.pendingWarning = null
    // The player never confirmed the risky move: it is not played.
    pending?.resolve(false)
    this.busy = new Set()
    this.selected = null
    this.analysedSquare = null
    this.selectionRun = null
    this.narrationStarted = false
  }

  /** Starts what the current settings need and stops what they no longer need. */
  private reconcile(): void {
    const ctx = this.ctx
    if (!ctx) return
    const s = ctx.settings
    const myTurn = isMyTurn(ctx)
    if (myTurn) this.noteHelp(ctx)
    // Narration first: its threat search must reach the engine before the turn analysis.
    if (s.narration) this.startNarration()
    else this.stopNarration()
    if (myTurn && needsTurnAnalysis(s)) void this.ensureTurn()
    else this.stopTurn()
    this.syncSelection()
    if (!(myTurn && s.hint)) this.stopHint()
    if (!(myTurn && s.warnings)) this.settleWarning(true)
    // Last, at low priority: the seat's own played moves, for its private summary.
    if (needsTurnAnalysis(s)) this.judgePlayed()
    else this.stopJudging()
  }

  /**
   * Notes in the seat's private records which helps it uses at its turn, so its summary talks
   * only about those (a help that was off never shows up there, not even as a zero).
   */
  private noteHelp(ctx: MentorContext): void {
    const s = ctx.settings
    if (!s.warnings && !needsTurnAnalysis(s)) return
    const stats = this.statsOf(ctx.seat.id)
    if (s.warnings) stats.warningsOn = true
    if (needsTurnAnalysis(s)) stats.analysisOn = true
  }

  private stale(key: string, controller: AbortController): boolean {
    return controller.signal.aborted || this.key !== key
  }

  private statsOf(seat: SeatId): SeatStats {
    let stats = this.stats.get(seat)
    if (!stats) {
      stats = createSeatStats()
      this.stats.set(seat, stats)
    }
    return stats
  }

  /** Marks some work in progress for the current context; call the result when it ends. */
  private busyStart(): () => void {
    const token = {}
    const busy = this.busy
    busy.add(token)
    this.syncThinking()
    return () => {
      if (busy.delete(token) && busy === this.busy) this.syncThinking()
    }
  }

  private syncThinking(): void {
    const thinking = this.busy.size > 0
    if (thinking !== this.state.thinking) this.setState({ thinking })
  }

  private moveFacts(fenBefore: string, uci: string): MoveFacts {
    const cacheKey = `${fenBefore}|${uci}`
    let facts = this.publicFacts.get(cacheKey)
    if (!facts) {
      facts = analyzeMove(fenBefore, uci)
      this.publicFacts.set(cacheKey, facts)
    }
    return facts
  }

  // ------------------------------------------------------------------ messages

  private showMessage(
    source: MessageSource,
    message: MentorMessage,
    ticket: number,
    options: { arrow?: BoardArrow; own?: boolean } = {},
  ): void {
    if (ticket < this.shownTicket) return
    // The opponent's narration waits while the player still reads about their own move.
    if (this.hold && source === 'narration' && !options.own) {
      if (!this.held || ticket >= this.held.ticket) this.held = { source, message, ticket }
      return
    }
    this.endHold(false)
    this.shownTicket = ticket
    if (options.own) this.ownShownAt = Date.now()
    const shown = options.own ? { source, message, own: true } : { source, message }
    this.setState(options.arrow ? { message: shown, hintArrow: options.arrow } : { message: shown })
  }

  dismissMessage(): void {
    // The player is done with it: whatever waited for it may show now.
    if (this.hold) {
      this.setState({ message: null })
      this.endHold(true)
      return
    }
    if (this.state.message) this.setState({ message: null })
  }

  /**
   * The narration of the viewer's own move, carried into the opponent's reply when it came
   * before the player could read it: same seat, the new position is the old one plus one move of
   * the other side, and it was shown less than OWN_NARRATION_HOLD_MS ago.
   */
  private carriedNarration(next: MentorContext): SessionState['message'] {
    const prev = this.ctx
    const shown = this.state.message
    if (!prev || !shown?.own || this.state.key !== this.key) return null
    if (prev.seat.id !== next.seat.id || prev.seat.color !== next.seat.color || !next.settings.narration) return null
    const last = next.snapshot.lastMove
    if (!last || last.color === next.seat.color || last.fenBefore !== prev.snapshot.fen) return null
    return Date.now() - this.ownShownAt < OWN_NARRATION_HOLD_MS ? shown : null
  }

  /** Keeps `carried` on screen for `ms`, then shows the narration that waited (or nothing). */
  private holdFor(carried: NonNullable<SessionState['message']>, ms: number): void {
    const timer = setTimeout(() => this.endHold(true), Math.max(0, ms))
    this.hold = { timer, carried }
  }

  /** Ends the hold. `show`: the waiting narration replaces the carried one (if any is left). */
  private endHold(show: boolean): void {
    const hold = this.hold
    if (!hold) return
    clearTimeout(hold.timer)
    this.hold = null
    const held = this.held
    this.held = null
    if (!show) return
    if (held) this.showMessage(held.source, held.message, held.ticket)
    else if (this.state.message === hold.carried) this.setState({ message: null })
  }

  // ------------------------------------------------------------------ narration

  private startNarration(): void {
    const ctx = this.ctx
    const key = this.key
    const last = ctx?.snapshot.lastMove
    if (!ctx || !key || !last || this.narrationStarted) return
    const mine = last.color === ctx.seat.color
    const over = ctx.snapshot.result !== null
    // The opponent's move is told at the viewer's turn (or when it ended the game). The viewer's
    // own move only against the computer: in hot-seat the screen goes to the other player.
    if (mine ? ctx.opponent !== 'computer' : !(isMyTurn(ctx) || over)) return
    this.narrationStarted = true
    const ticket = ++this.ticket
    const cacheKey = `${ctx.seat.id}|${ctx.seat.color}|${last.fenBefore}|${last.uci}|${wordsKey(ctx)}`
    const cached = this.narrations.get(cacheKey)
    if (cached) {
      this.showMessage('narration', cached, ticket, { own: mine })
      return
    }
    const controller = new AbortController()
    this.narrationTask = controller
    const done = this.busyStart()
    // Queued right now, so the engine looks at the threat before the turn analysis. After the
    // opponent's move: what they threaten. After the viewer's own move: the mate it threatens.
    const threat = !over ? this.threatFor(ctx, controller.signal) : Promise.resolve({ complete: true })
    void (async () => {
      try {
        const own = mine ? this.ownMoveFacts(ctx, last) : null
        const facts = own?.facts ?? this.moveFacts(last.fenBefore, last.uci)
        const found: { threat?: NarrationThreat; complete: boolean } = await threat
        if (this.stale(key, controller)) return
        // An engine too slow still leaves the checkmate in one, which chess.js sees at once.
        const threatNow = found.threat ?? (found.complete || over ? undefined : mateInOneThreat(ctx.snapshot.fen))
        const message = await ctx.explainer.narrate(facts, {
          viewer: ctx.seat.color,
          threat: threatNow,
          light: own?.light,
          opponentName: ctx.opponentName,
        })
        if (this.stale(key, controller)) return
        if (found.complete) this.narrations.set(cacheKey, message)
        this.showMessage('narration', message, ticket, { own: mine })
      } catch {
        // No narration this time (engine or explainer failure).
      } finally {
        done()
        if (this.narrationTask === controller) this.narrationTask = null
      }
    })()
  }

  private stopNarration(): void {
    this.narrationTask?.abort()
    this.narrationTask = null
    this.narrationStarted = false
  }

  /**
   * Facts of the viewer's own move with what its mentor already knew about it: the piece's
   * analysis from before the move (engine line: a mate allowed, the reply) and its traffic light.
   * Never starts a search.
   */
  private ownMoveFacts(ctx: MentorContext, last: MoveRecord): { facts: MoveFacts; light?: TrafficLight } {
    const light = playedMoveLight(this.statsOf(ctx.seat.id), last)
    const before = `${ctx.seat.id}|${last.fenBefore}`
    const piece = this.pieces.get(`${before}|${last.from}`)
    const line = piece?.lines.find((l) => l.pv[0] === last.uci)
    if (!piece || !line) return { facts: this.moveFacts(last.fenBefore, last.uci), light }
    const turn = this.turns.get(before)
    const facts = analyzeMove(last.fenBefore, last.uci, {
      bestScore: piece.reference ?? turn?.bestScore ?? undefined,
      bestMove: turn?.bestMove ?? undefined,
      moveScore: line.score,
      pv: line.pv,
    })
    return { facts, light: light ?? piece.lights.get(last.uci) }
  }

  /**
   * What the side that just moved threatens (null-move search: it moves again), waiting at most
   * NARRATION_WAIT_MS for it.
   */
  private threatFor(ctx: MentorContext, signal: AbortSignal): Promise<{ threat?: NarrationThreat; complete: boolean }> {
    const cacheKey = positionKey(ctx)
    if (this.threats.has(cacheKey)) return Promise.resolve({ threat: this.threats.get(cacheKey) ?? undefined, complete: true })
    const search = new AbortController()
    const forward = () => search.abort()
    signal.addEventListener('abort', forward, { once: true })
    const found = findThreat(this.engineOf(), ctx.snapshot.fen, search.signal).then((threat) => {
      if (!search.signal.aborted) this.threats.set(cacheKey, threat ?? null)
      return { threat, complete: true }
    })
    return raceTimeout(found, NARRATION_WAIT_MS, { threat: undefined, complete: false })
      .then(
        (result) => {
          if (!result.complete) search.abort() // Too slow: free the engine for the turn analysis.
          return result
        },
        () => ({ threat: undefined, complete: false }),
      )
      .finally(() => signal.removeEventListener('abort', forward))
  }

  // ------------------------------------------------------------------ turn analysis

  /** The start-of-turn analysis of the current position (cached per seat and position). */
  private ensureTurn(): Promise<TurnAnalysis | null> {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key || !isMyTurn(ctx) || !needsTurnAnalysis(ctx.settings)) return Promise.resolve(null)
    const cacheKey = positionKey(ctx)
    const cached = this.turns.get(cacheKey)
    if (cached) {
      // Recorded again: the cache outlives a new game, the seat's private records do not.
      if (cached.bestMove) recordBestMove(this.statsOf(ctx.seat.id), cached.fen, cached.bestMove)
      this.applyTurn(ctx, cached)
      return Promise.resolve(cached)
    }
    if (this.turnTask) return this.turnTask.promise
    if (this.turnFailed) return Promise.resolve(null)
    const controller = new AbortController()
    const done = this.busyStart()
    const promise = analyseTurn(this.engineOf(), ctx.snapshot.fen, controller.signal)
      .then(
        (turn) => {
          if (this.stale(key, controller)) return null
          this.turns.set(cacheKey, turn)
          if (turn.bestMove) recordBestMove(this.statsOf(ctx.seat.id), turn.fen, turn.bestMove)
          this.applyTurn(ctx, turn)
          return turn
        },
        (error: unknown) => {
          // A broken engine is not retried for every click in the same position.
          if (!isAbortError(error) && this.key === key) this.turnFailed = true
          return null
        },
      )
      .finally(() => {
        done()
        if (this.turnTask?.controller === controller) this.turnTask = null
      })
    this.turnTask = { controller, promise }
    return promise
  }

  private applyTurn(ctx: MentorContext, turn: TurnAnalysis): void {
    if (this.state.turn === turn) return
    let evaluation = this.state.evaluation
    if (turn.bestScore) {
      evaluation = whiteBarFraction(toWhitePerspective(turn.bestScore, ctx.snapshot.turn))
      this.evaluations.set(ctx.seat.id, evaluation)
    }
    this.setState({ turn, evaluation })
  }

  private stopTurn(): void {
    this.turnTask?.controller.abort()
    this.turnTask = null
  }

  // ------------------------------------------------------------------ selected piece

  /** The viewer selected one of their pieces (null clears the selection). */
  selectPiece(square: Square | null): void {
    this.selected = square
    if (this.ctx) this.syncSelection()
  }

  private syncSelection(): void {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key) return
    const s = ctx.settings
    const wanted = this.selected !== null && isMyTurn(ctx) && (s.trafficLight || s.warnings) ? this.selected : null
    const moves = wanted ? pieceMoves(ctx.snapshot.fen, wanted) : []
    const square = moves.length > 0 ? wanted : null
    if (square === this.analysedSquare) return
    if (this.analysedSquare) this.releasePiece(this.analysedSquare, 'selection')
    this.analysedSquare = square
    const run = {}
    this.selectionRun = run
    if (!square) {
      if (this.state.selection) this.setState({ selection: null })
      return
    }
    const cached = this.pieces.get(pieceKey(ctx, square))
    if (cached) {
      recordLights(this.statsOf(ctx.seat.id), cached.fen, cached.lights)
      this.setState({ selection: { square, halos: halosOf(cached), done: true } })
      return
    }
    this.setState({ selection: { square, halos: pendingHalos(moves), done: false } })
    void this.acquirePiece(square, 'selection').then((analysis) => {
      // Re-selecting the same square starts a new run: the aborted one must not clear its halos.
      if (this.key !== key || this.selectionRun !== run) return
      this.setState({ selection: { square, halos: analysis ? halosOf(analysis) : {}, done: true } })
    })
  }

  /**
   * The traffic light of one piece's moves. At most one search per square; the selection and a
   * waiting move ("holders") share it, and it is aborted when nobody needs it any more.
   */
  private acquirePiece(square: Square, holder: Holder): Promise<PieceAnalysis | null> {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key) return Promise.resolve(null)
    const cacheKey = pieceKey(ctx, square)
    const cached = this.pieces.get(cacheKey)
    if (cached) {
      recordLights(this.statsOf(ctx.seat.id), cached.fen, cached.lights)
      return Promise.resolve(cached)
    }
    let task = this.pieceTasks.get(square)
    if (!task) {
      const controller = new AbortController()
      const done = this.busyStart()
      const created: PieceTask = { controller, holders: new Set(), promise: Promise.resolve(null) }
      created.promise = (async () => {
        try {
          // The classification needs the position's best score (same engine queue, runs first).
          const turn = await this.ensureTurn()
          if (this.stale(key, controller) || !turn?.bestScore) return null
          const analysis = await analysePiece(this.engineOf(), ctx.snapshot.fen, square, turn, controller.signal)
          if (this.stale(key, controller)) return null
          this.pieces.set(cacheKey, analysis)
          recordLights(this.statsOf(ctx.seat.id), ctx.snapshot.fen, analysis.lights)
          return analysis
        } catch {
          return null
        } finally {
          done()
          if (this.pieceTasks.get(square) === created) this.pieceTasks.delete(square)
        }
      })()
      task = created
      this.pieceTasks.set(square, task)
    }
    task.holders.add(holder)
    return task.promise
  }

  private releasePiece(square: Square, holder: Holder): void {
    const task = this.pieceTasks.get(square)
    if (!task) return
    task.holders.delete(holder)
    if (task.holders.size === 0) {
      task.controller.abort()
      this.pieceTasks.delete(square)
    }
  }

  // ------------------------------------------------------------------ warning

  /**
   * Last word before the viewer's move. Resolves true to play it. A red (bad) move waits for
   * the player's answer to the warning; anything unknown after WARNING_WAIT_MS goes through.
   * An engine that is not ready (still loading, reloading or broken) could not judge the move in
   * time, so then the move goes through at once, unless its piece was analysed already.
   */
  beforeMove(move: MoveInput): Promise<boolean> {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key || !ctx.settings.warnings || !isMyTurn(ctx)) return Promise.resolve(true)
    const uci = moveToUci(ctx.snapshot.fen, move)
    if (!uci) return Promise.resolve(true)
    // A new attempt replaces a warning that was never answered (and an attempt still judged).
    this.settleWarning(false)
    const attempt = ++this.attempt
    if (this.engineOf().status() !== 'ready' && !this.pieces.has(pieceKey(ctx, move.from))) return Promise.resolve(true)
    return this.judgeMove(ctx, key, move, uci, attempt)
  }

  private async judgeMove(
    ctx: MentorContext,
    key: string,
    move: MoveInput,
    uci: string,
    attempt: number,
  ): Promise<boolean> {
    const waiting = this.busyStart()
    const holder = { attempt }
    let analysis: PieceAnalysis | null
    try {
      analysis = await raceTimeout(this.acquirePiece(move.from, holder), WARNING_WAIT_MS, null)
    } finally {
      waiting()
      this.releasePiece(move.from, holder)
    }
    if (attempt !== this.attempt) return false // Replaced by a newer attempt: this one is not played.
    if (this.key !== key || !this.ctx?.settings.warnings) return true
    const line = analysis?.lines.find((l) => l.pv[0] === uci)
    if (!analysis || !line || analysis.lights.get(uci) !== 'bad') return true
    const turn = this.turns.get(positionKey(ctx))
    const explaining = this.busyStart()
    let message: MentorMessage
    try {
      const facts = analyzeMove(ctx.snapshot.fen, uci, {
        bestScore: analysis.reference ?? turn?.bestScore ?? undefined,
        bestMove: turn?.bestMove ?? undefined,
        moveScore: line.score,
        pv: line.pv,
      })
      message = await ctx.explainer.warn(facts, { opponentName: ctx.opponentName })
    } catch {
      return true // The mentor advises, it never blocks the game.
    } finally {
      explaining()
    }
    if (attempt !== this.attempt) return false
    if (this.key !== key || !this.ctx?.settings.warnings) return true
    return new Promise<boolean>((resolve) => {
      this.settleWarning(false)
      this.pendingWarning = { key, fen: ctx.snapshot.fen, uci, resolve }
      this.setState({ warning: { move, message } })
    })
  }

  /** "Jogar mesmo assim" (true: a warning kept) or "Escolher outro lance" (false, a mistake avoided). */
  resolveWarning(playAnyway: boolean): void {
    const pending = this.pendingWarning
    if (!pending) return
    if (pending.key === this.key && this.ctx) {
      const stats = this.statsOf(this.ctx.seat.id)
      if (playAnyway) recordKept(stats, pending.fen, pending.uci)
      else recordAvoided(stats, pending.fen, pending.uci)
    }
    this.settleWarning(playAnyway)
  }

  private settleWarning(playAnyway: boolean): void {
    const pending = this.pendingWarning
    if (!pending) return
    this.pendingWarning = null
    if (this.state.warning) this.setState({ warning: null })
    pending.resolve(playAnyway)
  }

  // ------------------------------------------------------------------ hint

  requestHint(): void {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key || !ctx.settings.hint || !isMyTurn(ctx)) return
    const cacheKey = `${positionKey(ctx)}|${wordsKey(ctx)}`
    const cached = this.hints.get(cacheKey)
    if (cached) {
      this.showMessage('hint', cached.message, ++this.ticket, { arrow: cached.arrow })
      return
    }
    if (this.hintTask) return
    const ticket = ++this.ticket
    const controller = new AbortController()
    this.hintTask = controller
    const done = this.busyStart()
    void (async () => {
      try {
        const turn = await this.ensureTurn()
        if (this.stale(key, controller) || !turn?.bestMove) return
        const facts = analyzeMove(turn.fen, turn.bestMove, {
          bestScore: turn.bestScore ?? undefined,
          bestMove: turn.bestMove,
          moveScore: turn.bestScore ?? undefined,
          pv: turn.pv,
        })
        // The mate in one the hinted move would threaten (chess.js, instant).
        const threat = mateThreatAfter(turn.fen, turn.bestMove)
        const message = await ctx.explainer.hint(facts, { threat, opponentName: ctx.opponentName })
        if (this.stale(key, controller)) return
        const hint = { message, arrow: { from: facts.from, to: facts.to, kind: 'hint' as const } }
        this.hints.set(cacheKey, hint)
        this.showMessage('hint', message, ticket, { arrow: hint.arrow })
      } catch {
        // No hint this time.
      } finally {
        done()
        if (this.hintTask === controller) this.hintTask = null
      }
    })()
  }

  private stopHint(): void {
    this.hintTask?.abort()
    this.hintTask = null
  }

  // ------------------------------------------------------------------ played moves

  /**
   * Judges the seat's own played moves that its mentor did not judge before they were played
   * (e.g. with only the hint on, no piece is analysed), so its summary counts every move alike
   * instead of only the best ones. Only moves played where this seat's mentor analysed the
   * position, in this seat's own context; after the context's other searches, short, and aborted
   * with the context (what is left is judged later, or when the summary opens).
   */
  private judgePlayed(): void {
    const ctx = this.ctx
    const key = this.key
    if (!ctx || !key || this.judgeStarted) return
    this.judgeStarted = true
    const pending = playedMovesToJudge(ctx.snapshot.history, ctx.seat.color, this.statsOf(ctx.seat.id))
    if (pending.length === 0) return
    const controller = new AbortController()
    const promise = (async () => {
      // The player's help comes first: wait for the turn analysis (same engine queue).
      await this.turnTask?.promise
      for (const record of pending.slice(0, JUDGE_PER_CONTEXT)) {
        if (this.stale(key, controller)) return
        await this.judgeRecord(ctx.seat.id, record, controller.signal)
      }
    })().finally(() => {
      if (this.judgeTask?.controller === controller) this.judgeTask = null
    })
    this.judgeTask = { controller, promise }
  }

  private stopJudging(): void {
    this.judgeTask?.controller.abort()
    this.judgeTask = null
    this.judgeStarted = false
  }

  /** Traffic light of one played move (one short search), recorded for its seat. */
  private async judgeRecord(seat: SeatId, record: MoveRecord, signal: AbortSignal): Promise<void> {
    const stats = this.statsOf(seat)
    const best = stats.best.get(record.fenBefore)
    if (!best || stats.lights.get(record.fenBefore)?.has(record.uci)) return
    const turn = this.turns.get(`${seat}|${record.fenBefore}`)
    try {
      const judged = await analyseMoves(
        this.engineOf(),
        record.fenBefore,
        [record.uci],
        { bestMove: best, bestScore: turn?.bestScore ?? null },
        signal,
        PLAYED_SEARCH,
      )
      // Dropped when aborted, or when a new game started meanwhile.
      if (!signal.aborted && this.stats.get(seat) === stats) recordLights(stats, record.fenBefore, judged.lights)
    } catch {
      // Judged another time (or never: the summary then counts only what is known).
    }
  }

  // ------------------------------------------------------------------ summary

  /**
   * Private summary of one seat, from its own records and the public history. The seat's last
   * played moves not judged yet are judged first, waiting at most SUMMARY_WAIT_MS.
   */
  async summary(seat: Seat, snapshot: GameSnapshot, explainer: Explainer): Promise<PrivateSummary> {
    await this.judgeForSummary(seat, snapshot)
    return buildSummary(snapshot.history, snapshot.fen, seat.color, this.statsOf(seat.id), explainer, (record) =>
      this.moveFacts(record.fenBefore, record.uci),
    )
  }

  private async judgeForSummary(seat: Seat, snapshot: GameSnapshot): Promise<void> {
    const stats = this.statsOf(seat.id)
    if (playedMovesToJudge(snapshot.history, seat.color, stats).length === 0) return
    const controller = new AbortController()
    const work = (async () => {
      // The seat's own context may be judging them already: no second search for the same move.
      if (this.ctx?.seat.id === seat.id) await this.judgeTask?.promise
      for (const record of playedMovesToJudge(snapshot.history, seat.color, stats).slice(0, SUMMARY_JUDGE_LIMIT)) {
        if (controller.signal.aborted) return
        await this.judgeRecord(seat.id, record, controller.signal)
      }
    })()
    try {
      await raceTimeout(work, SUMMARY_WAIT_MS, undefined)
    } catch {
      // The summary shows what is known.
    } finally {
      controller.abort()
    }
  }
}
