/** Portuguese names, grammatical gender and point values of the pieces. */
import type { Color, PieceSymbol } from './types'

export const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
}

export const PIECE_NAME_PT: Record<PieceSymbol, string> = {
  k: 'Rei',
  q: 'Dama',
  r: 'Torre',
  b: 'Bispo',
  n: 'Cavalo',
  p: 'Peão',
}

export const PIECE_NAME_PT_PLURAL: Record<PieceSymbol, string> = {
  k: 'Reis',
  q: 'Damas',
  r: 'Torres',
  b: 'Bispos',
  n: 'Cavalos',
  p: 'Peões',
}

/** Grammatical gender in Portuguese: Dama and Torre are feminine. */
export const PIECE_IS_FEMININE: Record<PieceSymbol, boolean> = {
  k: false,
  q: true,
  r: true,
  b: false,
  n: false,
  p: false,
}

export const COLOR_NAME_PT: Record<Color, string> = { w: 'Brancas', b: 'Pretas' }

/** "branco" / "branca" / "preto" / "preta", agreeing with the piece. */
export function colorAdjectivePt(color: Color, piece: PieceSymbol): string {
  const fem = PIECE_IS_FEMININE[piece]
  if (color === 'w') return fem ? 'branca' : 'branco'
  return fem ? 'preta' : 'preto'
}

/** "Cavalo branco", "Dama preta". */
export function pieceLabelPt(piece: PieceSymbol, color: Color): string {
  return `${PIECE_NAME_PT[piece]} ${colorAdjectivePt(color, piece)}`
}

/** Definite article agreeing with the piece: "o Cavalo", "a Dama". */
export function articlePt(piece: PieceSymbol): 'o' | 'a' {
  return PIECE_IS_FEMININE[piece] ? 'a' : 'o'
}

/** Indefinite article agreeing with the piece: "um Cavalo", "uma Torre". */
export function indefiniteArticlePt(piece: PieceSymbol): 'um' | 'uma' {
  return PIECE_IS_FEMININE[piece] ? 'uma' : 'um'
}

/** Unicode filled glyphs (with U+FE0E to force text presentation) — fallback/emoji-free. */
export const PIECE_GLYPH: Record<PieceSymbol, string> = {
  k: '♚︎',
  q: '♛︎',
  r: '♜︎',
  b: '♝︎',
  n: '♞︎',
  p: '♟︎',
}
