import { memo, useId } from 'react'
import { PIECE_LIGHT_OFFSET, PIECE_OUTLINE_WIDTH, PIECE_SHAPES, PIECE_VIEWBOX } from './pieceShapes'
import type { PieceGlyphProps } from './types'
import './PieceGlyph.css'

/**
 * One chess piece of the Xadrezverso set as an inline SVG (geometry in pieceShapes.ts).
 * Colors come only from CSS (see PieceGlyph.css); the glyph is decorative unless `title` is set.
 */
export const PieceGlyph = memo(function PieceGlyph({
  type,
  color,
  size = '100%',
  title,
  className,
}: PieceGlyphProps) {
  // Unique per instance: every part clips its own inner light.
  const clipPrefix = `pg${useId().replace(/[^A-Za-z0-9_-]/g, '')}`
  const shape = PIECE_SHAPES[type]
  const [dx, dy] = PIECE_LIGHT_OFFSET[color]
  const classes = ['piece-glyph', `piece-glyph--${color}`, className].filter(Boolean).join(' ')

  return (
    <svg
      viewBox={PIECE_VIEWBOX}
      width={size}
      height={size}
      className={classes}
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        {shape.parts.map((d, i) => (
          <clipPath key={i} id={`${clipPrefix}-${i}`}>
            <path d={d} />
          </clipPath>
        ))}
      </defs>
      {shape.parts.map((d, i) => (
        <g key={i}>
          <path className="piece-glyph__part" d={d} strokeWidth={PIECE_OUTLINE_WIDTH * 2} />
          <g clipPath={`url(#${clipPrefix}-${i})`}>
            <path className="piece-glyph__light" d={d} transform={`translate(${dx} ${dy})`} />
          </g>
        </g>
      ))}
      {shape.lines?.map((d, i) => (
        <path key={`line-${i}`} className="piece-glyph__line" d={d} strokeWidth={PIECE_OUTLINE_WIDTH} />
      ))}
      {shape.marks?.map((d, i) => <path key={`mark-${i}`} className="piece-glyph__mark" d={d} />)}
    </svg>
  )
})
