/**
 * BoardView: the "Tabuleiro Vivo". A purely presentational, swappable 2D chessboard: it
 * renders its props and reports the user's intents (activate a square, drag a piece). It
 * knows no chess rules.
 *
 * Layers inside `.board-surface`, bottom to top:
 *   grid (role="grid")  squares: colors, last-move/selection tints, legal-target dots and
 *                       capture rings, coordinates; the only interactive layer
 *   fx                  mentor halos (glow), radar rings and the check glow/wave, under the
 *                       pieces so they never hide one (checkmate: the mating move lands in
 *                       slow motion, then a stronger, longer wave; see finale.ts)
 *   pieces              absolutely positioned sprites keyed by a stable identity
 *                       (pieceIdentity.ts): moves slide, captures dissolve, new pieces pop in
 *   marks               halo badges (✓ ! ✕) so the semáforo also reads without color
 *   arrows              SVG hint arrows of light
 * The dragged piece floats above everything (z-index var(--z-drag)).
 *
 * Interaction notes for the parent:
 * - Picking up a piece that is not selected calls onSquareActivate(from) first, so the parent
 *   selects it and its legal targets (and halos) show while dragging.
 * - A drop on another square calls onDragMove(from, to); the parent decides whether it is
 *   legal. If the parent does not move the piece, it glides back home.
 * - Escape cancels a drag; otherwise it activates the selected square again (deselect).
 * - A selected piece of `movableColor` with no legal targets shakes once: it cannot move now.
 */
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AnimationEvent, CSSProperties, FocusEvent, KeyboardEvent, MouseEvent } from 'react'
import type { BoardPiece, Color, PieceSymbol, Square } from '../../game/types'
import { PieceGlyph } from '../pieces/PieceGlyph'
import {
  arrowShape,
  boardRows,
  isLightSquare,
  navigateSquare,
  squareDistance2,
  squareToCell,
  type BoardNavigation,
} from './geometry'
import { diffPieces, trackPieces, type TrackedPiece } from './pieceIdentity'
import { squareLabel } from './squareLabel'
import type { BoardArrow, BoardViewProps, HaloKind, RingKind } from './types'
import { useBoardDrag } from './useBoardDrag'
import { useBoardTurn } from './useBoardTurn'
import './BoardView.css'

const DEFAULT_LABEL = 'Tabuleiro de xadrez'
const KEYBOARD_HELP =
  'Use as setas para andar pelas casas. Enter ou Espaço escolhe a peça ou a casa de destino. Esc desfaz a escolha.'
/** Removes dissolving pieces even if `animationend` never fires (hidden tab, tests). */
const LEAVE_FALLBACK_MS = 700
/** Slides longer than this (squared squares) glide instead of springing, to avoid a big overshoot. */
const LONG_SLIDE = 8

const NAV_KEYS: Partial<Record<string, BoardNavigation>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'row-start',
  End: 'row-end',
  PageUp: 'column-start',
  PageDown: 'column-end',
}

const EMPTY_HALOS: Partial<Record<Square, HaloKind>> = {}
const EMPTY_RINGS: Partial<Record<Square, RingKind>> = {}
const EMPTY_ARROWS: readonly BoardArrow[] = []
const NO_MOVES: ReadonlyMap<string, Square> = new Map()
const NO_IDS: ReadonlySet<string> = new Set()

let pieceSerial = 0
function newPieceId(piece: BoardPiece): string {
  pieceSerial += 1
  return `${piece.color}${piece.type}${pieceSerial}`
}

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ')
}

function cellStyle(col: number, row: number): CSSProperties {
  return { '--col': col, '--row': row } as CSSProperties
}

function squareStyle(square: Square, orientation: Color): CSSProperties {
  const { col, row } = squareToCell(square, orientation)
  return cellStyle(col, row)
}

function squareOf(target: EventTarget | null): Square | null {
  if (!(target instanceof Element)) return null
  return (target.closest('[data-square]')?.getAttribute('data-square') as Square | null | undefined) ?? null
}

function entriesOf<K extends string, V>(record: Partial<Record<K, V>>): Array<[K, V]> {
  return (Object.entries(record) as Array<[K, V | undefined]>).filter((entry): entry is [K, V] => entry[1] != null)
}

/* ------------------------------------------------------------------------------------------ */
/* Piece identity state                                                                        */
/* ------------------------------------------------------------------------------------------ */

interface PieceLayer {
  /** The `pieces` prop this state was derived from. */
  source: readonly BoardPiece[]
  pieces: readonly TrackedPiece[]
  /** Captured pieces, kept while they dissolve. */
  leaving: readonly TrackedPiece[]
  moved: ReadonlyMap<string, Square>
  added: ReadonlySet<string>
  transformed: ReadonlySet<string>
}

function initialLayer(pieces: readonly BoardPiece[]): PieceLayer {
  return {
    source: pieces,
    pieces: trackPieces(pieces, newPieceId),
    leaving: [],
    moved: NO_MOVES,
    added: NO_IDS,
    transformed: NO_IDS,
  }
}

function advanceLayer(layer: PieceLayer, pieces: readonly BoardPiece[]): PieceLayer {
  const diff = diffPieces(layer.pieces, pieces, newPieceId)
  if (!diff.changed) return { ...layer, source: pieces }
  return {
    source: pieces,
    pieces: diff.pieces,
    leaving: diff.removed.length ? [...layer.leaving, ...diff.removed] : layer.leaving,
    moved: diff.moved,
    added: diff.added,
    transformed: diff.transformed,
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Squares                                                                                     */
/* ------------------------------------------------------------------------------------------ */

interface BoardSquareProps {
  square: Square
  light: boolean
  label: string
  tabbable: boolean
  selected: boolean
  lastMove: boolean
  /** Legal-target marker (a halo on the square replaces it). */
  marker: 'dot' | 'capture' | null
  /** Holds a piece that can be picked up now. */
  grabbable: boolean
  /** The dragged piece is over this square. */
  dropTarget: boolean
  rankLabel: string | null
  fileLabel: string | null
}

const BoardSquare = memo(function BoardSquare({
  square,
  light,
  label,
  tabbable,
  selected,
  lastMove,
  marker,
  grabbable,
  dropTarget,
  rankLabel,
  fileLabel,
}: BoardSquareProps) {
  return (
    <div
      role="gridcell"
      className={cx(
        'board-square',
        light ? 'board-square--light' : 'board-square--dark',
        grabbable && 'board-square--grab',
        marker && 'board-square--target',
        dropTarget && 'board-square--drop',
      )}
      data-square={square}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      aria-selected={selected ? true : undefined}
    >
      {lastMove && <span className="board-tint board-tint--last" />}
      {selected && <span className="board-tint board-tint--selected" />}
      {marker === 'dot' && <span className="board-dot" />}
      {marker === 'capture' && <span className="board-capture" />}
      {rankLabel && (
        <span className="board-coord board-coord--rank" aria-hidden="true">
          {rankLabel}
        </span>
      )}
      {fileLabel && (
        <span className="board-coord board-coord--file" aria-hidden="true">
          {fileLabel}
        </span>
      )}
    </div>
  )
})

/* ------------------------------------------------------------------------------------------ */
/* Pieces                                                                                      */
/* ------------------------------------------------------------------------------------------ */

interface PieceSpriteProps {
  id: string
  type: PieceSymbol
  color: Color
  col: number
  row: number
  /** Slid to a new square in the last update (or is gliding back after a drag): stays on top. */
  moving: boolean
  /** Long slide: glide without the spring's overshoot. */
  glide: boolean
  /** New on the board, or just changed type (promotion): pops in. */
  entering: boolean
  selected: boolean
  /** Selected, but it has no legal move: a short shake says so. */
  stuck: boolean
  dragging: boolean
  touch: boolean
}

const PieceSprite = memo(function PieceSprite({
  id,
  type,
  color,
  col,
  row,
  moving,
  glide,
  entering,
  selected,
  stuck,
  dragging,
  touch,
}: PieceSpriteProps) {
  return (
    <div
      className={cx(
        'board-piece',
        moving && 'board-piece--moving',
        glide && 'board-piece--glide',
        selected && 'board-piece--selected',
        stuck && 'board-piece--stuck',
        dragging && 'board-piece--dragging',
        dragging && touch && 'board-piece--touch',
      )}
      data-piece-id={id}
      style={cellStyle(col, row)}
    >
      {/* Keyed by type: a promotion remounts the glyph so the new piece pops in. */}
      <div key={type} className={cx('board-piece-glyph', entering && 'board-piece-glyph--enter')}>
        <PieceGlyph type={type} color={color} />
      </div>
    </div>
  )
})

interface LeavingPieceProps {
  piece: TrackedPiece
  col: number
  row: number
  onLeft: (id: string) => void
}

/** A captured piece dissolving (fade + shrink + blur) on the square where it was taken. */
const LeavingPiece = memo(function LeavingPiece({ piece, col, row, onLeft }: LeavingPieceProps) {
  const handleEnd = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.animationName === 'board-piece-dissolve') onLeft(piece.id)
  }
  return (
    <div className="board-piece board-piece--leaving" style={cellStyle(col, row)} onAnimationEnd={handleEnd}>
      <div className="board-piece-glyph">
        <PieceGlyph type={piece.type} color={piece.color} />
      </div>
    </div>
  )
})

/* ------------------------------------------------------------------------------------------ */
/* Mentor marks and arrows                                                                     */
/* ------------------------------------------------------------------------------------------ */

/** Shape-coded icons, so the halos also read for color-blind players. */
function BadgeIcon({ kind }: { kind: HaloKind }) {
  return (
    <svg className="board-badge-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'good' && <path d="M6.2 12.6l3.9 3.9 7.7-8.6" />}
      {kind === 'ok' && (
        <>
          <path d="M12 6.4v7" />
          <path d="M12 17.6h.01" />
        </>
      )}
      {kind === 'bad' && <path d="M7.6 7.6l8.8 8.8M16.4 7.6l-8.8 8.8" />}
    </svg>
  )
}

interface BoardArrowsProps {
  arrows: readonly BoardArrow[]
  orientation: Color
  uid: string
}

const BoardArrows = memo(function BoardArrows({ arrows, orientation, uid }: BoardArrowsProps) {
  const shapes = arrows.flatMap((arrow) => {
    const shape = arrowShape(arrow.from, arrow.to, orientation)
    return shape ? [{ arrow, shape, id: `${uid}-${arrow.kind}-${arrow.from}${arrow.to}` }] : []
  })
  if (shapes.length === 0) return null
  return (
    <svg className="board-arrows" viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      <defs>
        {shapes.map(({ shape, id }) => (
          <linearGradient
            key={id}
            id={id}
            gradientUnits="userSpaceOnUse"
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.tipX}
            y2={shape.tipY}
          >
            <stop offset="0" className="board-arrow-stop board-arrow-stop--tail" />
            <stop offset="0.55" className="board-arrow-stop board-arrow-stop--mid" />
            <stop offset="1" className="board-arrow-stop board-arrow-stop--head" />
          </linearGradient>
        ))}
      </defs>
      {shapes.map(({ arrow, shape, id }) => (
        <g key={id} className={`board-arrow board-arrow--${arrow.kind}`}>
          {/* The beam is revealed from the tail by a growing stroke used as a mask. */}
          <mask id={`${id}-reveal`} className="board-arrow-mask" maskUnits="userSpaceOnUse" x="-1" y="-1" width="10" height="10">
            <path className="board-arrow-reveal" d={`M${shape.x1} ${shape.y1}L${shape.tipX} ${shape.tipY}`} pathLength={1} />
          </mask>
          <g mask={`url(#${id}-reveal)`}>
            <polygon className="board-arrow-beam" points={shape.beam} fill={`url(#${id})`} />
            <path className="board-arrow-flow" d={`M${shape.x1} ${shape.y1}L${shape.x2} ${shape.y2}`} pathLength={1} />
          </g>
          <polygon className="board-arrow-head" points={shape.head} />
        </g>
      ))}
    </svg>
  )
})

/* ------------------------------------------------------------------------------------------ */
/* BoardView                                                                                   */
/* ------------------------------------------------------------------------------------------ */

export function BoardView({
  pieces,
  orientation,
  selectedSquare,
  legalTargets,
  lastMove,
  checkSquare,
  checkmate = false,
  movableColor,
  overlays,
  onSquareActivate,
  onDragMove,
  label,
  focusResetKey,
  className,
}: BoardViewProps) {
  const uid = useId().replace(/[^A-Za-z0-9_-]/g, '')
  const surfaceRef = useRef<HTMLDivElement>(null)
  const gridRef = useRef<HTMLDivElement>(null)

  // Stable identities: derived from the previous picture whenever `pieces` changes.
  const [layerState, setLayerState] = useState(() => initialLayer(pieces))
  let layer = layerState
  if (layer.source !== pieces) {
    layer = advanceLayer(layer, pieces)
    setLayerState(layer)
  }

  const handleLeft = useCallback((id: string) => {
    setLayerState((state) =>
      state.leaving.some((piece) => piece.id === id)
        ? { ...state, leaving: state.leaving.filter((piece) => piece.id !== id) }
        : state,
    )
  }, [])

  const leaving = layer.leaving
  useEffect(() => {
    if (leaving.length === 0) return
    const ids = new Set(leaving.map((piece) => piece.id))
    const timer = window.setTimeout(() => {
      setLayerState((state) => ({ ...state, leaving: state.leaving.filter((piece) => !ids.has(piece.id)) }))
    }, LEAVE_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [leaving])

  // The check wave replays whenever the checked king's square appears or changes.
  const [waveState, setWaveState] = useState(() => ({ square: checkSquare, serial: checkSquare ? 1 : 0 }))
  let wave = waveState
  if (wave.square !== checkSquare) {
    wave = { square: checkSquare, serial: checkSquare ? wave.serial + 1 : wave.serial }
    setWaveState(wave)
  }

  const turning = useBoardTurn(surfaceRef, orientation)

  const pieceBySquare = useMemo(() => {
    const map = new Map<Square, TrackedPiece>()
    for (const piece of layer.pieces) map.set(piece.square, piece)
    return map
  }, [layer.pieces])

  const drag = useBoardDrag({
    surfaceRef,
    orientation,
    disabled: turning,
    draggableAt: (square) => {
      const piece = pieceBySquare.get(square)
      return piece && movableColor !== null && piece.color === movableColor ? piece.id : null
    },
    onPickUp: (from) => {
      if (from !== selectedSquare) onSquareActivate(from)
    },
    onDrop: onDragMove,
  })
  const dragging = drag.drag
  const cancelDrag = drag.cancel

  // Abort a drag when the piece can no longer be moved (turn ended, piece gone, board turning).
  useEffect(() => {
    if (!dragging) return
    const stillThere = pieceBySquare.get(dragging.from)?.id === dragging.pieceId
    if (movableColor === null || !stillThere || turning) cancelDrag()
  }, [dragging, pieceBySquare, movableColor, turning, cancelDrag])

  // Roving tabindex: exactly one square is in the tab order. A new focusResetKey (a new game)
  // forgets the last keyboard square, so the entry point follows the new orientation.
  const [focusSquareState, setFocusSquare] = useState<Square | null>(null)
  const [focusKey, setFocusKey] = useState(focusResetKey)
  let focusSquare = focusSquareState
  if (focusKey !== focusResetKey) {
    focusSquare = null
    setFocusKey(focusResetKey)
    setFocusSquare(null)
  }
  const tabSquare: Square = focusSquare ?? selectedSquare ?? (orientation === 'w' ? 'a1' : 'h8')

  const focusSquareElement = useCallback((square: Square) => {
    gridRef.current?.querySelector<HTMLElement>(`[data-square="${square}"]`)?.focus()
  }, [])

  // Squares are keyed by screen position, so turning the board keeps the focused element in
  // place: move the focus back to the square it was on.
  const focusedOrientation = useRef(orientation)
  useLayoutEffect(() => {
    if (focusedOrientation.current === orientation) return
    focusedOrientation.current = orientation
    const grid = gridRef.current
    if (grid && grid.contains(document.activeElement)) focusSquareElement(tabSquare)
  }, [orientation, tabSquare, focusSquareElement])

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (drag.consumeClick()) return
    const square = squareOf(event.target)
    if (square) onSquareActivate(square)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const square = squareOf(event.target)
    if (!square) return
    if (event.key === 'Escape') {
      if (dragging) {
        event.preventDefault()
        cancelDrag()
      } else if (selectedSquare) {
        // Activating the selected square again is how the parent drops the selection (like a
        // second click on the piece).
        event.preventDefault()
        onSquareActivate(selectedSquare)
      }
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!event.repeat) onSquareActivate(square)
      return
    }
    let step = NAV_KEYS[event.key]
    if (!step) return
    if ((event.ctrlKey || event.metaKey) && (event.key === 'Home' || event.key === 'End')) {
      step = event.key === 'Home' ? 'first' : 'last'
    }
    event.preventDefault()
    const next = navigateSquare(square, step, orientation)
    setFocusSquare(next)
    focusSquareElement(next)
  }

  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    const square = squareOf(event.target)
    if (square) setFocusSquare(square)
  }

  const rows = useMemo(() => boardRows(orientation), [orientation])
  const targets = useMemo(() => new Set(legalTargets), [legalTargets])
  const halos = overlays?.halos ?? EMPTY_HALOS
  const rings = overlays?.rings ?? EMPTY_RINGS
  const arrows = overlays?.arrows ?? EMPTY_ARROWS
  const haloList = entriesOf(halos)
  const ringList = entriesOf(rings)
  const dropSquare = drag.dropSquare
  const draggedPiece = dragging ? layer.pieces.find((piece) => piece.id === dragging.pieceId) : undefined

  return (
    <div
      className={cx(
        'board',
        turning && 'board--turning',
        dragging && 'board--dragging',
        checkmate && 'board--checkmate',
        className,
      )}
      data-orientation={orientation}
    >
      <div className="board-frame">
        <div className="board-surface" ref={surfaceRef}>
          <div
            ref={gridRef}
            className="board-grid"
            role="grid"
            aria-label={label ?? DEFAULT_LABEL}
            aria-describedby={`${uid}-help`}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            onContextMenu={(event) => event.preventDefault()}
            {...drag.handlers}
          >
            {rows.map((rowSquares, row) => (
              <div key={row} role="row" className="board-row">
                {rowSquares.map((square, col) => {
                  const piece = pieceBySquare.get(square)
                  const halo = halos[square] ?? null
                  const ring = rings[square] ?? null
                  const selected = square === selectedSquare
                  const isTarget = targets.has(square)
                  return (
                    <BoardSquare
                      key={col}
                      square={square}
                      light={isLightSquare(square)}
                      label={squareLabel({
                        square,
                        piece,
                        selected,
                        target: isTarget,
                        halo,
                        ring,
                        check: square === checkSquare,
                      })}
                      tabbable={square === tabSquare}
                      selected={selected}
                      lastMove={lastMove !== null && (square === lastMove.from || square === lastMove.to)}
                      marker={isTarget && !halo ? (piece ? 'capture' : 'dot') : null}
                      grabbable={piece !== undefined && movableColor !== null && piece.color === movableColor}
                      dropTarget={dragging !== null && square === dropSquare && square !== dragging.from}
                      rankLabel={col === 0 ? square[1] : null}
                      fileLabel={row === 7 ? square[0] : null}
                    />
                  )
                })}
              </div>
            ))}
          </div>

          <div className="board-layer board-fx" aria-hidden="true">
            {haloList.map(([square, kind]) => (
              <span
                key={`halo-${square}-${kind}`}
                className={`board-cell board-halo board-halo--${kind}`}
                style={squareStyle(square, orientation)}
              />
            ))}
            {ringList.map(([square, kind]) => (
              <span
                key={`ring-${square}-${kind}`}
                className={`board-cell board-ring board-ring--${kind}`}
                style={squareStyle(square, orientation)}
              />
            ))}
            {checkSquare && (
              <span className="board-cell board-check" style={squareStyle(checkSquare, orientation)}>
                <span key={wave.serial} className="board-check-waves">
                  <span className="board-check-wave" />
                  <span className="board-check-wave board-check-wave--echo" />
                  {checkmate && <span className="board-check-wave board-check-wave--last" />}
                </span>
              </span>
            )}
          </div>

          <div className="board-layer board-pieces" aria-hidden="true">
            {leaving.map((piece) => {
              const { col, row } = squareToCell(piece.square, orientation)
              return <LeavingPiece key={piece.id} piece={piece} col={col} row={row} onLeft={handleLeft} />
            })}
            {dragging && draggedPiece ? (
              <div className="board-piece board-piece--ghost" style={squareStyle(dragging.from, orientation)}>
                <div className="board-piece-glyph">
                  <PieceGlyph type={draggedPiece.type} color={draggedPiece.color} />
                </div>
              </div>
            ) : null}
            {layer.pieces.map((piece) => {
              const { col, row } = squareToCell(piece.square, orientation)
              const from = layer.moved.get(piece.id)
              const isDragged = dragging?.pieceId === piece.id
              const selected = piece.square === selectedSquare
              return (
                <PieceSprite
                  key={piece.id}
                  id={piece.id}
                  type={piece.type}
                  color={piece.color}
                  col={col}
                  row={row}
                  moving={from !== undefined || drag.settlingId === piece.id}
                  glide={from !== undefined && squareDistance2(from, piece.square) > LONG_SLIDE}
                  entering={layer.added.has(piece.id) || layer.transformed.has(piece.id)}
                  selected={selected}
                  stuck={selected && !isDragged && piece.color === movableColor && legalTargets.length === 0}
                  dragging={isDragged}
                  touch={isDragged && dragging?.pointerType === 'touch'}
                />
              )
            })}
          </div>

          <div className="board-layer board-marks" aria-hidden="true">
            {haloList
              .filter(([, kind]) => kind !== 'pending')
              .map(([square, kind]) => (
                <span
                  key={`badge-${square}-${kind}`}
                  className={cx('board-cell', 'board-mark', pieceBySquare.has(square) && 'board-mark--corner')}
                  style={squareStyle(square, orientation)}
                >
                  <span className={`board-badge board-badge--${kind}`}>
                    <BadgeIcon kind={kind} />
                  </span>
                </span>
              ))}
          </div>

          <BoardArrows arrows={arrows} orientation={orientation} uid={uid} />
        </div>
      </div>
      <p id={`${uid}-help`} className="visually-hidden">
        {KEYBOARD_HELP}
      </p>
    </div>
  )
}
