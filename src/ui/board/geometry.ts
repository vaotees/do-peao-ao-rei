/**
 * Pure geometry of the 2D board: squares <-> screen cells (orientation-aware), hit-testing,
 * keyboard steps and the shape of the hint arrows. No chess rules live here.
 *
 * Screen cells: `col` 0 is the left edge and `row` 0 is the top edge of the board as drawn.
 */
import type { Color, Square } from '../../game/types'

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const

export interface Cell {
  col: number
  row: number
}

/** 0 for file a … 7 for file h. */
export function fileIndex(square: Square): number {
  return square.charCodeAt(0) - 97
}

/** 0 for rank 1 … 7 for rank 8. */
export function rankIndex(square: Square): number {
  return square.charCodeAt(1) - 49
}

export function squareFromIndices(file: number, rank: number): Square | null {
  if (!Number.isInteger(file) || !Number.isInteger(rank)) return null
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null
  return `${FILES[file]}${rank + 1}` as Square
}

export function squareToCell(square: Square, orientation: Color): Cell {
  const file = fileIndex(square)
  const rank = rankIndex(square)
  return orientation === 'w' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank }
}

export function cellToSquare(col: number, row: number, orientation: Color): Square | null {
  return orientation === 'w' ? squareFromIndices(col, 7 - row) : squareFromIndices(7 - col, row)
}

/** a1 is dark, h1 is light. */
export function isLightSquare(square: Square): boolean {
  return (fileIndex(square) + rankIndex(square)) % 2 === 1
}

/** The 64 squares in screen order: rows from top to bottom, each from left to right. */
export function boardRows(orientation: Color): Square[][] {
  const rows: Square[][] = []
  for (let row = 0; row < 8; row++) {
    const squares: Square[] = []
    for (let col = 0; col < 8; col++) squares.push(cellToSquare(col, row, orientation) as Square)
    rows.push(squares)
  }
  return rows
}

export interface RectLike {
  left: number
  top: number
  width: number
  height: number
}

/** Square under a viewport point, given the board rectangle (null outside the board). */
export function squareAtPoint(x: number, y: number, rect: RectLike, orientation: Color): Square | null {
  if (!(rect.width > 0) || !(rect.height > 0)) return null
  const col = Math.floor(((x - rect.left) / rect.width) * 8)
  const row = Math.floor(((y - rect.top) / rect.height) * 8)
  return cellToSquare(col, row, orientation)
}

/** Screen-relative keyboard moves (ArrowUp always goes toward the top of the screen). */
export type BoardNavigation =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'row-start'
  | 'row-end'
  | 'column-start'
  | 'column-end'
  | 'first'
  | 'last'

export function navigateSquare(square: Square, step: BoardNavigation, orientation: Color): Square {
  let { col, row } = squareToCell(square, orientation)
  switch (step) {
    case 'up':
      row -= 1
      break
    case 'down':
      row += 1
      break
    case 'left':
      col -= 1
      break
    case 'right':
      col += 1
      break
    case 'row-start':
      col = 0
      break
    case 'row-end':
      col = 7
      break
    case 'column-start':
      row = 0
      break
    case 'column-end':
      row = 7
      break
    case 'first':
      col = 0
      row = 0
      break
    case 'last':
      col = 7
      row = 7
      break
  }
  const clamp = (v: number) => Math.min(7, Math.max(0, v))
  return cellToSquare(clamp(col), clamp(row), orientation) as Square
}

/** Squared straight-line distance between two squares, in squares. */
export function squareDistance2(a: Square, b: Square): number {
  const df = fileIndex(a) - fileIndex(b)
  const dr = rankIndex(a) - rankIndex(b)
  return df * df + dr * dr
}

/** Geometry of a hint arrow in board units (one square = 1, origin at the top-left corner). */
export interface ArrowShape {
  /** Tail of the beam (just off the center of the origin square, so the piece stays visible). */
  x1: number
  y1: number
  /** End of the beam's center line (tucked under the head). */
  x2: number
  y2: number
  /** Tip of the head. */
  tipX: number
  tipY: number
  /** Tapered beam polygon (thin tail, wider toward the head), as SVG `points`. */
  beam: string
  /** Arrow head polygon, as SVG `points`. */
  head: string
}

const ARROW_START_OFFSET = 0.3
const ARROW_TIP_INSET = 0.12
const ARROW_HEAD_LENGTH = 0.4
const ARROW_HEAD_HALF_WIDTH = 0.23
/** How deep the back of the head is notched (fraction of its length). */
const ARROW_HEAD_NOTCH = 0.14
const ARROW_TAIL_HALF_WIDTH = 0.022
const ARROW_BEAM_HALF_WIDTH = 0.085

const round = (v: number) => Math.round(v * 1000) / 1000
const points = (list: Array<[number, number]>) => list.map(([x, y]) => `${round(x)},${round(y)}`).join(' ')

/** Straight arrow from the center of `from` toward the center of `to` (knight moves included). */
export function arrowShape(from: Square, to: Square, orientation: Color): ArrowShape | null {
  if (from === to) return null
  const a = squareToCell(from, orientation)
  const b = squareToCell(to, orientation)
  const ax = a.col + 0.5
  const ay = a.row + 0.5
  const bx = b.col + 0.5
  const by = b.row + 0.5
  const length = Math.hypot(bx - ax, by - ay)
  // Unit direction and its perpendicular.
  const dx = (bx - ax) / length
  const dy = (by - ay) / length
  const nx = -dy
  const ny = dx
  const x1 = ax + dx * ARROW_START_OFFSET
  const y1 = ay + dy * ARROW_START_OFFSET
  const tipX = bx - dx * ARROW_TIP_INSET
  const tipY = by - dy * ARROW_TIP_INSET
  const baseX = tipX - dx * ARROW_HEAD_LENGTH
  const baseY = tipY - dy * ARROW_HEAD_LENGTH
  const notchX = baseX + dx * ARROW_HEAD_LENGTH * ARROW_HEAD_NOTCH
  const notchY = baseY + dy * ARROW_HEAD_LENGTH * ARROW_HEAD_NOTCH
  // The beam ends inside the head, so no seam shows between them.
  const x2 = notchX + dx * 0.06
  const y2 = notchY + dy * 0.06
  return {
    x1: round(x1),
    y1: round(y1),
    x2: round(x2),
    y2: round(y2),
    tipX: round(tipX),
    tipY: round(tipY),
    beam: points([
      [x1 + nx * ARROW_TAIL_HALF_WIDTH, y1 + ny * ARROW_TAIL_HALF_WIDTH],
      [x2 + nx * ARROW_BEAM_HALF_WIDTH, y2 + ny * ARROW_BEAM_HALF_WIDTH],
      [x2 - nx * ARROW_BEAM_HALF_WIDTH, y2 - ny * ARROW_BEAM_HALF_WIDTH],
      [x1 - nx * ARROW_TAIL_HALF_WIDTH, y1 - ny * ARROW_TAIL_HALF_WIDTH],
    ]),
    head: points([
      [tipX, tipY],
      [baseX + nx * ARROW_HEAD_HALF_WIDTH, baseY + ny * ARROW_HEAD_HALF_WIDTH],
      [notchX, notchY],
      [baseX - nx * ARROW_HEAD_HALF_WIDTH, baseY - ny * ARROW_HEAD_HALF_WIDTH],
    ]),
  }
}
