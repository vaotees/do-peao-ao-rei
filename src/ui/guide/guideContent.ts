/**
 * Texts of "Como as peças andam": how each piece moves, what it is worth and one golden tip,
 * plus the text alternative of each mini-board (built from the demo's own squares, so the words
 * always match what the board shows).
 */
import { PIECE_NAME_PT, PIECE_VALUE, articlePt, pieceLabelPt } from '../../game/pieceInfo'
import type { PieceSymbol } from '../../game/types'
import type { PieceDemo } from './pieceDemos'

export interface PieceGuideEntry {
  type: PieceSymbol
  /** "Rei", "Dama"... */
  name: string
  /** How it moves, in one or two short sentences. */
  movement: string
  /** Points in a trade, or null for the King. */
  points: number | null
  /** "1 ponto", "9 pontos", or the King's sentence. */
  value: string
  /** The "dica de ouro". */
  tip: string
}

export const KING_VALUE_TEXT = 'não tem preço: se ele levar xeque-mate, a partida acaba'

const MOVEMENT: Record<PieceSymbol, string> = {
  k: 'Anda uma casa por vez, para qualquer lado: para a frente, para trás, para os lados ou na diagonal.',
  q: 'Anda quantas casas quiser em linha reta ou na diagonal, se o caminho estiver livre.',
  r: 'Anda quantas casas quiser em linha reta: para a frente, para trás e para os lados, se o caminho estiver livre.',
  b: 'Anda quantas casas quiser na diagonal, se o caminho estiver livre.',
  n: 'Anda em L: duas casas em linha reta e mais uma para o lado. É a única peça que pula por cima das outras.',
  p: 'Anda uma casa para a frente; se ainda não saiu do lugar, pode andar duas. Captura uma casa na diagonal, para a frente.',
}

/**
 * The special moves live in the tips, next to the advice: castling for the King; promotion and en
 * passant for the Pawn. Their glossary terms ("roque", "en passant") become the mentor's
 * toggletips on screen, so a player without the mentor still learns why a Pawn can vanish.
 */
const TIP: Record<PieceSymbol, string> = {
  k: 'Proteja o seu Rei antes de atacar. Fazer o roque cedo costuma deixá-lo seguro.',
  q: 'É a sua peça mais forte. Não a coloque em jogo cedo demais, ou ela vira alvo dos ataques.',
  r: 'Torres gostam de colunas livres, sem Peões no caminho.',
  b: 'Cada Bispo passa a partida inteira nas casas de uma só cor.',
  n: 'No centro, ele alcança até 8 casas; no canto, só 2. Traga o Cavalo para perto do centro.',
  p: 'Se um Peão chegar à última fileira, ele vira outra peça à sua escolha, quase sempre uma Dama. O Peão também tem uma captura especial: o en passant.',
}

/** Order of the cards. */
export const GUIDE_ORDER: readonly PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p']

export function pointsText(points: number): string {
  return `${points} ${points === 1 ? 'ponto' : 'pontos'}`
}

export const PIECE_GUIDE: readonly PieceGuideEntry[] = GUIDE_ORDER.map((type) => {
  const points = type === 'k' ? null : PIECE_VALUE[type]
  return {
    type,
    name: PIECE_NAME_PT[type],
    movement: MOVEMENT[type],
    points,
    value: points === null ? KING_VALUE_TEXT : pointsText(points),
    tip: TIP[type],
  }
})

/** "a, b e c" */
function listPt(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

/** What the piece reaches on its mini-board, from the demo's squares. */
function reachText(demo: PieceDemo): string {
  const moves = demo.targets.filter((target) => !target.capture).map((target) => target.square)
  switch (demo.type) {
    case 'k':
      return `alcança as ${moves.length} casas ao seu redor`
    case 'q':
      return 'alcança as casas em linha reta e na diagonal, até a borda'
    case 'r':
      return 'alcança as casas da sua coluna e da sua fileira, até a borda'
    case 'b':
      return 'alcança as casas das suas diagonais, todas da mesma cor'
    case 'n':
      return `pula em L por cima dos Peões ao seu redor e alcança ${moves.length} casas`
    case 'p': {
      const [one, two] = moves
      const captures = demo.targets
        .filter((target) => target.capture)
        .map((target) => {
          const piece = demo.pieces.find((p) => p.square === target.square)
          return piece ? `${articlePt(piece.type)} ${pieceLabelPt(piece.type, piece.color)} em ${target.square}` : target.square
        })
      const forward = two ? `pode avançar para ${one} ou, como ainda não saiu do lugar, para ${two}` : `pode avançar para ${one}`
      return captures.length > 0 ? `${forward}, e pode capturar ${listPt(captures)}, na diagonal` : forward
    }
  }
}

/**
 * Text alternative of a mini-board. Animated: what the animation shows. Still (reduced
 * motion): what the diagram shows.
 */
export function describeDemo(demo: PieceDemo, animated: boolean): string {
  const name = PIECE_NAME_PT[demo.type]
  const article = articlePt(demo.type)
  const subject = `${article} ${name}, em ${demo.origin},`
  if (!animated) return `Diagrama: ${subject} ${reachText(demo)}. As casas que ${article} ${name} alcança estão marcadas.`

  const verb = demo.type === 'n' ? 'pula' : 'vai'
  const trips = demo.trips.map((trip, index) => {
    const destination = trip[trip.length - 1]
    const capture = demo.targets.some((target) => target.square === destination && target.capture)
    if (capture) return `captura em ${destination}`
    return index === 0 || !demo.movesBack ? `${verb} até ${destination}` : `até ${destination}`
  })
  // "vai até d7 e volta, depois até g1 e volta". The Pawn never moves backward: it reappears.
  const story = demo.movesBack
    ? trips.map((trip) => `${trip} e volta`).join(', depois ')
    : trips.join(`; depois reaparece em ${demo.origin} e `)
  return `Animação: ${subject} ${reachText(demo)}. As casas acendem uma a uma, e ${article} ${name} ${story}.`
}
