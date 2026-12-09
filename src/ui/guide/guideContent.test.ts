// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ALL_GLOSSARY_TERMS, splitGlossaryTerms } from '../mentor/glossaryMatch'
import { GUIDE_ORDER, KING_VALUE_TEXT, PIECE_GUIDE, describeDemo, pointsText } from './guideContent'
import { PIECE_DEMOS } from './pieceDemos'

const guideEntry = (name: string) => {
  const found = PIECE_GUIDE.find((piece) => piece.name === name)
  if (!found) throw new Error(`no ${name} in the guide`)
  return found
}

describe('guide content', () => {
  it('has the six pieces, named in full, in order', () => {
    expect(GUIDE_ORDER).toEqual(['k', 'q', 'r', 'b', 'n', 'p'])
    expect(PIECE_GUIDE.map((entry) => entry.name)).toEqual(['Rei', 'Dama', 'Torre', 'Bispo', 'Cavalo', 'Peão'])
  })

  it('gives each piece its value in points; the King has no price', () => {
    const values = Object.fromEntries(PIECE_GUIDE.map((entry) => [entry.name, entry.value]))
    expect(values).toEqual({
      // The King is never captured: the game ends at checkmate.
      Rei: 'não tem preço: se ele levar xeque-mate, a partida acaba',
      Dama: '9 pontos',
      Torre: '5 pontos',
      Bispo: '3 pontos',
      Cavalo: '3 pontos',
      Peão: '1 ponto',
    })
    expect(KING_VALUE_TEXT).toBe('não tem preço: se ele levar xeque-mate, a partida acaba')
    expect(KING_VALUE_TEXT).not.toMatch(/cair|capturad/)
    expect(PIECE_GUIDE.find((entry) => entry.type === 'k')?.points).toBeNull()
    expect(pointsText(1)).toBe('1 ponto')
    expect(pointsText(5)).toBe('5 pontos')
  })

  it('has a movement and one golden tip for every piece', () => {
    for (const entry of PIECE_GUIDE) {
      expect(entry.movement.length, entry.name).toBeGreaterThan(20)
      expect(entry.tip.length, entry.name).toBeGreaterThan(20)
      expect(entry.tip.endsWith('.'), entry.name).toBe(true)
    }
  })

  it('says which pieces need a free path and which one jumps', () => {
    // Dama, Torre and Bispo slide: none of them jumps over other pieces.
    for (const name of ['Dama', 'Torre', 'Bispo']) {
      expect(guideEntry(name).movement, name).toMatch(/, se o caminho estiver livre\.$/)
    }
    expect(guideEntry('Cavalo').movement).toContain('É a única peça que pula por cima das outras.')
  })

  it("explains the Pawn's double step without tying it to the game's first move", () => {
    expect(guideEntry('Peão').movement).toBe(
      'Anda uma casa para a frente; se ainda não saiu do lugar, pode andar duas. Captura uma casa na diagonal, para a frente.',
    )
    for (const text of [guideEntry('Peão').movement, describeDemo(PIECE_DEMOS.p, true), describeDemo(PIECE_DEMOS.p, false)]) {
      expect(text).not.toMatch(/primeiro lance/)
    }
  })

  it("names the Pawn's two special moves in its tip: promotion and en passant", () => {
    // Without the mentor, this card is where a player learns why a Pawn can vanish.
    expect(guideEntry('Peão').tip).toBe(
      'Se um Peão chegar à última fileira, ele vira outra peça à sua escolha, quase sempre uma Dama. O Peão também tem uma captura especial: o en passant.',
    )
  })

  it('uses glossary terms that the screen turns into toggletips', () => {
    const termsIn = (text: string) =>
      splitGlossaryTerms(text, ALL_GLOSSARY_TERMS).segments.flatMap((segment) => (segment.kind === 'term' ? [segment.id] : []))
    expect(termsIn(guideEntry('Rei').tip)).toEqual(['roque'])
    expect(termsIn(guideEntry('Rei').value)).toEqual(['xeque-mate'])
    expect(termsIn(guideEntry('Cavalo').tip)).toEqual(['centro'])
    expect(termsIn(guideEntry('Peão').tip)).toEqual(['en-passant'])
    for (const piece of PIECE_GUIDE) expect(termsIn(piece.movement), piece.name).toEqual([])
  })

  it('describes each animation with the squares it really shows', () => {
    expect(describeDemo(PIECE_DEMOS.k, true)).toBe(
      'Animação: o Rei, em d4, alcança as 8 casas ao seu redor. As casas acendem uma a uma, e o Rei vai até e5 e volta.',
    )
    expect(describeDemo(PIECE_DEMOS.q, true)).toBe(
      'Animação: a Dama, em d4, alcança as casas em linha reta e na diagonal, até a borda. As casas acendem uma a uma, e a Dama vai até d7 e volta, depois até g1 e volta.',
    )
    expect(describeDemo(PIECE_DEMOS.n, true)).toBe(
      'Animação: o Cavalo, em d4, pula em L por cima dos Peões ao seu redor e alcança 8 casas. As casas acendem uma a uma, e o Cavalo pula até e6 e volta, depois até b3 e volta.',
    )
    expect(describeDemo(PIECE_DEMOS.p, true)).toBe(
      // It never moves backward: after each trip it reappears on e2.
      'Animação: o Peão, em e2, pode avançar para e3 ou, como ainda não saiu do lugar, para e4, e pode capturar o Cavalo preto em f3, na diagonal. As casas acendem uma a uma, e o Peão vai até e4; depois reaparece em e2 e captura em f3.',
    )
  })

  it('describes the still diagram when motion is reduced', () => {
    expect(describeDemo(PIECE_DEMOS.k, false)).toBe(
      'Diagrama: o Rei, em d4, alcança as 8 casas ao seu redor. As casas que o Rei alcança estão marcadas.',
    )
    expect(describeDemo(PIECE_DEMOS.b, false)).toBe(
      'Diagrama: o Bispo, em d4, alcança as casas das suas diagonais, todas da mesma cor. As casas que o Bispo alcança estão marcadas.',
    )
    expect(describeDemo(PIECE_DEMOS.r, false)).toBe(
      'Diagrama: a Torre, em d4, alcança as casas da sua coluna e da sua fileira, até a borda. As casas que a Torre alcança estão marcadas.',
    )
    expect(describeDemo(PIECE_DEMOS.p, false)).toBe(
      'Diagrama: o Peão, em e2, pode avançar para e3 ou, como ainda não saiu do lugar, para e4, e pode capturar o Cavalo preto em f3, na diagonal. As casas que o Peão alcança estão marcadas.',
    )
  })
})
