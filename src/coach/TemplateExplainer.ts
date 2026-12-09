/**
 * TemplateExplainer: turns MoveFacts into at most two short, encouraging sentences in
 * Brazilian Portuguese, written for beginners. Every clause maps to a fact (chess.js or engine);
 * when there is no fact to tell, it says less rather than inventing.
 * - Pieces are named in full (Rei, Dama, Torre, Bispo, Cavalo, Peão) and squares look like "e4".
 * - Moves are told in words ("a Dama captura o Peão em f7"), never in notation: the notation
 *   lives in the move list only.
 * - At most one colon per sentence. A hint is one sentence whose advice and reason are joined
 *   in words ("Dica: leve sua Dama para h4 e dê xeque-mate!").
 * - No praise for a move the facts flag. When the viewer's own move allows a mate, leaves a piece
 *   hanging or got a red light, the first sentence only says what was played ("Você fez o
 *   roque.") and the second one warns. The opponent's castling is said to protect the King only
 *   when it allows no mate and leaves no piece hanging, and a hinted castling promises a safer
 *   King only when it allows no mate.
 * - The mentor speaks to the viewer as "você". The other player is named by color between two
 *   friends ("As Pretas jogaram…") and by personality against the computer ("O Calmo jogou…").
 * - "Por quê?" (`why`) explains the same message with the facts behind it (what is attacked or
 *   left without defence, points, the threat, the mate), in at most two short sentences.
 */
import { COLOR_NAME_PT, PIECE_IS_FEMININE, PIECE_NAME_PT, PIECE_NAME_PT_PLURAL, PIECE_VALUE } from '../game/pieceInfo'
import type { CastleSide, Color, PieceSymbol, Square } from '../game/types'
import type {
  EngineThreat,
  Explainer,
  Fork,
  GameLessonFacts,
  GlossaryTermId,
  HangingPiece,
  HintContext,
  MentorMessage,
  MessageTone,
  MoveFacts,
  NarrationContext,
  PlayersContext,
  Refutation,
} from './types'

// ---------------------------------------------------------------- Portuguese helpers

const fem = (piece: PieceSymbol) => PIECE_IS_FEMININE[piece]
const name = (piece: PieceSymbol) => PIECE_NAME_PT[piece]
/** "o Cavalo" / "a Dama" */
const the = (piece: PieceSymbol) => `${fem(piece) ? 'a' : 'o'} ${name(piece)}`
/** "O Cavalo" / "A Dama" */
const The = (piece: PieceSymbol) => capitalize(the(piece))
/** "seu Cavalo" / "sua Dama" */
const your = (piece: PieceSymbol) => `${fem(piece) ? 'sua' : 'seu'} ${name(piece)}`
/** "o seu Cavalo" / "a sua Dama" (subject of a "Se …" clause) */
const theYour = (piece: PieceSymbol) => `${fem(piece) ? 'a sua' : 'o seu'} ${name(piece)}`
/** "um Cavalo" / "uma Dama" */
const a = (piece: PieceSymbol) => `${fem(piece) ? 'uma' : 'um'} ${name(piece)}`
/** "pelo Cavalo" / "pela Dama" */
const by = (piece: PieceSymbol) => `${fem(piece) ? 'pela' : 'pelo'} ${name(piece)}`
/** Agreement with the piece's gender: agree('b', 'pendurado', 'pendurada'). */
const agree = (piece: PieceSymbol, masculine: string, feminine: string) => (fem(piece) ? feminine : masculine)
const hanging = (piece: PieceSymbol) => agree(piece, 'pendurado', 'pendurada')
const captured = (piece: PieceSymbol) => agree(piece, 'capturado', 'capturada')
const captureIt = (piece: PieceSymbol) => agree(piece, 'capturá-lo', 'capturá-la')
/** "ele" / "ela" */
const pronoun = (piece: PieceSymbol) => agree(piece, 'ele', 'ela')
/** Object pronoun: "o defende" / "a defende" */
const it = (piece: PieceSymbol) => agree(piece, 'o', 'a')
const other = (color: Color): Color => (color === 'w' ? 'b' : 'w')
const points = (n: number) => (n === 1 ? '1 ponto' : `${n} pontos`)
const moveCount = (n: number) => (n === 1 ? '1 lance' : `${n} lances`)

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function list(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`
}

/**
 * Pieces of one side, grouped by kind: "a Torre e o Rei", "os dois Cavalos" (owner 'the'), or
 * "sua Torre e seu Rei", "suas duas Torres" (owner 'your').
 */
function piecesPhrase(pieces: readonly PieceSymbol[], owner: 'the' | 'your' = 'the'): string {
  const counts = new Map<PieceSymbol, number>()
  for (const piece of pieces) counts.set(piece, (counts.get(piece) ?? 0) + 1)
  return list(
    [...counts].map(([piece, count]) => {
      if (count === 1) return owner === 'your' ? your(piece) : the(piece)
      const article = owner === 'your' ? (fem(piece) ? 'suas' : 'seus') : fem(piece) ? 'as' : 'os'
      const number = count === 2 ? (fem(piece) ? 'duas' : 'dois') : String(count)
      return `${article} ${number} ${PIECE_NAME_PT_PLURAL[piece]}`
    }),
  )
}

/** Sentences end with ".", "!" or "?" followed by a space (squares and points never do). */
const SENTENCE_END = /(?<=[.!?])\s+/

/** Keeps at most `max` sentences (the mentor never says more than two at a time). */
function capSentences(text: string, max = 2): string {
  return text.split(SENTENCE_END).filter(Boolean).slice(0, max).join(' ')
}

function message(sentences: string[], tone: MessageTone, terms: GlossaryTermId[], why?: string): MentorMessage {
  const text = capSentences(sentences.map((s) => s.trim()).filter(Boolean).join(' '))
  const reason = why?.trim() ? capSentences(why.trim()) : undefined
  return { text, tone, terms: [...new Set(terms)], why: reason }
}

// ---------------------------------------------------------------- the other player

/** The viewer's opponent, as the mentor names them. */
interface Side {
  /** "as Pretas" / "o Calmo" */
  who: string
  /** "As Pretas" / "O Calmo" */
  Who: string
  /** "das Pretas" / "do Calmo" */
  of: string
  /** Colors take plural verbs ("jogaram"), a name takes singular ones ("jogou"). */
  plural: boolean
}

function sideOf(color: Color, opponentName?: string): Side {
  if (opponentName) return { who: `o ${opponentName}`, Who: `O ${opponentName}`, of: `do ${opponentName}`, plural: false }
  const colorName = COLOR_NAME_PT[color]
  return { who: `as ${colorName}`, Who: `As ${colorName}`, of: `das ${colorName}`, plural: true }
}

/** The verb form agreeing with the side: v(side, 'jogou', 'jogaram'). */
const v = (side: Side, singular: string, plural: string) => (side.plural ? plural : singular)

// ---------------------------------------------------------------- moves in words

/** What a move does, enough to say it in words. */
interface MoveWords {
  /** The piece that moves (a Pawn for a promotion). */
  piece: PieceSymbol
  from: Square
  to: Square
  capture?: PieceSymbol
  /** Where the captured piece stood (differs from `to` on en passant). */
  captureSquare?: Square
  promotion?: PieceSymbol
  castle?: CastleSide
}

const SAN_PIECE: Record<string, PieceSymbol> = { K: 'k', Q: 'q', R: 'r', B: 'b', N: 'n' }
const PROMOTION_LETTERS = new Set<string>(['q', 'r', 'b', 'n'])

function castleOf(piece: PieceSymbol, from: Square, to: Square): CastleSide | undefined {
  if (piece !== 'k') return undefined
  const step = to.charCodeAt(0) - from.charCodeAt(0)
  return step === 2 ? 'king' : step === -2 ? 'queen' : undefined
}

function promotionOf(uci: string): PieceSymbol | undefined {
  const letter = uci.charAt(4)
  return PROMOTION_LETTERS.has(letter) ? (letter as PieceSymbol) : undefined
}

function wordsOfFacts(facts: MoveFacts): MoveWords {
  return {
    piece: facts.piece,
    from: facts.from,
    to: facts.to,
    capture: facts.capture?.piece,
    captureSquare: facts.capture?.square,
    promotion: facts.promotion,
    castle: facts.castle,
  }
}

function wordsOfReply(reply: Refutation): MoveWords {
  const from = reply.uci.slice(0, 2) as Square
  const to = reply.uci.slice(2, 4) as Square
  return {
    piece: reply.piece,
    from,
    to,
    capture: reply.capture?.piece,
    captureSquare: reply.capture?.square,
    promotion: promotionOf(reply.uci),
    castle: castleOf(reply.piece, from, to),
  }
}

function wordsOfThreat(threat: EngineThreat): MoveWords {
  const from = threat.uci.slice(0, 2) as Square
  const to = threat.uci.slice(2, 4) as Square
  const piece = threat.piece ?? SAN_PIECE[threat.san.charAt(0)] ?? (threat.san.startsWith('O-O') ? 'k' : 'p')
  const capture = threat.capture ?? threat.wins
  return {
    piece,
    from,
    to,
    capture: capture?.piece,
    captureSquare: capture?.square,
    promotion: promotionOf(threat.uci),
    castle: castleOf(piece, from, to),
  }
}

/** "a Dama em h4": the piece where the move leaves it ("o roque" for castling). */
function landing(m: MoveWords): string {
  return m.castle ? 'o roque' : `${the(m.promotion ?? m.piece)} em ${m.to}`
}

/** The viewer's own move as a condition: "Se a sua Dama capturar o Peão em e5". */
function ifYou(m: MoveWords): string {
  if (m.castle) return 'Se você fizer o roque'
  const subject = theYour(m.piece)
  const becomes = m.promotion ? ` e virar ${name(m.promotion)}` : ''
  if (m.capture) return `Se ${subject} capturar ${the(m.capture)} em ${m.captureSquare ?? m.to}${becomes}`
  if (m.promotion) return `Se ${subject} chegar a ${m.to}${becomes}`
  return `Se ${subject} for para ${m.to}`
}

/**
 * The opponent's move, in the present: "a Dama das Pretas vai para h4", "o Cavalo do Calmo
 * captura a Dama". `victim` names the piece it captures.
 */
function goes(m: MoveWords, side: Side, victim: (piece: PieceSymbol, square: Square) => string): string {
  if (m.castle) return `${side.who} ${v(side, 'faz', 'fazem')} o roque`
  const subject = `${the(m.piece)} ${side.of}`
  const becomes = m.promotion ? ` e vira ${name(m.promotion)}` : ''
  if (m.capture) return `${subject} captura ${victim(m.capture, m.captureSquare ?? m.to)}${becomes}`
  return `${subject} vai para ${m.to}${becomes}`
}

/** A move that could happen, in the conditional: "a Dama capturaria o Peão em f7". */
function would(m: MoveWords, victim: (piece: PieceSymbol, square: Square) => string): string {
  if (m.castle) return 'o Rei faria o roque'
  const becomes = m.promotion ? ` e viraria ${name(m.promotion)}` : ''
  if (m.capture) return `${the(m.piece)} capturaria ${victim(m.capture, m.captureSquare ?? m.to)}${becomes}`
  return `${the(m.piece)} iria para ${m.to}${becomes}`
}

/** The hinted move, step by step: ["avance o Peão para e8", "promova-o a Dama"]. */
function adviceSteps(m: MoveWords): string[] {
  if (m.castle) return ['faça o roque']
  if (m.promotion) {
    const how = m.capture ? `capture ${the(m.capture)} em ${m.to} com o Peão` : `avance o Peão para ${m.to}`
    return [how, `promova-o a ${name(m.promotion)}`]
  }
  if (m.capture) return [`capture ${the(m.capture)} em ${m.captureSquare ?? m.to} com ${your(m.piece)}`]
  return [`leve ${your(m.piece)} para ${m.to}`]
}

/**
 * The hinted move as advice, with any steps that follow it in one list: "leve seu Cavalo para
 * f3", "leve sua Dama para h4 e dê xeque-mate", "avance o Peão para e8, promova-o a Dama e dê
 * xeque".
 */
function imperative(m: MoveWords, ...then: string[]): string {
  return list([...adviceSteps(m), ...then])
}

const plainVictim = (piece: PieceSymbol, square: Square) => `${the(piece)} em ${square}`
const yourVictim = (piece: PieceSymbol, square: Square) => `${your(piece)} em ${square}`

/** "e daria xeque-mate" / "e começaria um xeque-mate em 3 lances" */
function mateEnding(mateIn: number): string {
  return mateIn === 1 ? 'e daria xeque-mate' : `e começaria um xeque-mate em ${moveCount(mateIn)}`
}

// ---------------------------------------------------------------- reasons ("Por quê?")

/**
 * Why each target of a fork matters: in check, worth more than the attacker, or undefended.
 * Pieces of the same kind with the same reason go together ("suas Torres em a8 e e8 valem mais
 * que o Cavalo").
 */
function forkReasons(fork: Fork, targetsAreMine: boolean, side: Side): string {
  const attacker = fork.attacker.piece
  const reasons: string[] = []
  if (fork.targets.some((target) => target.piece === 'k')) {
    reasons.push(targetsAreMine ? 'seu Rei fica em xeque' : `o Rei ${side.of} fica em xeque`)
  }
  const groups = new Map<string, { piece: PieceSymbol; worth: boolean; squares: Square[] }>()
  for (const target of fork.targets) {
    if (target.piece === 'k') continue
    const worth = PIECE_VALUE[target.piece] > PIECE_VALUE[attacker]
    const key = `${target.piece}|${worth}`
    const group = groups.get(key) ?? { piece: target.piece, worth, squares: [] }
    group.squares.push(target.square)
    groups.set(key, group)
  }
  for (const { piece, worth, squares } of groups.values()) {
    const many = squares.length > 1
    const owner = many
      ? `${targetsAreMine ? (fem(piece) ? 'suas' : 'seus') : fem(piece) ? 'as' : 'os'} ${PIECE_NAME_PT_PLURAL[piece]}`
      : targetsAreMine
        ? your(piece)
        : the(piece)
    const named = `${owner} em ${list(squares)}`
    reasons.push(worth ? `${named} ${many ? 'valem' : 'vale'} mais que ${the(attacker)}` : `${named} ${many ? 'estão' : 'está'} sem defesa`)
  }
  return `${capitalize(list(reasons))}.`
}

/**
 * The new threats worth saying after a move. A fork already said what it attacks, and after a
 * capture that can be taken back (a trade) the moved piece's own threats wait for that answer.
 */
function threatsToTell(facts: MoveFacts): MoveFacts['threats'] {
  if (facts.fork) return []
  return facts.threats.filter((t) => t.target.piece !== 'k' && !(facts.recapture && t.attacker.square === facts.to))
}

/** "O Peão das Pretas em b7 pode capturar seu Bispo, e nenhuma peça sua o defende." */
function hangingReason(piece: HangingPiece, side: Side): string {
  const defence = piece.defended ? 'a defesa não basta' : `nenhuma peça sua ${it(piece.piece)} defende`
  return `${The(piece.attackerPiece)} ${side.of} em ${piece.attacker} pode capturar ${your(piece.piece)}, e ${defence}.`
}

/**
 * The engine's verdict in words. A missed forced mate is said as such (never as "1.000 pontos"),
 * and huge differences are not given as a number.
 */
function evaluationPhrase(facts: MoveFacts): string | undefined {
  if (facts.bestMate && !facts.forcesMate) {
    return `Aqui existe um xeque-mate em ${moveCount(facts.bestMate.inMoves)} para você, e esse lance deixa a chance passar.`
  }
  if (facts.evalLossCp === undefined) return undefined
  const loss = Math.round(facts.evalLossCp / 10) / 10
  if (loss < 0.5) return 'Segundo o motor, esse lance mantém a posição praticamente igual à do melhor lance.'
  if (loss >= 20) return 'Segundo o motor, esse lance deixa sua posição muito pior do que o melhor lance.'
  return `Segundo o motor, esse lance deixa sua posição cerca de ${loss.toLocaleString('pt-BR')} ${loss === 1 ? 'ponto' : 'pontos'} pior do que o melhor lance.`
}

/** What the engine expects after the move, and the material it costs along its line. */
function replyReason(facts: MoveFacts, side: Side, includeReply = true): string | undefined {
  const reply = facts.refutation
  const parts: string[] = []
  if (reply && includeReply) {
    parts.push(`Depois desse lance, o motor espera que ${side.who} ${v(side, 'responda', 'respondam')} com ${landing(wordsOfReply(reply))}.`)
  }
  if (reply && facts.expectedMaterialLoss >= 1) {
    parts.push(`Na sequência que o motor calculou, você perderia cerca de ${points(facts.expectedMaterialLoss)}.`)
  }
  return parts.length > 0 ? parts.join(' ') : undefined
}

/** After a capture that can be taken back: an even trade, or still a gain. */
function tradeReason(facts: MoveFacts, side: Side): string {
  if (!facts.recapture) return ''
  const net = facts.materialGain - facts.recapture.gain
  return net > 0
    ? `Mesmo que ${side.who} ${v(side, 'capture', 'capturem')} de volta em ${facts.to}, você sai ganhando ${points(net)}.`
    : `Se ${side.who} ${v(side, 'capturar', 'capturarem')} de volta em ${facts.to}, a troca fica equilibrada.`
}

/**
 * A capture the opponent answers later, not on the same square: along the engine's line they win
 * material back (1.e4 e5 2.Nf3 Nf6 3.Nxe5 d6 4.Nf3 Nxe4: the pawn comes back). Only with that
 * line (`refutation`): without it, the expected loss is a guess from the position alone.
 */
function comebackReason(facts: MoveFacts, side: Side): string {
  const back = facts.expectedMaterialLoss
  // A line that ends in a mate against you is not a material story, and a promotion's gain (the
  // new piece minus the Pawn) is not in the first sentence, so a net figure would not add up.
  if (!facts.refutation || facts.allowsMate || facts.promotion || back < 1) return ''
  const net = facts.materialGain - back
  const takes = `Na sequência que o motor calculou, ${side.who} ${v(side, 'recupera', 'recuperam')}`
  if (net > 0) return `${takes} ${points(back)} depois, e você ainda sai ganhando ${points(net)}.`
  if (net === 0) return `${takes} esse material depois, mas o motor ainda prefere esse lance.`
  return `Na sequência que o motor calculou, você perde ${points(back)} depois, mas o motor ainda prefere esse lance.`
}

/** "Na casa e5, sua Dama fica atacada pelo Cavalo das Pretas em c6, e a defesa não basta. …" */
function lossReason(facts: MoveFacts, reply: Refutation, side: Side): string {
  const lost = reply.capture!
  const attacker = reply.uci.slice(0, 2)
  const defence = lost.defended ? ', e a defesa não basta' : ' e sem nenhuma defesa'
  const first = `Em ${lost.square}, ${your(lost.piece)} fica ${agree(lost.piece, 'atacado', 'atacada')} ${by(reply.piece)} ${side.of} em ${attacker}${defence}.`
  const moved = facts.promotion ?? facts.piece
  const gained =
    facts.capture && facts.materialGain > 0
      ? `, e ${the(facts.capture.piece)} que ${pronoun(moved)} captura vale ${points(PIECE_VALUE[facts.capture.piece])}`
      : ''
  return `${first} ${The(lost.piece)} vale ${points(PIECE_VALUE[lost.piece])}${gained}.`
}

/**
 * "Por quê?" of a two-part message. The reason of the second part (a danger, a threat, a chance)
 * is what the player wants to know; the first part's reason comes before it when both fit in two
 * sentences.
 */
function joinReasons(first: string | undefined, second: string | undefined): string | undefined {
  if (!second) return first
  if (!first) return second
  const reasons = second.split(SENTENCE_END).filter(Boolean)
  return reasons.length >= 2 ? second : [first.split(SENTENCE_END)[0], second].join(' ')
}

const CASTLE_SQUARES: Record<Color, Record<CastleSide, { king: Square; rook: Square }>> = {
  w: { king: { king: 'g1', rook: 'f1' }, queen: { king: 'c1', rook: 'd1' } },
  b: { king: { king: 'g8', rook: 'f8' }, queen: { king: 'c8', rook: 'd8' } },
}

// ---------------------------------------------------------------- explainer

export class TemplateExplainer implements Explainer {
  narrate(facts: MoveFacts, context: NarrationContext): Promise<MentorMessage> {
    return Promise.resolve(this.narrateNow(facts, context))
  }

  warn(facts: MoveFacts, context?: PlayersContext): Promise<MentorMessage> {
    return Promise.resolve(this.warnNow(facts, context))
  }

  hint(facts: MoveFacts, context?: HintContext): Promise<MentorMessage> {
    return Promise.resolve(this.hintNow(facts, context))
  }

  lesson(facts: GameLessonFacts): Promise<MentorMessage> {
    return Promise.resolve(this.lessonNow(facts))
  }

  /**
   * Synchronous version of narrate. After the viewer's own move it tells what they did and what
   * matters now (a mate allowed, a piece left hanging, a mate threat); after the opponent's move,
   * what they did and what they threaten (or the chance it gives).
   */
  narrateNow(facts: MoveFacts, context: NarrationContext): MentorMessage {
    const viewer = context.viewer
    const mine = facts.mover === viewer
    const them = sideOf(other(viewer), context.opponentName)
    const landed = facts.promotion ?? facts.piece
    const terms: GlossaryTermId[] = []
    let tone: MessageTone = 'info'
    let why: string | undefined

    if (facts.checkmate) {
      terms.push('xeque-mate')
      if (mine) return message([`Xeque-mate com ${the(landed)} em ${facts.to}: você venceu a partida!`], 'praise', terms)
      return message(
        [
          `Xeque-mate: ${them.who} ${v(them, 'venceu', 'venceram')} com ${the(landed)} em ${facts.to}.`,
          'Vale rever os últimos lances: cada partida ensina algo novo.',
        ],
        'info',
        terms,
      )
    }
    if (facts.stalemate) {
      terms.push('afogamento')
      const text = mine
        ? `Empate por afogamento: ${them.who} não ${v(them, 'está', 'estão')} em xeque, mas não ${v(them, 'tem', 'têm')} nenhum lance permitido.`
        : 'Empate por afogamento: você não está em xeque, mas não tem nenhum lance permitido.'
      return message([text], 'info', terms)
    }
    if (facts.draw) return message(['A partida terminou empatada.'], 'info', terms)

    const myHanging = mine ? facts.hangingAfter[0] : undefined
    // The facts show the move backfires on its mover: it allows a mate or leaves a piece hanging.
    const backfires = facts.allowsMate !== undefined || facts.hangingAfter.length > 0
    // No praise for the viewer's move when it backfires or the engine judged it red.
    const risky = mine && (backfires || context.light === 'bad')
    // A check given along the way (a capture, castling or a promotion with check).
    const theyChecked = facts.check ? ` e ${v(them, 'deu', 'deram')} xeque: proteja seu Rei` : ''

    const checker = facts.check ? facts.threats.find((t) => t.target.piece === 'k')?.attacker : undefined
    let first: string
    if (facts.castle) {
      terms.push('roque')
      if (mine) {
        const gaveCheck = facts.check ? ' e deu xeque' : ''
        first = risky
          ? `Você fez o roque${gaveCheck}.`
          : `Você fez o roque${gaveCheck}: seu Rei ficou mais protegido e a Torre entrou no jogo.`
      } else if (facts.check) {
        first = `${them.Who} ${v(them, 'fez', 'fizeram')} o roque${theyChecked}.`
      } else {
        first = `${them.Who} ${v(them, 'fez', 'fizeram')} o roque${backfires ? '' : ' para proteger o Rei'}.`
      }
    } else if (facts.promotion) {
      terms.push('promocao')
      if (mine) {
        const how = facts.capture ? `capturou ${the(facts.capture.piece)} em ${facts.to}` : `chegou a ${facts.to}`
        first = `Promoção: seu Peão ${how} e virou ${name(facts.promotion)}${facts.check ? ', dando xeque' : ''}.`
      } else {
        const took = facts.capture ? `, capturando ${your(facts.capture.piece)}` : ''
        first = `${them.Who} ${v(them, 'promoveu', 'promoveram')} um Peão a ${name(facts.promotion)} em ${facts.to}${took}${facts.check ? ', com xeque no seu Rei' : ''}.`
      }
    } else if (facts.fork && !risky) {
      terms.push('garfo')
      const { attacker, targets } = facts.fork
      const pieces = targets.map((t) => t.piece)
      first = mine
        ? `Garfo: ${your(attacker.piece)} em ${attacker.square} ataca ${piecesPhrase(pieces)} ao mesmo tempo.`
        : `Garfo: ${the(attacker.piece)} ${them.of} em ${attacker.square} ataca ${piecesPhrase(pieces, 'your')} ao mesmo tempo.`
      tone = mine ? 'praise' : 'warning'
      why = forkReasons(facts.fork, !mine, them)
    } else if (facts.capture) {
      const { piece, square } = facts.capture
      first = mine
        ? `Você capturou ${a(piece)} em ${square} com ${the(facts.piece)}${facts.check ? ' e deu xeque' : ''}.`
        : `${them.Who} ${v(them, 'capturou', 'capturaram')} ${your(piece)} em ${square} com ${the(facts.piece)}${theyChecked}.`
      if (square !== facts.to) terms.push('en-passant')
      why = [`${The(piece)} vale ${points(PIECE_VALUE[piece])}.`, mine ? tradeReason(facts, them) : ''].filter(Boolean).join(' ')
    } else if (facts.check && checker) {
      terms.push('xeque')
      first = mine
        ? `Xeque: ${your(checker.piece)} em ${checker.square} ataca o Rei ${them.of}.`
        : `Xeque: ${the(checker.piece)} ${them.of} em ${checker.square} ataca seu Rei, e você precisa protegê-lo agora.`
      if (!mine) tone = 'warning'
    } else if (facts.development && !risky) {
      terms.push('desenvolvimento')
      first = mine
        ? `Bom desenvolvimento: ${your(facts.piece)} saiu para ${facts.to}, e peças fora de casa participam mais do jogo.`
        : `${them.Who} ${v(them, 'desenvolveu', 'desenvolveram')} ${the(facts.piece)} para ${facts.to}.`
    } else if (facts.centerSquares.length > 0 && facts.piece === 'p' && !risky) {
      terms.push('centro')
      first = mine
        ? `Seu Peão em ${facts.to} disputa o centro (${list(facts.centerSquares)}).`
        : `${them.Who} ${v(them, 'jogou', 'jogaram')} o Peão para ${facts.to}, disputando o centro.`
    } else {
      first = mine
        ? `Você jogou ${the(facts.piece)} para ${facts.to}.`
        : `${them.Who} ${v(them, 'jogou', 'jogaram')} ${the(facts.piece)} para ${facts.to}.`
    }
    if (facts.check && !terms.includes('xeque')) terms.push('xeque')

    // Second sentence: what matters now for the viewer.
    let second = ''
    let secondWhy: string | undefined
    if (mine) {
      const reply = facts.refutation
      const threat = context.threat?.mateIn ? context.threat : undefined
      if (facts.allowsMate) {
        tone = 'danger'
        terms.push('xeque-mate')
        const inMoves = facts.allowsMate.inMoves
        second = reply?.givesMate
          ? `Cuidado: agora ${them.who} ${v(them, 'pode', 'podem')} dar xeque-mate com ${landing(wordsOfReply(reply))}.`
          : `Cuidado: agora ${them.who} ${v(them, 'consegue', 'conseguem')} forçar um xeque-mate em ${moveCount(inMoves)}.`
        secondWhy = reply
          ? reply.givesMate
            ? `Depois do seu lance, ${goes(wordsOfReply(reply), them, yourVictim)} e dá xeque, e seu Rei não tem como escapar.`
            : `O motor calculou que, depois do seu lance, ${them.who} ${v(them, 'começa', 'começam')} com ${landing(wordsOfReply(reply))} e ${v(them, 'chega', 'chegam')} ao xeque-mate em ${moveCount(inMoves)}, seja qual for a sua defesa.`
          : undefined
      } else if (myHanging) {
        tone = 'warning'
        terms.push('peca-pendurada')
        second = `Atenção: ${your(myHanging.piece)} em ${myHanging.square} ficou ${hanging(myHanging.piece)}.`
        secondWhy = hangingReason(myHanging, them)
      } else if (context.light === 'bad') {
        tone = 'warning'
        const lost = reply?.capture
        if (reply && lost && facts.expectedMaterialLoss >= 1) {
          second = `Atenção: agora ${them.who} ${v(them, 'pode', 'podem')} capturar ${your(lost.piece)} em ${lost.square}.`
          secondWhy = lossReason(facts, reply, them)
        } else {
          second = 'Atenção: segundo o motor, havia lances bem melhores nesta posição.'
          secondWhy = evaluationPhrase(facts)
        }
      } else if (threat?.mateIn) {
        tone = 'praise'
        terms.push('xeque-mate')
        const words = wordsOfThreat(threat)
        second =
          threat.mateIn === 1
            ? `Agora você ameaça dar xeque-mate com ${landing(words)}.`
            : `Agora você ameaça um xeque-mate em ${moveCount(threat.mateIn)}, que começa com ${landing(words)}.`
        secondWhy = `Se você pudesse jogar de novo agora, ${would(words, plainVictim)} ${mateEnding(threat.mateIn)}.`
      } else {
        const created = threatsToTell(facts)[0]
        if (created) {
          tone = tone === 'info' ? 'praise' : tone
          second = `Agora você ameaça capturar ${the(created.target.piece)} em ${created.target.square}.`
          secondWhy = `${The(created.target.piece)} em ${created.target.square} não tem defesa suficiente: você ganharia ${points(created.gain)}.`
        }
      }
    } else {
      const threat = context.threat
      const ifThey = `Se ${them.who} ${v(them, 'pudesse', 'pudessem')} jogar de novo agora`
      if (threat?.mateIn) {
        tone = 'danger'
        terms.push('xeque-mate')
        const words = wordsOfThreat(threat)
        second =
          threat.mateIn === 1
            ? `Cuidado: ${them.who} ${v(them, 'ameaça', 'ameaçam')} dar xeque-mate com ${landing(words)}.`
            : `Cuidado: ${them.who} ${v(them, 'ameaça', 'ameaçam')} um xeque-mate em ${moveCount(threat.mateIn)}, que começa com ${landing(words)}.`
        secondWhy = `${ifThey}, ${would(words, yourVictim)} ${mateEnding(threat.mateIn)}.`
      } else if (threat?.wins && threat.wins.color === viewer) {
        tone = 'warning'
        second = `Cuidado: ${them.who} ${v(them, 'ameaça', 'ameaçam')} capturar ${your(threat.wins.piece)} em ${threat.wins.square}.`
        const won = threat.gain ? ` e ${v(them, 'ganharia', 'ganhariam')} ${points(threat.gain)}` : ''
        secondWhy = `${ifThey}, ${would(wordsOfThreat(threat), yourVictim)}${won}.`
      } else {
        const created = threatsToTell(facts)[0]
        const opening = facts.hangingAfter[0]
        if (created) {
          tone = 'warning'
          second = `Cuidado: agora ${the(created.attacker.piece)} ${them.of} em ${created.attacker.square} ameaça ${your(created.target.piece)} em ${created.target.square}.`
          secondWhy = `${capitalize(your(created.target.piece))} em ${created.target.square} não tem defesa suficiente: ${them.who} ${v(them, 'ganharia', 'ganhariam')} ${points(created.gain)}.`
        } else if (opening) {
          tone = 'praise'
          terms.push('peca-pendurada')
          second = `Oportunidade: ${the(opening.piece)} ${them.of} em ${opening.square} ficou ${hanging(opening.piece)}.`
          const defence = opening.defended ? 'a defesa não basta' : `nenhuma peça ${them.of} ${it(opening.piece)} defende`
          secondWhy = `${capitalize(your(opening.attackerPiece))} em ${opening.attacker} pode ${captureIt(opening.piece)}, e ${defence}.`
        } else if (facts.recapture) {
          second = `Você pode capturar de volta em ${facts.to} com ${your(facts.recapture.attackerPiece)}.`
        }
      }
    }
    return message([first, second], tone, terms, joinReasons(why, secondWhy))
  }

  /**
   * Synchronous version of warn: why the viewer's (red) move is risky, before it is played. The
   * warning dialog's title already says "Cuidado com esse lance", so no text here starts with
   * "Cuidado:" again.
   */
  warnNow(facts: MoveFacts, context: PlayersContext = {}): MentorMessage {
    const them = sideOf(other(facts.mover), context.opponentName)
    const mine = wordsOfFacts(facts)
    const terms: GlossaryTermId[] = []
    const reply = facts.refutation
    const better = facts.bestMate
      ? `Aqui existe um xeque-mate em ${moveCount(facts.bestMate.inMoves)}: tente encontrá-lo!`
      : (facts.evalLossCp ?? 0) >= 200
        ? 'Segundo o motor, você tem lances bem melhores do que um empate.'
        : ''

    if (facts.stalemate) {
      terms.push('afogamento')
      return message(
        [`Esse lance deixa o Rei ${them.of} afogado, e a partida termina empatada.`, better],
        'danger',
        terms,
        `Depois desse lance, ${them.who} não ${v(them, 'estaria', 'estariam')} em xeque, mas não ${v(them, 'teria', 'teriam')} nenhum lance permitido.`,
      )
    }
    if (facts.draw) return message(['Com esse lance, a partida termina empatada.', better], 'warning', terms)

    if (facts.allowsMate) {
      terms.push('xeque-mate')
      const inMoves = facts.allowsMate.inMoves
      const first = reply?.givesMate
        ? `Depois desse lance, ${them.who} ${v(them, 'dá', 'dão')} xeque-mate com ${landing(wordsOfReply(reply))}.`
        : `Depois desse lance, ${them.who} ${v(them, 'consegue', 'conseguem')} forçar um xeque-mate em ${moveCount(inMoves)}.`
      const why = reply
        ? reply.givesMate
          ? `${ifYou(mine)}, ${goes(wordsOfReply(reply), them, yourVictim)} e dá xeque, e seu Rei não tem como escapar.`
          : `${ifYou(mine)}, ${them.who} ${v(them, 'começa', 'começam')} com ${landing(wordsOfReply(reply))}, e o motor calculou o xeque-mate em ${moveCount(inMoves)}, seja qual for a sua defesa.`
        : undefined
      return message([first, 'Escolha outro lance para proteger seu Rei.'], 'danger', terms, why)
    }
    const lost = reply?.capture
    if (reply && lost && facts.expectedMaterialLoss >= 1) {
      const victim = lost.square === facts.to ? () => the(lost.piece) : yourVictim
      const first = `${ifYou(mine)}, ${goes(wordsOfReply(reply), them, victim)}.`
      const net = facts.expectedMaterialLoss - facts.materialGain
      const value = PIECE_VALUE[lost.piece]
      // The engine's line can win something back later (or lose more): say so, so that the
      // total never seems to contradict the lost piece's value given in "Por quê?".
      let second = ''
      if (net > 0 && net !== value) {
        second =
          facts.materialGain > 0
            ? `No fim das trocas, você perderia cerca de ${points(net)}.`
            : net < value
              ? `Na sequência que o motor calculou, você recupera uma parte depois, mas ainda perde cerca de ${points(net)}.`
              : `Na sequência que o motor calculou, você perderia cerca de ${points(net)} no total.`
      }
      return message([first, second], 'danger', terms, lossReason(facts, reply, them))
    }
    const myHanging = facts.hangingAfter[0]
    if (myHanging) {
      terms.push('peca-pendurada')
      const net = myHanging.gain - facts.materialGain
      return message(
        [
          `Esse lance deixa ${your(myHanging.piece)} em ${myHanging.square} ${hanging(myHanging.piece)}.`,
          `${capitalize(them.who)} ${v(them, 'pode', 'podem')} ${captureIt(myHanging.piece)} e ganhar ${points(net)}.`,
        ],
        'danger',
        terms,
        hangingReason(myHanging, them),
      )
    }
    if (reply?.givesCheck) {
      terms.push('xeque')
      return message(
        [`Depois desse lance, ${goes(wordsOfReply(reply), them, yourVictim)} e dá xeque no seu Rei.`, evaluationPhrase(facts) ?? ''],
        'warning',
        terms,
        replyReason(facts, them, false),
      )
    }
    return message(
      [evaluationPhrase(facts) ?? 'O motor encontrou lances bem melhores do que esse aqui.', 'Que tal procurar outro caminho?'],
      'warning',
      terms,
      replyReason(facts, them),
    )
  }

  /**
   * Synchronous version of hint. `facts` describe the engine's best move. One sentence with the
   * advice and its reason, whose only colon follows "Dica" ("Dica: leve seu Cavalo para e5 para
   * fazer um garfo, atacando a Torre e a Dama ao mesmo tempo.").
   */
  hintNow(facts: MoveFacts, context: HintContext = {}): MentorMessage {
    const them = sideOf(other(facts.mover), context.opponentName)
    const move = wordsOfFacts(facts)
    const advice = imperative(move)
    // The check the move gives is one more step: "capture o Cavalo em e5 com seu Peão e dê xeque".
    const adviceWithCheck = facts.check ? imperative(move, 'dê xeque') : advice
    const terms: GlossaryTermId[] = []
    const threat = context.threat?.mateIn ? context.threat : undefined
    const created = threatsToTell(facts)[0]
    let text: string
    let why: string | undefined

    if (facts.checkmate) {
      terms.push('xeque-mate')
      text = `Dica: ${imperative(move, 'dê xeque-mate')}!`
      why = `Depois desse lance, o Rei ${them.of} fica em xeque e não tem como escapar.`
    } else if (facts.forcesMate) {
      terms.push('xeque-mate')
      const inMoves = facts.forcesMate.inMoves
      text = `Dica: ${advice} para começar um xeque-mate em ${moveCount(inMoves)}.`
      why = `O motor calculou que, a partir desse lance, o xeque-mate vem em ${moveCount(inMoves)}, seja qual for a defesa ${them.of}.`
    } else if (threat?.mateIn) {
      terms.push('xeque-mate')
      const words = wordsOfThreat(threat)
      const aim = threat.mateIn === 1 ? `dar xeque-mate com ${landing(words)}` : `um xeque-mate em ${moveCount(threat.mateIn)}`
      text = `Dica: ${advice} para ameaçar ${aim}.`
      why = `Se você pudesse jogar de novo depois desse lance, ${would(words, plainVictim)} ${mateEnding(threat.mateIn)}.`
    } else if (facts.fork) {
      terms.push('garfo')
      const targets = facts.fork.targets.map((t) => t.piece)
      text = `Dica: ${advice} para fazer um garfo, atacando ${piecesPhrase(targets)} ao mesmo tempo.`
      why = forkReasons(facts.fork, false, them)
    } else if (facts.capture && facts.expectedMaterialLoss === 0) {
      text = `Dica: ${adviceWithCheck}, sem perder nada em troca.`
      why = `${The(facts.capture.piece)} vale ${points(PIECE_VALUE[facts.capture.piece])}, e o motor não vê como ${them.who} ${v(them, 'recupere', 'recuperem')} esse material logo em seguida.`
    } else if (facts.capture) {
      text = `Dica: ${adviceWithCheck}.`
      why = [
        `${The(facts.capture.piece)} vale ${points(PIECE_VALUE[facts.capture.piece])}.`,
        tradeReason(facts, them) || comebackReason(facts, them),
      ]
        .filter(Boolean)
        .join(' ')
    } else if (facts.promotion) {
      // Before the rescue: a Pawn that escapes by promoting was a Pawn in danger, and the rescue
      // would name the new piece ("tire sua Dama do perigo").
      terms.push('promocao')
      text = `Dica: ${adviceWithCheck}.`
      why = `${capitalize(a(facts.promotion))} vale ${points(PIECE_VALUE[facts.promotion])}, e o Peão vale só 1.`
    } else if (facts.rescued) {
      const piece = facts.rescued.piece
      text = `Dica: tire ${your(piece)} do perigo e leve-${it(piece)} para ${facts.to}.`
      why = `Em ${facts.from}, ${your(piece)} podia ser ${captured(piece)}; em ${facts.to}, ${pronoun(piece)} fica em segurança.`
    } else if (facts.check) {
      terms.push('xeque')
      text = `Dica: ${adviceWithCheck}, obrigando ${them.who} a proteger o Rei.`
      why = replyReason(facts, them)
    } else if (created) {
      text = `Dica: ${advice} para ameaçar capturar ${the(created.target.piece)} em ${created.target.square}.`
      why = `${The(created.target.piece)} em ${created.target.square} não tem defesa suficiente: você ganharia ${points(created.gain)}.`
    } else if (facts.castle) {
      terms.push('roque')
      const squares = CASTLE_SQUARES[facts.mover][facts.castle]
      // In a lost position the best move can be a castling that still allows a mate: then the
      // King is not safer. A gambit castling (4.O-O in the Two Knights leaves e4 hanging) is.
      text = facts.allowsMate
        ? 'Dica: faça o roque, o lance que o motor considera mais forte aqui.'
        : 'Dica: faça o roque para deixar seu Rei mais seguro e colocar a Torre no jogo.'
      why = `No roque, o Rei vai para ${squares.king} e a Torre, para ${squares.rook}.`
    } else if (facts.development) {
      terms.push('desenvolvimento')
      // A whole word for the glossary tooltip: in "desenvolvê-lo" it would mark only "desenvolvê".
      text = `Dica: ${advice}, um lance de desenvolvimento que coloca mais uma peça no jogo.`
      why =
        facts.centerSquares.length > 0
          ? `Em ${facts.to}, ${the(facts.piece)} também ajuda a controlar o centro (${list(facts.centerSquares)}).`
          : replyReason(facts, them)
    } else if (facts.centerSquares.length > 0) {
      terms.push('centro')
      text = `Dica: ${advice} para ajudar a controlar o centro (${list(facts.centerSquares)}).`
      why = replyReason(facts, them)
    } else {
      text = `Dica: ${advice}, o lance que o motor considera mais forte aqui.`
      why = replyReason(facts, them)
    }
    if (facts.promotion) terms.push('promocao')
    if (facts.check && !facts.checkmate) terms.push('xeque')
    return message([text], 'info', terms, why)
  }

  /**
   * Synchronous version of lesson: ONE lesson of the day for a player's private summary, picked
   * from the most instructive fact of their game (the mate received, a piece lost, a fork, a
   * mistake avoided...).
   */
  lessonNow(facts: GameLessonFacts): MentorMessage {
    const mated = facts.mated
    if (mated) {
      const after = mated.after ? `, depois que ${your(mated.after.moved)} foi para ${mated.after.to}` : ''
      return message(
        [
          `No lance ${mated.moveNumber}${after}, o adversário deu xeque-mate com ${the(mated.piece)} em ${mated.to}.`,
          'Antes de cada lance, confira se o adversário consegue atacar o seu Rei.',
        ],
        'info',
        ['xeque-mate'],
      )
    }
    const lost = facts.piecesLost[0]
    if (lost) {
      const story =
        lost.square === lost.to
          ? `No lance ${lost.moveNumber}, ${your(lost.moved)} foi para ${lost.to}, ficou ${hanging(lost.piece)} e foi ${captured(lost.piece)}.`
          : `No lance ${lost.moveNumber}, depois que ${your(lost.moved)} foi para ${lost.to}, ${your(lost.piece)} em ${lost.square} ficou ${hanging(lost.piece)} e foi ${captured(lost.piece)}.`
      return message([story, 'Antes de cada lance, confira se alguma peça sua fica sem defesa.'], 'info', ['peca-pendurada'])
    }
    const fork = facts.forks[0]
    if (fork) {
      return message(
        [
          `No lance ${fork.moveNumber}, ${your(fork.attacker)} em ${fork.to} fez um garfo: atacou ${piecesPhrase(fork.targets)} ao mesmo tempo.`,
          'Procure lances assim: atacar duas peças de uma vez costuma ganhar material.',
        ],
        'praise',
        ['garfo'],
      )
    }
    if (facts.mistakesAvoided > 0) {
      const times = facts.mistakesAvoided === 1 ? 'uma vez' : `${facts.mistakesAvoided} vezes`
      return message(
        [
          `Você trocou de lance ${times} depois de um aviso do mentor.`,
          'Parar para conferir antes de jogar é o hábito que mais ajuda a melhorar.',
        ],
        'praise',
        [],
      )
    }
    if (facts.gaveMate) {
      return message(
        [
          `Você deu xeque-mate no lance ${facts.gaveMate.moveNumber}, com ${the(facts.gaveMate.piece)} em ${facts.gaveMate.to}.`,
          'Vale rever os lances que deixaram o Rei adversário sem saída.',
        ],
        'praise',
        ['xeque-mate'],
      )
    }
    if (facts.castled) {
      return message(
        [
          `Você fez o roque no lance ${facts.castled.moveNumber} e deixou seu Rei mais protegido.`,
          'Fazer o roque cedo é um ótimo hábito.',
        ],
        'praise',
        ['roque'],
      )
    }
    if (facts.developedPieces >= 2) {
      return message(
        [
          `Você tirou ${facts.developedPieces} peças de casa (Cavalos e Bispos) logo no começo da partida.`,
          'Peças em jogo cedo ajudam na partida inteira.',
        ],
        'praise',
        ['desenvolvimento'],
      )
    }
    const { analysedMoves: analysed, goodMoves: good } = facts
    if (analysed > 0 && good > 0) {
      const verdict =
        good === analysed
          ? analysed === 1
            ? 'ele foi bom'
            : 'todos foram bons'
          : `${good} ${good === 1 ? 'foi bom' : 'foram bons'}`
      return message(
        [`O motor avaliou ${analysed} ${analysed === 1 ? 'lance seu' : 'lances seus'}: ${verdict}.`, 'Cada partida ensina algo novo.'],
        'praise',
        [],
      )
    }
    if (facts.movesPlayed === 0) return message(['Você ainda não fez nenhum lance nesta partida.'], 'info', [])
    return message(
      [
        `Você jogou ${facts.movesPlayed} ${facts.movesPlayed === 1 ? 'lance' : 'lances'} nesta partida.`,
        'Cada partida ensina algo novo: na próxima, observe também os lances do adversário.',
      ],
      'info',
      [],
    )
  }
}

/** Convenience: the explainer used by the app (swap for a ClaudeExplainer in phase 2). */
export function createExplainer(): Explainer {
  return new TemplateExplainer()
}
