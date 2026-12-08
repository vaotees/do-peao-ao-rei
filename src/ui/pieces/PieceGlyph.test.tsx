import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { pieceLabelPt } from '../../game/pieceInfo'
import type { Color, PieceSymbol } from '../../game/types'
import { PieceGlyph } from './PieceGlyph'
import { PIECE_BASE, PIECE_SHAPES, PIECE_SILHOUETTES } from './pieceShapes'

const TYPES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p']
const COLORS: Color[] = ['w', 'b']
const ALL = COLORS.flatMap((color) => TYPES.map((type) => ({ type, color })))

afterEach(cleanup)

describe('PieceGlyph', () => {
  it('renders all 12 pieces as inline SVG with the base and color classes', () => {
    for (const { type, color } of ALL) {
      const { container, unmount } = render(<PieceGlyph type={type} color={color} />)
      const svg = container.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg!.getAttribute('viewBox')).toBe('0 0 100 100')
      expect(svg!.classList.contains('piece-glyph')).toBe(true)
      expect(svg!.classList.contains(`piece-glyph--${color}`)).toBe(true)
      expect(svg!.querySelectorAll('path.piece-glyph__part')).toHaveLength(PIECE_SHAPES[type].parts.length)
      unmount()
    }
  })

  it('draws the details that tell the pieces apart', () => {
    const { container: knight } = render(<PieceGlyph type="n" color="w" />)
    expect(knight.querySelectorAll('.piece-glyph__mark').length).toBeGreaterThan(0) // eye
    const { container: bishop } = render(<PieceGlyph type="b" color="b" />)
    expect(bishop.querySelectorAll('.piece-glyph__line').length).toBeGreaterThan(0) // slit
  })

  it('has an accessible name when a title is given', () => {
    for (const { type, color } of ALL) {
      const label = pieceLabelPt(type, color)
      const { unmount } = render(<PieceGlyph type={type} color={color} title={label} />)
      const img = screen.getByRole('img', { name: label })
      expect(img.getAttribute('aria-hidden')).toBeNull()
      unmount()
    }
    render(<PieceGlyph type="n" color="w" title={pieceLabelPt('n', 'w')} />)
    expect(screen.getByRole('img', { name: 'Cavalo branco' })).toBeTruthy()
  })

  it('is decorative (aria-hidden, no role) without a title', () => {
    for (const { type, color } of ALL) {
      const { container, unmount } = render(<PieceGlyph type={type} color={color} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.getAttribute('role')).toBeNull()
      expect(svg.getAttribute('aria-label')).toBeNull()
      expect(screen.queryByRole('img')).toBeNull()
      unmount()
    }
  })

  it('passes className through and applies the size', () => {
    const { container } = render(<PieceGlyph type="q" color="b" className="board-piece" size={48} />)
    const svg = container.querySelector('svg')!
    expect(svg.classList.contains('board-piece')).toBe(true)
    expect(svg.classList.contains('piece-glyph')).toBe(true)
    expect(svg.classList.contains('piece-glyph--b')).toBe(true)
    expect(svg.getAttribute('width')).toBe('48')
    expect(svg.getAttribute('height')).toBe('48')

    const { container: fluid } = render(<PieceGlyph type="q" color="b" />)
    expect(fluid.querySelector('svg')!.getAttribute('width')).toBe('100%')
  })

  it('keeps clip-path ids unique and resolvable across instances', () => {
    const { container } = render(
      <>
        {ALL.map(({ type, color }) => (
          <PieceGlyph key={color + type} type={type} color={color} />
        ))}
        <PieceGlyph type="k" color="w" />
      </>,
    )
    const ids = [...container.querySelectorAll('clipPath')].map((clip) => clip.id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
    for (const svg of container.querySelectorAll('svg')) {
      for (const group of svg.querySelectorAll('[clip-path]')) {
        const id = /^url\(#(.+)\)$/.exec(group.getAttribute('clip-path') ?? '')?.[1]
        expect(id).toBeTruthy()
        expect(svg.querySelector(`clipPath[id="${id}"]`)).not.toBeNull()
      }
    }
  })
})

describe('pieceShapes', () => {
  it('gives every piece well-formed paths standing on the common base', () => {
    for (const type of TYPES) {
      const { parts, lines = [], marks = [] } = PIECE_SHAPES[type]
      expect(parts.at(-1)).toBe(PIECE_BASE)
      for (const d of [...parts, ...lines, ...marks]) {
        expect(d).toMatch(/^M[\d.]/)
        expect(d).not.toMatch(/NaN|undefined|Infinity/)
      }
      for (const d of [...parts, ...marks]) expect(d.endsWith('Z')).toBe(true)
    }
  })

  it('has a distinct silhouette for each piece', () => {
    const silhouettes = TYPES.map((type) => PIECE_SILHOUETTES[type])
    expect(new Set(silhouettes).size).toBe(TYPES.length)
  })
})
