import { describe, expect, it } from 'vitest'
import {
  arrowShape,
  boardRows,
  cellToSquare,
  isLightSquare,
  navigateSquare,
  squareAtPoint,
  squareToCell,
} from './geometry'

describe('board geometry', () => {
  it('maps squares to screen cells for both orientations', () => {
    expect(squareToCell('a1', 'w')).toEqual({ col: 0, row: 7 })
    expect(squareToCell('h8', 'w')).toEqual({ col: 7, row: 0 })
    expect(squareToCell('a1', 'b')).toEqual({ col: 7, row: 0 })
    expect(squareToCell('e4', 'b')).toEqual({ col: 3, row: 3 })
    expect(cellToSquare(0, 7, 'w')).toBe('a1')
    expect(cellToSquare(0, 7, 'b')).toBe('h8')
    expect(cellToSquare(8, 0, 'w')).toBeNull()
  })

  it('lists the squares in screen order', () => {
    const white = boardRows('w')
    expect(white[0][0]).toBe('a8')
    expect(white[7][7]).toBe('h1')
    const black = boardRows('b')
    expect(black[0][0]).toBe('h1')
    expect(black[7][7]).toBe('a8')
    expect(white.flat()).toHaveLength(64)
  })

  it('colors a1 dark and h1 light', () => {
    expect(isLightSquare('a1')).toBe(false)
    expect(isLightSquare('h1')).toBe(true)
    expect(isLightSquare('e4')).toBe(true)
    expect(isLightSquare('d4')).toBe(false)
  })

  it('hit-tests points against the board rectangle', () => {
    const rect = { left: 100, top: 50, width: 400, height: 400 }
    expect(squareAtPoint(101, 51, rect, 'w')).toBe('a8')
    expect(squareAtPoint(499, 449, rect, 'w')).toBe('h1')
    expect(squareAtPoint(101, 51, rect, 'b')).toBe('h1')
    expect(squareAtPoint(99, 60, rect, 'w')).toBeNull()
    expect(squareAtPoint(300, 451, rect, 'w')).toBeNull()
  })

  it('navigates by screen direction, respecting orientation and the edges', () => {
    expect(navigateSquare('e2', 'up', 'w')).toBe('e3')
    expect(navigateSquare('e2', 'up', 'b')).toBe('e1')
    expect(navigateSquare('e2', 'left', 'w')).toBe('d2')
    expect(navigateSquare('e2', 'left', 'b')).toBe('f2')
    expect(navigateSquare('a8', 'up', 'w')).toBe('a8')
    expect(navigateSquare('c3', 'row-end', 'w')).toBe('h3')
    expect(navigateSquare('c3', 'column-start', 'w')).toBe('c8')
    expect(navigateSquare('c3', 'first', 'b')).toBe('h1')
    expect(navigateSquare('c3', 'last', 'b')).toBe('a8')
  })

  it('builds a hint arrow between square centers that ends with a head', () => {
    const shape = arrowShape('e2', 'e4', 'w')!
    // e2 center = (4.5, 6.5), e4 center = (4.5, 4.5): a vertical arrow pointing up.
    expect(shape.x1).toBeCloseTo(4.5)
    expect(shape.y1).toBeCloseTo(6.2)
    expect(shape.tipX).toBeCloseTo(4.5)
    expect(shape.tipY).toBeCloseTo(4.62)
    expect(shape.y2).toBeGreaterThan(shape.tipY)
    expect(shape.head.split(' ')).toHaveLength(4)
    expect(shape.beam.split(' ')).toHaveLength(4)
    expect(arrowShape('e2', 'e2', 'w')).toBeNull()
    // Flipped board: the same arrow points down.
    const flipped = arrowShape('e2', 'e4', 'b')!
    expect(flipped.tipY).toBeGreaterThan(flipped.y1)
  })
})
