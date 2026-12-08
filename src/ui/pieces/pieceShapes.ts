/**
 * Xadrezverso piece set: original geometric-minimalist shapes drawn on a 100 x 100 grid.
 *
 * The data is renderer-agnostic, so mini-boards, the CSS-3D hero or a future 3D view can reuse
 * it. Rendering recipe (PieceGlyph is the reference implementation):
 *
 * 1. `parts` are closed paths painted in order. A part may hold several overlapping sub-paths
 *    (all clockwise), which merge into one silhouette under the default nonzero fill rule.
 *    Paint each part with its fill and a stroke of 2 x PIECE_OUTLINE_WIDTH placed under the fill
 *    (`paint-order: stroke`): the visible outline is then PIECE_OUTLINE_WIDTH wide and lies
 *    outside the geometry, and later parts draw clean seams (collars, bands, base) over earlier
 *    ones. Every piece ends with the same base, PIECE_BASE.
 * 2. Optional inner light: inside each part (clipped to it), repaint the part shifted by
 *    PIECE_LIGHT_OFFSET[color] with the main fill over a "shade" fill. White pieces get a soft
 *    shade on the lower right, black pieces a rim light on the upper left (one light source).
 * 3. `lines` are open strokes, PIECE_OUTLINE_WIDTH wide with round caps, in the outline color.
 * 4. `marks` are small solid shapes in the outline color (the knight's eye and nostril).
 *
 * Visual extents, outline included: every base ends at y = 90; heights are pawn 55, rook 66,
 * knight and bishop 72, queen 82 and king 88. The knight faces left (classic orientation).
 */
import type { Color, PieceSymbol } from '../../game/types'

export const PIECE_VIEWBOX = '0 0 100 100'

/** Visible outline width, in viewBox units (lines use the same width). */
export const PIECE_OUTLINE_WIDTH = 3.2

/** Shift of the lit copy of each part: the shade shows on the side away from the light. */
export const PIECE_LIGHT_OFFSET: Readonly<Record<Color, readonly [number, number]>> = {
  w: [-3, -3],
  b: [3, 3],
}

export interface PieceShape {
  /** Closed paths painted in order (later parts overlap earlier ones). */
  readonly parts: readonly string[]
  /** Open strokes in the outline color (the bishop's slit, the knight's mane). */
  readonly lines?: readonly string[]
  /** Small solid marks in the outline color (the knight's eye and nostril). */
  readonly marks?: readonly string[]
}

// ---------- Geometry helpers (clockwise sub-paths, rounded to 2 decimals) ----------

const num = (value: number): string => String(Math.round(value * 100) / 100)

/** Rounded rectangle. */
function rect(x: number, y: number, w: number, h: number, r: number): string {
  const k = Math.min(r, w / 2, h / 2)
  const arc = `A${num(k)} ${num(k)} 0 0 1`
  return (
    `M${num(x + k)} ${num(y)}H${num(x + w - k)}${arc} ${num(x + w)} ${num(y + k)}` +
    `V${num(y + h - k)}${arc} ${num(x + w - k)} ${num(y + h)}` +
    `H${num(x + k)}${arc} ${num(x)} ${num(y + h - k)}` +
    `V${num(y + k)}${arc} ${num(x + k)} ${num(y)}Z`
  )
}

function circle(cx: number, cy: number, r: number): string {
  const arc = `A${num(r)} ${num(r)} 0 1 1`
  return `M${num(cx - r)} ${num(cy)}${arc} ${num(cx + r)} ${num(cy)}${arc} ${num(cx - r)} ${num(cy)}Z`
}

/** Polygon with softened corners (each corner is cut back by up to `r` and joined by a curve). */
function roundedPolygon(points: ReadonlyArray<readonly [number, number]>, r: number): string {
  let d = ''
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length]
    const [nx, ny] = points[(i + 1) % points.length]
    const inLength = Math.hypot(x - px, y - py)
    const outLength = Math.hypot(nx - x, ny - y)
    const kIn = Math.min(r, inLength / 2) / inLength
    const kOut = Math.min(r, outLength / 2) / outLength
    const start = `${num(x - (x - px) * kIn)} ${num(y - (y - py) * kIn)}`
    const end = `${num(x + (nx - x) * kOut)} ${num(y + (ny - y) * kOut)}`
    d += `${i === 0 ? 'M' : 'L'}${start}Q${num(x)} ${num(y)} ${end}`
  })
  return `${d}Z`
}

/**
 * Symmetric turned body: concave sides flaring from a narrow neck (top) to a wide foot
 * (bottom). `waist` (0..1) sets how long the sides stay steep before flaring out.
 */
function flare(yTop: number, topHalf: number, yBottom: number, bottomHalf: number, waist = 0.55): string {
  const h = yBottom - yTop
  const steep = yTop + h * waist
  const footY = yBottom - h * 0.08
  const pull = (bottomHalf - topHalf) * 0.35
  const left = 50 - topHalf
  const right = 50 + topHalf
  const footLeft = 50 - bottomHalf
  const footRight = 50 + bottomHalf
  return (
    `M${num(left)} ${num(yTop)}H${num(right)}` +
    `C${num(right)} ${num(steep)} ${num(footRight - pull)} ${num(footY)} ${num(footRight)} ${num(yBottom)}` +
    `H${num(footLeft)}` +
    `C${num(footLeft + pull)} ${num(footY)} ${num(left)} ${num(steep)} ${num(left)} ${num(yTop)}Z`
  )
}

// ---------- Shared parts ----------

/** The common base every piece stands on: a low pedestal whose bottom edge is at y = 90. */
export const PIECE_BASE = roundedPolygon(
  [
    [26, 78.6],
    [74, 78.6],
    [77.4, 86.8],
    [22.6, 86.8],
  ],
  3,
)

/** Slim neck flaring into the base (pawn and bishop). */
const SLIM_BODY = flare(62, 7.5, 79.5, 17)

/** Collar under the pawn's head and the bishop's mitre. */
const COLLAR = rect(36, 58.4, 28, 5.2, 2.6)

// ---------- Pieces ----------

const pawn: PieceShape = {
  parts: [SLIM_BODY, circle(50, 48.4, 10.2), COLLAR, PIECE_BASE],
}

const knight: PieceShape = {
  parts: [
    // Head and neck in one stroke: chest, throat, jaw, muzzle, face, ear and the arched mane.
    'M30 79.5C28.6 71 31.4 63.6 39.6 59.2L45 56.2C39.5 57.8 33 58.4 28 57.6C24 57 21.6 54.4 21.4 51' +
      'L21 46.4C20.8 43.6 22.2 41.6 24.8 40.2L39.5 31.2C42 29.6 44 29 46.5 28.6L53.6 21.2L59.2 29.6' +
      'C69 32.6 75.8 43 75.8 56C75.8 64.4 74.2 72.4 72.2 79.5Z',
    PIECE_BASE,
  ],
  lines: ['M63.5 35.5C68 40.5 70.6 47.5 71 56'],
  marks: [circle(41.8, 36.4, 2.4), circle(25.8, 45.8, 1.5)],
}

const bishop: PieceShape = {
  parts: [
    SLIM_BODY,
    // Mitre: an egg pointed at the top (the diagonal slit is a line).
    'M50 30.4C56 35 63.6 41 63.6 47.6C63.6 54.5 57.5 60 50 60C42.5 60 36.4 54.5 36.4 47.6' +
      'C36.4 41 44 35 50 30.4Z',
    circle(50, 25.2, 4),
    COLLAR,
    PIECE_BASE,
  ],
  lines: ['M59 38.5L49.5 48'],
}

const rook: PieceShape = {
  parts: [
    flare(46, 13.5, 79.5, 18, 0.7),
    // Turret: three merlons over a solid band.
    [27.2, 47.03, 66.86].map((x) => rect(x, 27.2, 5.94, 10, 1.2)).join('') +
      rect(27.2, 35.7, 45.6, 10.8, 2),
    rect(33, 46, 34, 4.6, 2.3),
    PIECE_BASE,
  ],
}

/** Tips of the queen's crown, each crowned by a small orb. */
const QUEEN_CROWN_TIPS: ReadonlyArray<readonly [number, number]> = [
  [25, 24.5],
  [36.5, 17.6],
  [50, 14.4],
  [63.5, 17.6],
  [75, 24.5],
]

const queen: PieceShape = {
  parts: [
    flare(48, 12.5, 79.5, 18.5),
    // Crown: five points fanning out from the band.
    'M36 45L25 24.5L35 33.5L36.5 17.6L44.5 31L50 14.4L55.5 31L63.5 17.6L65 33.5L75 24.5L64 45Z',
    QUEEN_CROWN_TIPS.map(([x, y]) => circle(x, y, 3.4)).join(''),
    rect(33.5, 43, 33, 6, 3),
    PIECE_BASE,
  ],
}

const king: PieceShape = {
  parts: [
    flare(46.5, 12.5, 79.5, 18.5),
    // Cross, drawn before the crown so the crown covers its foot.
    rect(47.4, 5.2, 5.2, 21, 1.5) + rect(41.5, 10.6, 17, 5.2, 1.5),
    // Crown: a cup with a gently domed rim.
    'M34 27.5Q50 23.5 66 27.5L61.5 42H38.5Z',
    rect(33.5, 40.5, 33, 6, 3),
    PIECE_BASE,
  ],
}

export const PIECE_SHAPES: Readonly<Record<PieceSymbol, PieceShape>> = {
  k: king,
  q: queen,
  r: rook,
  b: bishop,
  n: knight,
  p: pawn,
}

/**
 * Whole silhouette of each piece as a single path (parts merged; no seams, lines or marks).
 * Handy for masks, shadows and tiny renderings: fill it and put the stroke under the fill.
 */
export const PIECE_SILHOUETTES: Readonly<Record<PieceSymbol, string>> = {
  k: king.parts.join(''),
  q: queen.parts.join(''),
  r: rook.parts.join(''),
  b: bishop.parts.join(''),
  n: knight.parts.join(''),
  p: pawn.parts.join(''),
}
