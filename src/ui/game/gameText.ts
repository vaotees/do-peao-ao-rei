/**
 * Portuguese sentences about the public game state (screen-reader announcements, chips and
 * dialogs). Friendly and jargon-free; pieces are always written in full.
 *
 * Between two friends the texts name the colors ("As Brancas jogaram…"). Against the computer
 * they take the human's point of view (a `Perspective`): "Você jogou…", "O Calmo jogou…",
 * "Você venceu!", "O Calmo venceu desta vez.". Whenever the computer acts, it is called by its
 * personality's name, like a person (the chip shows the same name); "computador" only says what
 * it is ("Essa peça é do computador.").
 */
import { toPortugueseSan } from '../../game/notation'
import { COLOR_NAME_PT, PIECE_NAME_PT, PIECE_NAME_PT_PLURAL, articlePt, colorAdjectivePt } from '../../game/pieceInfo'
import {
  otherColor,
  type Color,
  type GameEndReason,
  type GameResult,
  type MoveRecord,
  type PieceSymbol,
  type Square,
} from '../../game/types'

/** A game against the computer, seen by the human on this device. */
export interface Perspective {
  /** The human's color. */
  human: Color
  /** The computer's personality name ("Calmo"), used like a person's name. */
  opponentName: string
}

/** "o Cavalo", "a Dama". */
function thePiece(piece: PieceSymbol): string {
  return `${articlePt(piece)} ${PIECE_NAME_PT[piece]}`
}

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
 * Against the computer, from the human's point of view: "Você jogou o Peão para e4.",
 * "O Calmo jogou o Cavalo para f6.", "O Calmo capturou o Bispo em c4 com o Cavalo.".
 * Checkmate is left to the result announcement (see describeResult).
 */
export function describeMove(record: MoveRecord, perspective?: Perspective | null): string {
  const text = perspective ? sentenceFor(record, perspective) : sentenceByColor(record)
  return record.check && !record.checkmate ? `${text} Xeque!` : text
}

function sentenceByColor(record: MoveRecord): string {
  const side = `As ${COLOR_NAME_PT[record.color]}`
  return record.castle
    ? `${side} fizeram o ${describeMoveAction(record)}.`
    : `${side} jogaram ${spokenSan(record)} (${describeMoveAction(record)}).`
}

function sentenceFor(record: MoveRecord, perspective: Perspective): string {
  const subject = record.color === perspective.human ? 'Você' : `O ${perspective.opponentName}`
  if (record.castle) return `${subject} fez o ${describeMoveAction(record)}.`
  let text: string
  if (record.enPassant) text = `${subject} jogou o Peão para ${record.to} e capturou um Peão en passant`
  else if (record.captured) text = `${subject} capturou ${thePiece(record.captured)} em ${record.to} com ${thePiece(record.piece)}`
  else text = `${subject} jogou ${thePiece(record.piece)} para ${record.to}`
  if (record.promotion) text += `, que virou ${PIECE_NAME_PT[record.promotion]}`
  return `${text}.`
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

/**
 * After a tap that cannot pick a piece: "Agora é a vez das Brancas." Against the computer: a tap
 * on the computer's piece during the human's turn, or any tap during the computer's turn.
 * Screen readers hear this sentence; the board shows the shorter turnHint for a moment.
 */
export function describeTurn(color: Color, perspective?: Perspective | null): string {
  if (!perspective) return `Agora é a vez das ${COLOR_NAME_PT[color]}.`
  if (color === perspective.human) return `Essa peça é do computador. Você joga com as ${COLOR_NAME_PT[color]}.`
  return `Espere um pouquinho: agora é a vez do ${perspective.opponentName}.`
}

/**
 * The same reminder as describeTurn, short enough to show on the board of a 320 px phone (each
 * line fits 288 px): ["Essa peça é do computador.", "Você joga com as Brancas."],
 * ["Agora é a vez das Pretas."], ["Espere: o Calmo está pensando."]. While the computer's engine
 * still loads on its turn (`preparing`), it says so instead of "pensando".
 */
export function turnHint(color: Color, perspective?: Perspective | null, preparing = false): readonly string[] {
  if (!perspective) return [`Agora é a vez das ${COLOR_NAME_PT[color]}.`]
  if (color === perspective.human) return ['Essa peça é do computador.', `Você joga com as ${COLOR_NAME_PT[color]}.`]
  return [preparing ? 'Espere: o computador está se preparando.' : `Espere: o ${perspective.opponentName} está pensando.`]
}

/** Shown on the board when "Sortear" picked the human's color: "Sorteio: você joga com as Pretas." */
export function drawnColorHint(human: Color): string {
  return `Sorteio: você joga com as ${COLOR_NAME_PT[human]}.`
}

/**
 * Short status line: whose turn it is, or check. Against the computer: "Sua vez" or "Vez do Calmo"
 * (while its engine loads, the computer's chip says "Preparando o computador").
 */
export function describeStatus(turn: Color, inCheck: boolean, perspective?: Perspective | null): string {
  if (!perspective) return inCheck ? `Xeque! Vez das ${COLOR_NAME_PT[turn]}.` : `Vez das ${COLOR_NAME_PT[turn]}`
  if (turn === perspective.human) return inCheck ? 'Xeque! Sua vez.' : 'Sua vez'
  return inCheck ? `Xeque! Vez do ${perspective.opponentName}.` : `Vez do ${perspective.opponentName}`
}

/**
 * Screen-reader sentence when a new game starts. `drawn`: "Sortear" picked the human's color
 * ("Nova partida contra o Calmo. Sorteio: você joga com as Pretas. O Calmo começa.").
 */
export function describeNewGame(firstToMove: Color, perspective?: Perspective | null, drawn = false): string {
  if (!perspective) return `Nova partida. As ${COLOR_NAME_PT[firstToMove]} começam.`
  const { human, opponentName } = perspective
  const color = drawn ? drawnColorHint(human).slice(0, -1) : `Você joga com as ${COLOR_NAME_PT[human]}`
  const intro = `Nova partida contra o ${opponentName}. ${color}`
  return firstToMove === human ? `${intro} e começa.` : `${intro}. O ${opponentName} começa.`
}

/**
 * Next to whatever starts a new game while one is being played: "Nova partida" (NewGameDialog),
 * "Começar a partida" (SetupScreen) and "Jogar com um amigo" (the game screen's error dialog and
 * slow-loading notice).
 */
export const ENDS_GAME_NOTE = 'A partida atual vai terminar.'

/** Screen-reader sentence after "Desfazer"; `sideToMove` is the side to move afterwards. */
export function describeUndo(pliesUndone: number, sideToMove: Color, perspective?: Perspective | null): string {
  if (!perspective) return `Lance desfeito. Vez das ${COLOR_NAME_PT[sideToMove]}.`
  return pliesUndone > 1
    ? `Seu lance e a resposta do ${perspective.opponentName} foram desfeitos. Sua vez.`
    : 'Lance desfeito. Sua vez.'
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

/**
 * Result texts. `sideToMove` is the side to move in the final position. Against the computer they
 * speak to the human: "Você venceu!", "O Calmo venceu desta vez.", "Empate! Boa partida.".
 */
export function describeResult(result: GameResult, sideToMove: Color, perspective?: Perspective | null): ResultText {
  if (perspective) return resultFor(result, sideToMove, perspective)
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

function resultFor(result: GameResult, sideToMove: Color, { human, opponentName }: Perspective): ResultText {
  if (result.reason === 'checkmate') {
    const winner = result.winner ?? otherColor(sideToMove)
    if (winner === human) {
      return {
        title: 'Você venceu!',
        reason: `Xeque-mate: o Rei do ${opponentName} está em xeque e não tem como escapar.`,
        announcement: 'Xeque-mate! Você venceu.',
      }
    }
    return {
      title: `O ${opponentName} venceu desta vez.`,
      reason: 'Xeque-mate: o seu Rei está em xeque e não tem como escapar.',
      announcement: `Xeque-mate! O ${opponentName} venceu desta vez.`,
    }
  }
  let reason: string
  if (result.reason === 'stalemate') {
    reason =
      sideToMove === human
        ? 'Empate por afogamento: você não pode mexer nenhuma peça, mas o seu Rei não está em xeque.'
        : `Empate por afogamento: o ${opponentName} não pode mexer nenhuma peça, mas o Rei dele não está em xeque.`
  } else {
    reason = DRAW_REASONS[result.reason](sideToMove)
  }
  return { title: 'Empate! Boa partida.', reason, announcement: reason }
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
