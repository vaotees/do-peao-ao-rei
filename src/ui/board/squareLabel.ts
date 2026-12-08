/**
 * Accessible names of the board squares, in Brazilian Portuguese:
 * "e4, Cavalo branco", "e4, vazia", plus state suffixes ("selecionada", "lance possível",
 * "captura possível", the mentor halos and radar rings, "em xeque").
 */
import { PIECE_IS_FEMININE, pieceLabelPt } from '../../game/pieceInfo'
import type { Color, PieceSymbol, Square } from '../../game/types'
import type { HaloKind, RingKind } from './types'

export const HALO_LABEL_PT: Record<HaloKind, string> = {
  good: 'lance bom',
  ok: 'lance razoável',
  bad: 'lance arriscado',
  pending: 'analisando',
}

/** Radar rings. The opportunity text agrees with the piece ("capturado" / "capturada"). */
export function ringLabelPt(ring: RingKind, piece?: PieceSymbol | null): string {
  if (ring === 'danger') return 'em perigo'
  const feminine = piece ? PIECE_IS_FEMININE[piece] : true // "peça" when the piece is unknown
  return feminine ? 'pode ser capturada com vantagem' : 'pode ser capturado com vantagem'
}

export interface SquareLabelInput {
  square: Square
  piece?: { type: PieceSymbol; color: Color } | null
  selected?: boolean
  /** Destination of the selected piece. */
  target?: boolean
  halo?: HaloKind | null
  ring?: RingKind | null
  /** The king on this square is in check. */
  check?: boolean
}

export function squareLabel({ square, piece, selected, target, halo, ring, check }: SquareLabelInput): string {
  const parts: string[] = [square, piece ? pieceLabelPt(piece.type, piece.color) : 'vazia']
  if (selected) parts.push('selecionada')
  if (target) parts.push(piece ? 'captura possível' : 'lance possível')
  if (halo) parts.push(HALO_LABEL_PT[halo])
  if (ring) parts.push(ringLabelPt(ring, piece?.type))
  if (check) parts.push('em xeque')
  return parts.join(', ')
}
