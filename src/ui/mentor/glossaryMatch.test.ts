// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { analyzeMove } from '../../coach/analyzeMove'
import { TemplateExplainer } from '../../coach/TemplateExplainer'
import type { GlossaryTermId } from '../../coach/types'
import { splitGlossaryTerms, type GlossarySegment } from './glossaryMatch'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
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
})
