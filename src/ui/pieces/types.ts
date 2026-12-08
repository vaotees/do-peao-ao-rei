import type { Color, PieceSymbol } from '../../game/types'

export interface PieceGlyphProps {
  type: PieceSymbol
  color: Color
  /** CSS size (width = height). Defaults to 100% of the parent. */
  size?: number | string
  /** Accessible name. When omitted the glyph is decorative (aria-hidden). */
  title?: string
  className?: string
}
