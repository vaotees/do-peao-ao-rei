/**
 * Private mentor contracts. A "seat" is a player on THIS device. Help is computed for one
 * seat at a time (the active viewer) and exposed only through MentorView, which never carries
 * another seat's settings or results. Nothing here is part of the shared game state.
 */
import type { GlossaryTermId, MentorMessage } from '../coach/types'
import type { EngineStatus } from '../engine/types'
import type { Color, MoveInput, Square } from '../game/types'
import type { BoardOverlays } from '../ui/board/types'
import type { MentorSettings } from './settings'

/** 'solo' = the human against the computer; 'local-w'/'local-b' = two players on one device. */
export type SeatId = 'solo' | 'local-w' | 'local-b'

export interface Seat {
  id: SeatId
  color: Color
}

export interface PendingWarning {
  move: MoveInput
  message: MentorMessage
}

/** Everything the mentor shows to the active viewer, and nothing else. */
export interface MentorView {
  /** Viewer's own settings (never another seat's). */
  settings: MentorSettings
  /** False when every feature is off: then no mentor UI is rendered at all. */
  enabled: boolean
  /** Analysis engine status, for the "Preparando o mentor..." indicator. */
  engineStatus: EngineStatus
  /** Halos (semáforo), rings (radar) and the hint arrow, for the viewer's turn only. */
  overlays: BoardOverlays
  /** White's share of the advantage bar (0..1), or null when off or unknown. */
  thermometer: number | null
  /** The single message currently shown (narration or hint). */
  message: MentorMessage | null
  /** A risky (red) move waiting for "Escolher outro lance" / "Jogar mesmo assim". */
  warning: PendingWarning | null
  /** Whether the "Dica" button should exist right now. */
  canHint: boolean
  /** Analysis in progress (subtle activity indicator). */
  thinking: boolean
}

export interface MentorActions {
  /** The viewer selected one of their pieces (null clears): starts the per-piece analysis. */
  selectPiece(square: Square | null): void
  /** Called before a move is played. Resolves true to play it, false if the player chose another move. */
  beforeMove(move: MoveInput): Promise<boolean>
  requestHint(): void
  /** Answers the pending warning: true = "Jogar mesmo assim", false = "Escolher outro lance". */
  resolveWarning(playAnyway: boolean): void
  dismissMessage(): void
}

/** Private end-of-game summary of one seat (shown only via "Ver meu resumo"). */
export interface PrivateSummary {
  goodMoves: number
  analysedMoves: number
  mistakesAvoided: number
  /** One fact-based lesson of the day. */
  lesson: string
  /** Moves this seat played in the game. */
  movesPlayed?: number
  /** Glossary terms used in `lesson` (tooltips). */
  lessonTerms?: GlossaryTermId[]
  /**
   * The seat's warnings were on at one of its turns. Only then does the summary talk about
   * warnings (default: they were off).
   */
  warningsUsed?: boolean
  /** Moves of the game the seat played anyway after a warning ("Jogar mesmo assim"). */
  warningsKept?: number
  /**
   * The seat's mentor analysed its turns (a help that needs the engine's analysis was on at one
   * of them), so its moves could be judged. Default: it did not.
   */
  analysisUsed?: boolean
}
