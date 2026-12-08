/**
 * Structured facts about a move. "O motor calcula, o mentor explica": every sentence the
 * mentor says is generated from these facts, which come from chess.js (attacks, captures,
 * checks) and from the engine (scores, best replies). Nothing is invented.
 */
import type { Score } from '../engine/types'
import type { CastleSide, Color, PieceSymbol, Square } from '../game/types'
import type { TrafficLight } from './trafficLight'

export interface PieceRef {
  piece: PieceSymbol
  color: Color
  square: Square
}

/** Engine data about the move, all scores from the MOVER's point of view. */
export interface EngineEvaluation {
  /** Best score available before the move (the position's evaluation). */
  bestScore?: Score
  /** Best move in the position before (UCI). */
  bestMove?: string
  /** Score of the analysed move (e.g. its MultiPV/searchmoves line). */
  moveScore?: Score
  /** Principal variation of the analysed move: pv[0] = the move, pv[1] = the opponent's best reply... */
  pv?: readonly string[]
}

export interface Threat {
  /** Enemy piece now attacked with a material gain (or the king, for check). */
  target: PieceRef
  attacker: PieceRef
  /** Points the mover would win by capturing next turn (SEE), 0 for the king. */
  gain: number
}

export interface Fork {
  attacker: PieceRef
  /** Two or more enemy pieces attacked at once (king included) that cannot all be saved. */
  targets: PieceRef[]
}

export interface Refutation {
  /** Opponent's best reply according to the engine. */
  san: string
  uci: string
  piece: PieceSymbol
  capture?: PieceRef & {
    /** The captured piece had at least one defender (chess.js attacks) when it was taken. */
    defended: boolean
  }
  givesCheck: boolean
  givesMate: boolean
}

/** A piece of the mover that the opponent can win by capture, and how (static exchange). */
export interface HangingPiece extends PieceRef {
  /** Points the opponent wins on that square (SEE, > 0). */
  gain: number
  /** Square and kind of the opponent's piece that wins it. */
  attacker: Square
  attackerPiece: PieceSymbol
  /** At least one of the mover's pieces defends it (the defence is simply not enough). */
  defended: boolean
}

export interface MoveFacts {
  mover: Color
  san: string
  uci: string
  piece: PieceSymbol
  from: Square
  to: Square
  capture?: PieceRef
  check: boolean
  checkmate: boolean
  stalemate: boolean
  /** Draw by any rule right after the move (stalemate included). */
  draw: boolean
  castle?: CastleSide
  promotion?: PieceSymbol
  /** A Knight or Bishop leaving its original square in the opening. */
  development: boolean
  /** Center squares (d4, e4, d5, e5) the moved piece occupies or attacks after the move. */
  centerSquares: Square[]
  fork?: Fork
  /** New winning captures / attacks the move creates for next turn. */
  threats: Threat[]
  /** The moved piece was in danger (could be won) before the move and is safe after it. */
  rescued?: PieceRef
  /**
   * Mover's pieces the opponent can win by capture right after the move (moved piece included),
   * with a NET loss: the opponent wins more than the move itself captured. An even trade
   * (Bxf6 exf6) is not a hanging piece; see `recapture`.
   */
  hangingAfter: HangingPiece[]
  /**
   * The move captured something and the moved piece can be captured back, but that only evens
   * the trade (or the mover still comes out ahead): how many points the opponent would win back.
   */
  recapture?: { gain: number; attacker: Square; attackerPiece: PieceSymbol }
  /** Material change for the mover caused by the move itself (captures, promotion), in points. */
  materialGain: number
  /**
   * Points the mover is expected to lose right after the move (>= 0): along the engine's best line
   * when there is one, otherwise the largest capture the opponent can make (trades included).
   */
  expectedMaterialLoss: number
  /**
   * best - move score, in centipawns (mover's view), when the engine gave both as centipawns
   * (never computed from a mate score).
   */
  evalLossCp?: number
  /** The position had a forced mate for the mover before this move (engine's best score). */
  bestMate?: { inMoves: number }
  /** The opponent gets a forced mate after this move (engine; a mate in one also from chess.js). */
  allowsMate?: { inMoves: number }
  /** The move itself starts a forced mate for the mover (engine). */
  forcesMate?: { inMoves: number }
  refutation?: Refutation
}

export type GlossaryTermId = 'xeque' | 'xeque-mate' | 'roque' | 'garfo' | 'cravada' | 'en-passant' | 'peca-pendurada' | 'afogamento' | 'promocao' | 'desenvolvimento' | 'centro'

export type MessageTone = 'info' | 'praise' | 'warning' | 'danger'

export interface MentorMessage {
  /** At most two sentences, Brazilian Portuguese. */
  text: string
  tone: MessageTone
  /** Terms used in the text that have a glossary tooltip. */
  terms: GlossaryTermId[]
  /** Extra explanation for "Por quê?" (also built only from facts), when available. */
  why?: string
}

/**
 * A threat found by the engine with a null move: what a side would play if it could move again
 * right now (e.g. "the opponent threatens mate in 1 with Qxf7#"). `piece` and `capture` describe
 * the move in words; `wins` is set when it wins material by static exchange (`gain` points).
 */
export interface EngineThreat {
  san: string
  uci: string
  /** The piece that moves (from the SAN when missing). */
  piece?: PieceSymbol
  /** The piece it captures, if any. */
  capture?: PieceRef
  mateIn?: number
  wins?: PieceRef
  gain?: number
}

/** How the mentor names the other player (it always speaks to the viewer as "você"). */
export interface PlayersContext {
  /**
   * Against the computer: its personality ("Calmo"), named like a person ("O Calmo jogou…").
   * Undefined between two friends: the colors are named ("As Pretas jogaram…").
   */
  opponentName?: string
}

export interface NarrationContext extends PlayersContext {
  /** The player who reads the message (the mentor always speaks to "você"). */
  viewer: Color
  /**
   * After the opponent's move: what they threaten. After the viewer's own move: what the viewer
   * threatens now (only `mateIn` is used then).
   */
  threat?: EngineThreat
  /** The viewer's own move only: its traffic light, when the viewer's mentor judged it. */
  light?: TrafficLight
}

export interface HintContext extends PlayersContext {
  /** What the viewer would threaten after the hinted move (null move); only `mateIn` is used. */
  threat?: EngineThreat
}

/**
 * Facts about ONE player's game, for the private end-of-game summary ("Ver meu resumo").
 * Move facts come from chess.js over the public move history; the counts of analysed/good
 * moves and of avoided mistakes come from that player's own private mentor records.
 */
export interface GameLessonFacts {
  player: Color
  /** Moves the player made in the game. */
  movesPlayed: number
  /** Played moves whose quality the engine judged (traffic light), and how many were green. */
  analysedMoves: number
  goodMoves: number
  /** Risky moves the player took back after a warning ("Escolher outro lance"). */
  mistakesAvoided: number
  /**
   * The player's own pieces left hanging by their move and captured right after, with a net loss
   * (game order). `moved`/`to` describe the move, `piece`/`square` the piece that was lost.
   */
  piecesLost: Array<{ moveNumber: number; san: string; moved: PieceSymbol; to: Square; piece: PieceSymbol; square: Square }>
  /** Forks the player made (game order). */
  forks: Array<{ moveNumber: number; san: string; attacker: PieceSymbol; to: Square; targets: PieceSymbol[] }>
  /** The player's castling, if any. */
  castled?: { moveNumber: number; side: CastleSide }
  /** Knights and Bishops the player brought out in the opening (each piece counted once). */
  developedPieces: number
  /** The player's checkmating move, if any. */
  gaveMate?: { moveNumber: number; san: string; piece: PieceSymbol; to: Square }
  /**
   * The opponent's checkmate that ended the game (`piece` lands on `to`), and the player's own
   * move just before it (`after`).
   */
  mated?: { moveNumber: number; piece: PieceSymbol; to: Square; after?: { moved: PieceSymbol; to: Square } }
}

/**
 * Turns facts into short, friendly Portuguese. TemplateExplainer is the MVP implementation;
 * a ClaudeExplainer (phase 2) can implement the same interface (async on purpose). Note for
 * phase 2: help is private and computed on the player's device; any remote explainer must keep
 * that promise (send only facts, never another player's data).
 */
export interface Explainer {
  /** 1-2 sentences after any move (mine or the opponent's): what happened + the threat now. */
  narrate(facts: MoveFacts, context: NarrationContext): Promise<MentorMessage>
  /** Before a red move: why it is risky. */
  warn(facts: MoveFacts, context?: PlayersContext): Promise<MentorMessage>
  /** The best move and one reason. */
  hint(facts: MoveFacts, context?: HintContext): Promise<MentorMessage>
  /**
   * Optional: one lesson of the day for a player's private summary. When an explainer does not
   * provide it, the mentor falls back to TemplateExplainer's wording.
   */
  lesson?(facts: GameLessonFacts): Promise<MentorMessage>
}
