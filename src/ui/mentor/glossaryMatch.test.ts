// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { analyzeMove } from '../../coach/analyzeMove'
import { TemplateExplainer } from '../../coach/TemplateExplainer'
import type { GlossaryTermId, MentorMessage } from '../../coach/types'
import { splitGlossaryTerms, type GlossarySegment } from './glossaryMatch'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
/** 1.f3 e5 2.g4: Black mates with Qh4#. */
const FOOLS_G4 = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2'
/** Italian game: White can castle. */
const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
/** The Knight on b5 forks the Rook on a8 and the King on e8 from c7. */
const FORK_CHECK = 'r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1'
/** White mates in 2 along the e-file: 1.Re8+ Rxe8 2.Qxe8#. */
const BACK_RANK = '3r2k1/5ppp/8/8/8/8/4RPPP/4Q1K1 w - - 0 1'
const BACK_RANK_ENGINE = { bestScore: { kind: 'mate' as const, moves: 2 }, moveScore: { kind: 'mate' as const, moves: 2 }, pv: ['e2e8', 'd8e8', 'e1e8'] }
/** A lone Rook against a lone King: Ra8+ checks. */
const ROOK = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1'
/** The Pawn promotes on e8 with check: the new Queen sees the King on a4 along the diagonal. */
const PROMOTION_CHECK = '8/4P3/8/8/k7/8/8/4K3 w - - 0 1'
const explainer = new TemplateExplainer()

/** "text [term:id] text" view of the segments, easy to compare. */
function render(segments: readonly GlossarySegment[]): string {
  return segments.map((s) => (s.kind === 'term' ? `[${s.text}:${s.id}]` : s.text)).join('')
}

function split(text: string, terms: GlossaryTermId[]) {
  const result = splitGlossaryTerms(text, terms)
  return { marked: render(result.segments), unmatched: result.unmatched }
}

describe('splitGlossaryTerms', () => {
  it('keeps the text intact and marks each term once', () => {
    const text = 'Cc7+: garfo! O Cavalo em c7 ataca o Rei e a Torre ao mesmo tempo. Outro garfo depois.'
    const { marked, unmatched } = split(text, ['garfo'])
    expect(marked).toBe('Cc7+: [garfo:garfo]! O Cavalo em c7 ataca o Rei e a Torre ao mesmo tempo. Outro garfo depois.')
    expect(unmatched).toEqual([])
  })

  it('finds inflected forms the explainer writes', () => {
    expect(split('Atenção: seu Bispo em a6 ficou pendurado.', ['peca-pendurada']).marked).toBe(
      'Atenção: seu Bispo em a6 ficou [pendurado:peca-pendurada].',
    )
    expect(split('Oportunidade: a Dama em d5 ficou pendurada.', ['peca-pendurada']).marked).toContain(
      '[pendurada:peca-pendurada]',
    )
    expect(split('As Pretas promoveram um Peão a Dama em a1.', ['promocao']).marked).toContain('[promoveram:promocao]')
    expect(split('Promoção! Seu Peão virou Dama em a8.', ['promocao']).marked).toContain('[Promoção:promocao]')
    expect(split('As Brancas desenvolveram o Bispo para c4.', ['desenvolvimento']).marked).toContain(
      '[desenvolveram:desenvolvimento]',
    )
    expect(split('Duas peças penduradas no centro.', ['peca-pendurada', 'centro']).marked).toBe(
      'Duas [peças penduradas:peca-pendurada] no [centro:centro].',
    )
  })

  it('marks a promotion verb with its pronoun as one word, and every other form as before', () => {
    expect(split('Dica: avance o Peão para e8 e promova-o a Dama.', ['promocao']).marked).toBe(
      'Dica: avance o Peão para e8 e [promova-o:promocao] a Dama.',
    )
    for (const word of ['promova-o', 'Promova-a', 'promovê-lo', 'promovê-la', 'promovê-los']) {
      expect(split(`Vale ${word} agora.`, ['promocao']).marked).toBe(`Vale [${word}:promocao] agora.`)
    }
    for (const word of ['promoção', 'Promoção', 'promoções', 'promover', 'promoveu', 'promoveram', 'promova']) {
      expect(split(`Vale ${word} agora.`, ['promocao']).marked).toBe(`Vale [${word}:promocao] agora.`)
    }
    // Only the pronouns o, a, lo, la (and their plurals) join the word, and only a verb takes them.
    expect(split('promova-lhe', ['promocao']).marked).toBe('[promova:promocao]-lhe')
    expect(split('promoção-o', ['promocao']).marked).toBe('[promoção:promocao]-o')
  })

  it('gives "xeque-mate" priority over the "xeque" inside it', () => {
    const { marked, unmatched } = split('Xeque-mate com Dh4#! Você venceu a partida.', ['xeque', 'xeque-mate'])
    expect(marked).toBe('[Xeque-mate:xeque-mate] com Dh4#! Você venceu a partida.')
    expect(unmatched).toEqual(['xeque'])
    expect(split('Xeque! E logo depois, xeque-mate.', ['xeque', 'xeque-mate']).marked).toBe(
      '[Xeque:xeque]! E logo depois, [xeque-mate:xeque-mate].',
    )
  })

  it('matches whole words only, ignoring case', () => {
    expect(split('Ele se concentrou no jogo.', ['centro']).unmatched).toEqual(['centro'])
    expect(split('O ROQUE protege o Rei.', ['roque']).marked).toBe('O [ROQUE:roque] protege o Rei.')
  })

  it('reports terms the sentence implies but does not spell out, in the message order', () => {
    const { marked, unmatched } = split('Você capturou um Peão em d5 com o Peão.', ['en-passant', 'xeque'])
    expect(marked).toBe('Você capturou um Peão em d5 com o Peão.')
    expect(unmatched).toEqual(['en-passant', 'xeque'])
  })

  it('ignores repeated and unknown term ids', () => {
    const terms = ['garfo', 'garfo', 'nada'] as unknown as GlossaryTermId[]
    expect(split('Um garfo!', terms)).toEqual({ marked: 'Um [garfo:garfo]!', unmatched: [] })
  })

  it('works on real explainer messages', () => {
    const fork = explainer.narrateNow(analyzeMove('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'Nc7+'), { viewer: 'w' })
    const forkSplit = splitGlossaryTerms(fork.text, fork.terms)
    expect(forkSplit.segments.some((s) => s.kind === 'term' && s.id === 'garfo')).toBe(true)
    // The check is part of the fork but not written in the sentence: it becomes a chip.
    expect(forkSplit.unmatched).toEqual(['xeque'])

    const development = explainer.narrateNow(analyzeMove(START, 'Nf3'), { viewer: 'w' })
    const developmentSplit = splitGlossaryTerms(development.text, development.terms)
    expect(developmentSplit.segments.some((s) => s.kind === 'term' && s.id === 'desenvolvimento')).toBe(true)
    expect(developmentSplit.unmatched).toEqual([])

    const hanging = explainer.narrateNow(
      analyzeMove('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Ba6'),
      { viewer: 'w' },
    )
    const hangingSplit = splitGlossaryTerms(hanging.text, hanging.terms)
    expect(hangingSplit.segments.find((s) => s.kind === 'term')).toEqual({
      kind: 'term',
      text: 'pendurado',
      id: 'peca-pendurada',
    })
    // The segments always rebuild the original text.
    expect(hangingSplit.segments.map((s) => s.text).join('')).toBe(hanging.text)
  })

  it('keeps each hint’s glossary term as a whole word the tooltip finds', () => {
    const promotion = explainer.hintNow(analyzeMove(PROMOTION_CHECK, 'e7e8q'))
    const cases: Array<[MentorMessage, GlossaryTermId, string]> = [
      [explainer.hintNow(analyzeMove(FOOLS_G4, 'Qh4#')), 'xeque-mate', 'xeque-mate'],
      [explainer.hintNow(analyzeMove(BACK_RANK, 'Re8+', BACK_RANK_ENGINE)), 'xeque-mate', 'xeque-mate'],
      [explainer.hintNow(analyzeMove(FORK_CHECK, 'Nc7+')), 'garfo', 'garfo'],
      [explainer.hintNow(analyzeMove(ITALIAN, 'O-O')), 'roque', 'roque'],
      [explainer.hintNow(analyzeMove(START, 'Nc3')), 'desenvolvimento', 'desenvolvimento'],
      [explainer.hintNow(analyzeMove(ROOK, 'Ra8+')), 'xeque', 'xeque'],
      [explainer.hintNow(analyzeMove(START, 'e4')), 'centro', 'centro'],
      [promotion, 'promocao', 'promova-o'],
      [promotion, 'xeque', 'xeque'],
    ]
    for (const [msg, id, word] of cases) {
      expect(msg.terms).toContain(id)
      const found = splitGlossaryTerms(msg.text, msg.terms).segments.filter((segment) => segment.kind === 'term')
      expect(found, msg.text).toContainEqual({ kind: 'term', text: word, id })
    }
    // A promotion with check says the check, so no chip is left over after the sentence.
    expect(splitGlossaryTerms(promotion.text, promotion.terms).unmatched).toEqual([])
  })
})
