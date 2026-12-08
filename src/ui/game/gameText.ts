/**
 * Portuguese sentences about the public game state (screen-reader announcements, chips and
 * dialogs). Friendly and jargon-free; pieces are always written in full.
 */
import { toPortugueseSan } from '../../game/notation'
import { COLOR_NAME_PT, PIECE_NAME_PT, PIECE_NAME_PT_PLURAL, colorAdjectivePt } from '../../game/pieceInfo'
import {
  otherColor,
  type Color,
  type GameEndReason,
  type GameResult,
  type MoveRecord,
  type PieceSymbol,
  type Square,
} from '../../game/types'

/** Plain description of what a move did: "Cavalo para f3", "Bispo captura Cavalo em f3". */
export function describeMoveAction(record: MoveRecord): string {
  if (record.castle === 'king') return 'roque pequeno'
  if (record.castle === 'queen') return 'roque grande'
  const piece = PIECE_NAME_PT[record.piece]
  let text: string
  if (record.enPassant) text = `${piece} captura Peão en passant e vai para ${record.to}`
  else if (record.captured) text = `${piece} captura ${PIECE_NAME_PT[record.captured]} em ${record.to}`
  else text = `${piece} para ${record.to}`
  if (record.promotion) text += ` e vira ${PIECE_NAME_PT[record.promotion]}`
  return text
}

/** Notation as it should be read aloud: Portuguese letters, check marks spoken separately. */
function spokenSan(record: MoveRecord): string {
  return toPortugueseSan(record.san).replace(/[+#]/g, '')
}

/**
 * Screen-reader sentence for a move: "As Brancas jogaram Cf3 (Cavalo para f3)." plus "Xeque!".
 * Checkmate is left to the result announcement (see describeResult).
 */
export function describeMove(record: MoveRecord): string {
  const side = `As ${COLOR_NAME_PT[record.color]}`
  const text = record.castle
    ? `${side} fizeram o ${describeMoveAction(record)}.`
    : `${side} jogaram ${spokenSan(record)} (${describeMoveAction(record)}).`
  return record.check && !record.checkmate ? `${text} Xeque!` : text
}

/** A destination of the selected piece, for describeSelection. */
export interface SelectionTarget {
  square: Square
  /** An enemy piece stands there. */
  capture: boolean
}

/**
 * Screen-reader sentence when a piece is picked: "Peão em e2: 2 lances possíveis, e3 e e4."
 * (captures are marked), or "Torre em a1: nenhum lance possível agora." Rule facts only.
 */
export function describeSelection(piece: PieceSymbol, square: Square, targets: readonly SelectionTarget[]): string {
  const subject = `${PIECE_NAME_PT[piece]} em ${square}`
  if (targets.length === 0) return `${subject}: nenhum lance possível agora.`
  const count = targets.length === 1 ? '1 lance possível' : `${targets.length} lances possíveis`
  const squares = [...targets]
    .sort((a, b) => a.square.localeCompare(b.square))
    .map((target) => (target.capture ? `${target.square} (captura)` : target.square))
  return `${subject}: ${count}, ${listPt(squares)}.`
}

/** "Agora é a vez das Brancas." (after a tap on the other side's piece). */
export function describeTurn(color: Color): string {
  return `Agora é a vez das ${COLOR_NAME_PT[color]}.`
}

export interface ResultText {
  /** Headline: "As Brancas venceram!" or "Empate!". */
  title: string
  /** One sentence explaining why the game ended. */
  reason: string
  /** Short sentence for screen readers. */
  announcement: string
}

const DRAW_REASONS: Record<Exclude<GameEndReason, 'checkmate'>, (sideToMove: Color) => string> = {
  stalemate: (side) =>
    `Empate por afogamento: as ${COLOR_NAME_PT[side]} não podem mexer nenhuma peça, mas o Rei delas não está em xeque.`,
  'threefold-repetition': () => 'Empate por repetição: a mesma posição apareceu três vezes.',
  'fifty-move-rule': () =>
    'Empate pela regra dos 50 lances: foram 50 lances de cada lado sem captura e sem mexer peão.',
  'insufficient-material': () =>
    'Empate por material insuficiente: ninguém tem peças suficientes para dar xeque-mate.',
}

/** Result texts. `sideToMove` is the side to move in the final position. */
export function describeResult(result: GameResult, sideToMove: Color): ResultText {
  if (result.reason === 'checkmate') {
    const winner = result.winner ?? otherColor(sideToMove)
    const loser = otherColor(winner)
    return {
      title: `As ${COLOR_NAME_PT[winner]} venceram!`,
      reason: `Xeque-mate: o Rei ${colorAdjectivePt(loser, 'k')} está em xeque e não tem como escapar.`,
      announcement: `Xeque-mate! As ${COLOR_NAME_PT[winner]} venceram.`,
    }
  }
  const reason = DRAW_REASONS[result.reason](sideToMove)
  return { title: 'Empate!', reason, announcement: reason }
}

/** "1 ponto", "3 pontos". */
export function pointsPt(points: number): string {
  return `${points} ${points === 1 ? 'ponto' : 'pontos'}`
}

/** "e3, e4 e f5": a list joined the Portuguese way. */
export function listPt(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

/** "1 Cavalo e 2 Peões" (keeps the order of the list, most valuable first). */
export function capturedSummaryPt(pieces: readonly PieceSymbol[]): string {
  const counts = new Map<PieceSymbol, number>()
  for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + 1)
  return listPt(
    [...counts].map(([piece, count]) => `${count} ${count === 1 ? PIECE_NAME_PT[piece] : PIECE_NAME_PT_PLURAL[piece]}`),
  )
}
