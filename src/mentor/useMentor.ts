/**
 * useMentor: the private mentor of ONE player at a time ("o motor calcula, o mentor explica").
 *
 * Who is helped. The active viewer: against the computer, the human's 'solo' seat; in hot-seat,
 * the seat whose turn it is, only after the curtain was dismissed; nobody (null) while the
 * curtain is up or after a hot-seat game ended. Every result belongs to one context (viewer +
 * position + the move that led to it). Changing the viewer or the position aborts all running
 * searches and hides everything at once (render-time check), so seat B never sees anything
 * computed for seat A, even a result that arrives late. Caches and private stats are per seat.
 * The shared GameSnapshot is only read: the move list, the chips and the result never carry help.
 *
 * Pipeline (MentorSession does the work, this hook binds it to React):
 * 1. Turn start (viewer to move), only if a feature needs it:
 *    - narration of the opponent's last move (narration on): facts = analyzeMove(fenBefore, move)
 *      (chess.js); threat = a null-move search (the opponent moves again, depth 8): a forced mate
 *      gives `mateIn`, otherwise their first move counts if it wins material by static exchange
 *      (`wins`). The narration waits for the threat at most NARRATION_WAIT_MS, then
 *      explainer.narrate(facts, { viewer, threat }). Its search is queued before the turn
 *      analysis, so it comes first.
 *    - turn analysis (traffic light, warnings, hint or thermometer on): one full-strength search
 *      (depth 12, about 800 ms, MultiPV 1) -> best move, best score, line. Cached per seat and
 *      position; aborted when the position or the viewer changes.
 *    - thermometer: whiteBarFraction of the best score, from White's side. The bar keeps the
 *      seat's last value between turns; at the end of the game it shows the result.
 *    - radar (radar on): computeRadar(fen, viewer) -> rings, instantly (chess.js, no engine).
 * 2. Piece selected (traffic light or warnings on): ONE search with MultiPV over the piece's
 *    legal moves (searchmoves; every promotion piece included) plus the turn's best move as the
 *    reference, depth 10, about 700 ms -> classifyLines -> one halo per destination (the best
 *    promotion for a promotion square). 'pending' halos meanwhile (traffic light on only).
 *    Cached per seat, position and square; aborted when the selection changes, unless a move is
 *    waiting for it.
 * 3. beforeMove (warnings on): waits for that piece's analysis (at most WARNING_WAIT_MS; unknown
 *    means the move goes through; a newer attempt replaces an older one, which is then not
 *    played). A red move gets warning = { move, message: explainer.warn(
 *    analyzeMove(fen, move, { bestScore, bestMove, moveScore, pv })) } and waits for
 *    resolveWarning: "Jogar mesmo assim" plays it, "Escolher outro lance" keeps the piece and
 *    counts a mistake avoided.
 * 4. After the viewer's own move, against the computer only (narration on): a short narration of
 *    it, from chess.js facts plus what the mentor already knew about the move (the piece's engine
 *    line and traffic light, no new search), and the mate it threatens (the same null-move
 *    search as the opponent's threat).
 * 5. requestHint (hint on): the cached turn analysis (awaited if still running) -> facts of the
 *    best move and the checkmate in one it would threaten (chess.js) -> explainer.hint ->
 *    message + a 'hint' arrow until the next move.
 * 6. "Por quê?": message.why, shown only while the feature that produced the message is on.
 * 7. Private stats per seat (traffic light of the moves played, the engine's best moves, mistakes
 *    avoided) -> getSummary(seat): good moves, mistakes avoided and one fact-based lesson of the
 *    day ("Ver meu resumo"). Kept in memory on this device only. A played move the mentor did
 *    not judge before it was played is judged afterwards in the seat's own context (one short,
 *    low-priority search), or when the summary opens, so every move counts alike.
 *
 * Feature gating: a feature that is off computes nothing and shows nothing (no halos, rings,
 * arrow, message, warning or thermometer; canHint false). With every feature off, `enabled` is
 * false and nothing is searched; the engine is not even created unless another seat listed in
 * `seats` needs it (preloaded for everyone, so its loading time reveals nothing about anyone).
 * `engineStatus` drives "Preparando o mentor…" ('idle' when the viewer uses no engine feature).
 * The analysis engine always runs at full strength (no Skill Level, ever).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { computeRadar } from '../coach/radar'
import { createExplainer } from '../coach/TemplateExplainer'
import type { Explainer } from '../coach/types'
import { getEngine } from '../engine/engineService'
import type { EngineStatus } from '../engine/types'
import { useEngineStatus } from '../engine/useEngineStatus'
import type { GameResult, GameSnapshot, Square } from '../game/types'
import type { BoardOverlays, RingKind } from '../ui/board/types'
import {
  MentorSession,
  contextKey,
  isMyTurn,
  usesEngine,
  type MentorContext,
  type OpponentKind,
  type SessionState,
} from './MentorSession'
import { MENTOR_FEATURES, PRESETS, hasAnyHelp, type MentorSettings } from './settings'
import { getSeatSettings, subscribeSeatSettings, useSeatSettings } from './settingsStore'
import type { MentorActions, MentorView, PrivateSummary, Seat, SeatId } from './types'

export type { OpponentKind } from './MentorSession'

export interface MentorInput {
  /** Shared game state. Read only: the mentor never changes it. */
  snapshot: GameSnapshot
  /** Who is looking at the screen now (see the module comment), or null. */
  viewer: Seat | null
  /** 'computer' (against Stockfish) or 'friend' (two players on this device). */
  opponent: OpponentKind
  /**
   * Against the computer: the personality's name ("Calmo"). The mentor then names it ("O Calmo
   * jogou…"); without it, it names the colors ("As Pretas jogaram…").
   */
  opponentName?: string
  /**
   * The viewer's settings. Leave undefined to use the seat's settings saved on this device
   * (settingsStore: reactive, per seat), which is the recommended wiring.
   */
  settings?: MentorSettings
  /**
   * The square selected on the board (useMoveSelection's `selectedSquare`). When given, halos are
   * shown only for it and `actions.selectPiece` needs no extra wiring.
   */
  selectedSquare?: Square | null
  /** Turns facts into words (default: TemplateExplainer). */
  explainer?: Explainer
  /** Change it when a new game starts: every seat's private stats are dropped. */
  gameId?: string | number
  /**
   * Every seat playing on this device (hot-seat: both). The engine then starts loading as soon as
   * ANY of them needs it, whoever is looking, so its loading time ("Preparando o mentor…")
   * never hints at another player's help. Only used for that decision, never shown.
   */
  seats?: readonly Seat[]
}

export interface MentorHandle {
  view: MentorView
  actions: MentorActions
  /**
   * Private summary of one seat for "Ver meu resumo". Show it only to that seat (in hot-seat,
   * behind the curtain); it never contains another seat's data.
   */
  getSummary: (seat: Seat) => Promise<PrivateSummary>
}

/** Settings of "nobody": everything off. Never another seat's settings. */
const NO_HELP: MentorSettings = Object.freeze({ ...PRESETS.off })
const EMPTY_OVERLAYS: BoardOverlays = Object.freeze({})

const OFF_VIEW: MentorView = Object.freeze({
  settings: NO_HELP,
  enabled: false,
  engineStatus: 'idle',
  overlays: EMPTY_OVERLAYS,
  thermometer: null,
  message: null,
  warning: null,
  canHint: false,
  thinking: false,
})

/** Settings as a value ("101101"), so an equal object never restarts anything. */
const settingsCode = (s: MentorSettings) => MENTOR_FEATURES.map((f) => (s[f] ? '1' : '0')).join('')
const settingsFromCode = (code: string): MentorSettings =>
  Object.freeze(Object.fromEntries(MENTOR_FEATURES.map((f, i) => [f, code[i] === '1']))) as MentorSettings

function ringsOf(fen: string, viewer: Seat['color']): Partial<Record<Square, RingKind>> | undefined {
  const radar = computeRadar(fen, viewer)
  if (radar.danger.length === 0 && radar.opportunity.length === 0) return undefined
  const rings: Partial<Record<Square, RingKind>> = {}
  for (const piece of radar.danger) rings[piece.square] = 'danger'
  for (const piece of radar.opportunity) rings[piece.square] = 'opportunity'
  return rings
}

const resultFraction = (result: GameResult) => (result.winner === 'w' ? 1 : result.winner === 'b' ? 0 : 0.5)

interface ViewInput {
  viewer: Seat | null
  key: string | null
  settings: MentorSettings
  state: SessionState
  myTurn: boolean
  result: GameResult | null
  engineStatus: EngineStatus
  rings: Partial<Record<Square, RingKind>> | undefined
  selectedSquare: Square | null | undefined
}

/**
 * The viewer's view. Only results of the CURRENT context (state.key === key) are used, so
 * nothing computed for another seat or position can show, even for a single render.
 */
function buildView(input: ViewInput): MentorView {
  const { viewer, key, settings: s, state, myTurn, result } = input
  if (!viewer || key === null) return OFF_VIEW
  const own = state.key === key
  const overlays: { -readonly [K in keyof BoardOverlays]: BoardOverlays[K] } = {}
  const selection = own && myTurn && s.trafficLight ? state.selection : null
  if (
    selection &&
    (input.selectedSquare === undefined || input.selectedSquare === selection.square) &&
    Object.keys(selection.halos).length > 0
  ) {
    overlays.halos = selection.halos
  }
  if (s.radar && myTurn && input.rings) overlays.rings = input.rings
  if (own && myTurn && s.hint && state.hintArrow) overlays.arrows = [state.hintArrow]
  // The narration of the viewer's own move may stay into the opponent's reply (same seat only):
  // also in the render before the session has moved to the new position, so it does not blink.
  const carried = !own && state.seat === viewer.id && state.message?.own === true
  const message = (own || carried) && state.message && s[state.message.source] ? state.message.message : null
  const warning = own && myTurn && s.warnings ? state.warning : null
  const thermometer = !s.thermometer
    ? null
    : result
      ? resultFraction(result)
      : state.seat === viewer.id
        ? state.evaluation
        : null
  const engineStatus: EngineStatus = usesEngine(s) ? input.engineStatus : 'idle'
  const noMove = own && state.turn !== null && state.turn.bestMove === null
  return {
    settings: s,
    enabled: hasAnyHelp(s),
    engineStatus,
    overlays: Object.keys(overlays).length > 0 ? overlays : EMPTY_OVERLAYS,
    thermometer,
    message,
    warning,
    canHint: s.hint && myTurn && engineStatus !== 'error' && !noMove,
    thinking: own && state.thinking,
  }
}

export function useMentor(input: MentorInput): MentorHandle {
  const { snapshot, viewer, opponent, opponentName, selectedSquare, gameId } = input
  const seatId = viewer?.id ?? null
  const seatColor = viewer?.color ?? null

  const explainer = useMemo(() => input.explainer ?? createExplainer(), [input.explainer])
  // The viewer's own settings: given by the caller, or the seat's saved settings.
  const stored = useSeatSettings(input.settings === undefined ? seatId : null)
  const code = settingsCode(seatId === null ? NO_HELP : (input.settings ?? stored ?? NO_HELP))
  const settings = useMemo(() => settingsFromCode(code), [code])

  const [session] = useState(() => new MentorSession())
  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState)

  const engineWanted = seatId !== null && usesEngine(settings)
  const engineStatus = useEngineStatus('analysis', engineWanted)

  const ctx = useMemo<MentorContext | null>(
    () =>
      seatId !== null && seatColor !== null
        ? { seat: { id: seatId, color: seatColor }, snapshot, settings, opponent, opponentName, explainer }
        : null,
    [seatId, seatColor, snapshot, settings, opponent, opponentName, explainer],
  )
  const key = ctx ? contextKey(ctx) : null
  const myTurn = ctx !== null && isMyTurn(ctx)

  // A new game drops every seat's private stats (before the new context starts recording; `key`
  // is the context the new game starts in).
  const historyLength = snapshot.history.length
  const lastLength = useRef(historyLength)
  useEffect(() => {
    if (historyLength === 0 && lastLength.current > 0) session.resetGame(key)
    lastLength.current = historyLength
  }, [session, historyLength, key])
  const lastGameId = useRef(gameId)
  useEffect(() => {
    if (lastGameId.current === gameId) return
    lastGameId.current = gameId
    session.resetGame(key)
  }, [session, gameId, key])

  useEffect(() => {
    session.update(ctx)
  }, [session, ctx])
  useEffect(() => {
    if (selectedSquare !== undefined) session.selectPiece(selectedSquare)
  }, [session, ctx, selectedSquare])
  // Leaving the screen aborts everything (the engine itself stays loaded for later).
  useEffect(() => () => session.update(null), [session])

  // Load the engine as soon as the viewer, or any seat of this game, needs it.
  const seatIds = (input.seats ?? []).map((seat) => seat.id).join(',')
  const anySeatNeedsEngine = useSyncExternalStore(
    subscribeSeatSettings,
    () => seatIds !== '' && seatIds.split(',').some((id) => usesEngine(getSeatSettings(id as SeatId))),
    () => false,
  )
  const preload = engineWanted || anySeatNeedsEngine
  useEffect(() => {
    if (preload) getEngine('analysis').init().catch(() => {})
  }, [preload])

  const radarOn = myTurn && settings.radar
  const fen = snapshot.fen
  const rings = useMemo(() => (radarOn && seatColor ? ringsOf(fen, seatColor) : undefined), [radarOn, fen, seatColor])

  const result = snapshot.result
  const view = useMemo(
    () => buildView({ viewer, key, settings, state, myTurn, result, engineStatus, rings, selectedSquare }),
    [viewer, key, settings, state, myTurn, result, engineStatus, rings, selectedSquare],
  )

  const actions = useMemo<MentorActions>(
    () => ({
      selectPiece: (square) => session.selectPiece(square),
      beforeMove: (move) => session.beforeMove(move),
      requestHint: () => session.requestHint(),
      resolveWarning: (playAnyway) => session.resolveWarning(playAnyway),
      dismissMessage: () => session.dismissMessage(),
    }),
    [session],
  )

  const latest = useRef({ snapshot, explainer })
  useEffect(() => {
    latest.current = { snapshot, explainer }
  }, [snapshot, explainer])
  const getSummary = useCallback(
    (seat: Seat) => session.summary(seat, latest.current.snapshot, latest.current.explainer),
    [session],
  )

  return { view, actions, getSummary }
}
