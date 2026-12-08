// @vitest-environment node
// (No DOM on purpose: the game core must also run in a Web Worker or on a server.)
/** Portuguese piece vocabulary used by aria-labels ("e4, Cavalo branco") and the mentor. */
import { describe, expect, it } from 'vitest'
import {
  articlePt,
  colorAdjectivePt,
  indefiniteArticlePt,
  PIECE_GLYPH,
  PIECE_NAME_PT,
  PIECE_NAME_PT_PLURAL,
  PIECE_VALUE,
  pieceLabelPt,
} from './pieceInfo'
import type { PieceSymbol } from './types'

const ALL_PIECES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p']

describe('pieceInfo', () => {
  it.each([
    ['k', 'w', 'Rei branco'],
    ['q', 'w', 'Dama branca'],
    ['r', 'w', 'Torre branca'],
    ['b', 'w', 'Bispo branco'],
    ['n', 'w', 'Cavalo branco'],
    ['p', 'w', 'Peão branco'],
    ['k', 'b', 'Rei preto'],
    ['q', 'b', 'Dama preta'],
    ['r', 'b', 'Torre preta'],
    ['b', 'b', 'Bispo preto'],
    ['n', 'b', 'Cavalo preto'],
    ['p', 'b', 'Peão preto'],
  ] as const)('labels %s/%s as "%s"', (piece, color, label) => {
    expect(pieceLabelPt(piece, color)).toBe(label)
  })

  it('agrees articles and adjectives with the gender of each piece', () => {
    expect(ALL_PIECES.map(articlePt)).toEqual(['o', 'a', 'a', 'o', 'o', 'o'])
    expect(ALL_PIECES.map(indefiniteArticlePt)).toEqual(['um', 'uma', 'uma', 'um', 'um', 'um'])
    expect(colorAdjectivePt('w', 'q')).toBe('branca')
    expect(colorAdjectivePt('b', 'n')).toBe('preto')
  })

  it('has singular and plural names for every piece', () => {
    expect(ALL_PIECES.map((p) => PIECE_NAME_PT[p])).toEqual(['Rei', 'Dama', 'Torre', 'Bispo', 'Cavalo', 'Peão'])
    expect(ALL_PIECES.map((p) => PIECE_NAME_PT_PLURAL[p])).toEqual([
      'Reis',
      'Damas',
      'Torres',
      'Bispos',
      'Cavalos',
      'Peões',
    ])
  })

  it('uses the classic point values', () => {
    expect(PIECE_VALUE).toEqual({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 })
  })

  it('forces text presentation (U+FE0E) on the Unicode glyphs, so no emoji is shown', () => {
    for (const piece of ALL_PIECES) {
      const glyph = PIECE_GLYPH[piece]
      expect(glyph).toHaveLength(2)
      expect(glyph.endsWith('︎')).toBe(true)
    }
    expect(ALL_PIECES.map((p) => PIECE_GLYPH[p].codePointAt(0))).toEqual([
      0x265a, 0x265b, 0x265c, 0x265d, 0x265e, 0x265f,
    ])
  })
})
