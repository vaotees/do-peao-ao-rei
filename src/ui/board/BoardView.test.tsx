import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Chess } from 'chess.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { piecesOf } from '../../game/chessGame'
import type { Square } from '../../game/types'
import { BoardView } from './BoardView'
import type { BoardViewProps } from './types'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const START = piecesOf(new Chess())

function setup(overrides: Partial<BoardViewProps> = {}) {
  let props: BoardViewProps = {
    pieces: START,
    orientation: 'w',
    selectedSquare: null,
    legalTargets: [],
    lastMove: null,
    checkSquare: null,
    movableColor: 'w',
    onSquareActivate: vi.fn(),
    onDragMove: vi.fn(),
    label: 'Tabuleiro',
    ...overrides,
  }
  const utils = render(<BoardView {...props} />)
  const update = (next: Partial<BoardViewProps>) => {
    props = { ...props, ...next }
    utils.rerender(<BoardView {...props} />)
  }
  return { ...utils, props, update }
}

function square(name: Square): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-square="${name}"]`)
  if (!element) throw new Error(`square ${name} not rendered`)
  return element
}

/** The piece sprite currently drawn on a screen cell (dissolving pieces excluded). */
function spriteAt(container: HTMLElement, col: number, row: number): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('.board-piece:not(.board-piece--leaving):not(.board-piece--ghost)')].find(
    (el) => el.style.getPropertyValue('--col') === String(col) && el.style.getPropertyValue('--row') === String(row),
  )
}

function after(moves: string[], fen?: string) {
  const chess = new Chess(fen)
  for (const move of moves) chess.move(move)
  return piecesOf(chess)
}

describe('BoardView: structure and accessibility', () => {
  it('renders a labelled 8×8 grid with named squares', () => {
    setup()
    expect(screen.getByRole('grid', { name: 'Tabuleiro' })).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(8)
    const cells = screen.getAllByRole('gridcell')
    expect(cells).toHaveLength(64)
    expect(cells[0].getAttribute('aria-label')).toBe('a8, Torre preta')
    expect(square('e2').getAttribute('aria-label')).toBe('e2, Peão branco')
    expect(square('e4').getAttribute('aria-label')).toBe('e4, vazia')
  })

  it('draws the board from Black’s side when orientation is b', () => {
    setup({ orientation: 'b' })
    const cells = screen.getAllByRole('gridcell')
    expect(cells[0].getAttribute('aria-label')).toBe('h1, Torre branca')
    expect(cells[63].getAttribute('aria-label')).toBe('a8, Torre preta')
  })

  it('shows coordinates on the edge squares, orientation-aware', () => {
    const { container, update } = setup()
    const ranks = [...container.querySelectorAll('.board-coord--rank')].map((el) => el.textContent)
    const files = [...container.querySelectorAll('.board-coord--file')].map((el) => el.textContent)
    expect(ranks).toEqual(['8', '7', '6', '5', '4', '3', '2', '1'])
    expect(files).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])
    update({ orientation: 'b' })
    expect([...container.querySelectorAll('.board-coord--file')].map((el) => el.textContent)).toEqual([
      'h',
      'g',
      'f',
      'e',
      'd',
      'c',
      'b',
      'a',
    ])
  })

  it('keeps exactly one square in the tab order (roving tabindex)', () => {
    const { update } = setup()
    const tabbable = () => screen.getAllByRole('gridcell').filter((cell) => cell.tabIndex === 0)
    expect(tabbable().map((cell) => cell.dataset.square)).toEqual(['a1'])
    update({ selectedSquare: 'g1' })
    expect(tabbable().map((cell) => cell.dataset.square)).toEqual(['g1'])
  })

  it('forgets the keyboard square when focusResetKey changes (a new game as Black)', () => {
    const { update } = setup({ focusResetKey: 1 })
    const tabbable = () => screen.getAllByRole('gridcell').filter((cell) => cell.tabIndex === 0)
    square('a1').focus()
    fireEvent.keyDown(square('a1'), { key: 'ArrowRight' })
    expect(tabbable().map((cell) => cell.dataset.square)).toEqual(['b1'])

    // Same game, board turned: the keyboard square is kept.
    update({ orientation: 'b' })
    expect(tabbable().map((cell) => cell.dataset.square)).toEqual(['b1'])

    // New game with Black at the bottom: the entry point is Black's bottom-left corner (h8).
    update({ focusResetKey: 2 })
    expect(tabbable().map((cell) => cell.dataset.square)).toEqual(['h8'])
  })

  it('moves the focus with the arrow keys, by screen direction', () => {
    const { update } = setup()
    square('e2').focus()
    fireEvent.keyDown(square('e2'), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(square('e3'))
    fireEvent.keyDown(square('e3'), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(square('d3'))
    fireEvent.keyDown(square('d3'), { key: 'End' })
    expect(document.activeElement).toBe(square('h3'))
    expect(square('h3').tabIndex).toBe(0)

    update({ orientation: 'b' })
    fireEvent.keyDown(square('h3'), { key: 'ArrowUp' })
    expect(document.activeElement).toBe(square('h2'))
  })

  it('activates squares with Enter, Space and clicks', () => {
    const { props } = setup()
    fireEvent.keyDown(square('e2'), { key: 'Enter' })
    fireEvent.keyDown(square('e4'), { key: ' ' })
    fireEvent.click(square('g1'))
    expect(props.onSquareActivate).toHaveBeenNthCalledWith(1, 'e2')
    expect(props.onSquareActivate).toHaveBeenNthCalledWith(2, 'e4')
    expect(props.onSquareActivate).toHaveBeenNthCalledWith(3, 'g1')
  })

  it('drops the selection with Escape (and does nothing without one)', () => {
    const { props, update } = setup()
    fireEvent.keyDown(square('e2'), { key: 'Escape' })
    expect(props.onSquareActivate).not.toHaveBeenCalled()
    update({ selectedSquare: 'e2', legalTargets: ['e3', 'e4'] })
    fireEvent.keyDown(square('e4'), { key: 'Escape' })
    expect(props.onSquareActivate).toHaveBeenCalledTimes(1)
    expect(props.onSquareActivate).toHaveBeenCalledWith('e2')
  })

  it('shakes a selected piece that has no legal move', () => {
    const { container, update } = setup({ selectedSquare: 'a1', legalTargets: [] })
    expect(spriteAt(container, 0, 7)?.classList.contains('board-piece--stuck')).toBe(true)
    update({ selectedSquare: 'g1', legalTargets: ['f3', 'h3'] })
    expect(container.querySelector('.board-piece--stuck')).toBeNull()
    // Not on a read-only board (a move waiting for an answer, the other side to play...).
    update({ selectedSquare: 'a1', legalTargets: [], movableColor: null })
    expect(container.querySelector('.board-piece--stuck')).toBeNull()
  })

  it('describes selection, legal targets, mentor layers and check in the labels', () => {
    const pieces = after(['e4', 'd5'])
    setup({
      pieces,
      selectedSquare: 'e4',
      legalTargets: ['e5', 'd5'],
      checkSquare: null,
      overlays: {
        halos: { e5: 'good' },
        rings: { d5: 'opportunity', e4: 'danger' },
      },
    })
    expect(square('e4').getAttribute('aria-label')).toBe('e4, Peão branco, selecionada, em perigo')
    expect(square('e4').getAttribute('aria-selected')).toBe('true')
    expect(square('e2').hasAttribute('aria-selected')).toBe(false)
    expect(square('e5').getAttribute('aria-label')).toBe('e5, vazia, lance possível, lance bom')
    expect(square('d5').getAttribute('aria-label')).toBe(
      'd5, Peão preto, captura possível, pode ser capturado com vantagem',
    )
  })

  it('draws dots and capture rings, and a halo replaces the dot on its square', () => {
    const pieces = after(['e4', 'd5'])
    setup({
      pieces,
      selectedSquare: 'e4',
      legalTargets: ['e5', 'd5'],
      overlays: { halos: { e5: 'ok' } },
    })
    expect(square('e5').querySelector('.board-dot')).toBeNull()
    expect(square('d5').querySelector('.board-capture')).not.toBeNull()
    expect(document.querySelectorAll('.board-halo--ok')).toHaveLength(1)
    expect(document.querySelector('.board-badge--ok')).not.toBeNull()
  })

  it('shows a badge only for decided halos and a pending halo without icon', () => {
    setup({ overlays: { halos: { e4: 'pending', d4: 'bad', f4: 'good' } } })
    expect(document.querySelectorAll('.board-halo')).toHaveLength(3)
    expect(document.querySelectorAll('.board-badge')).toHaveLength(2)
    expect(square('e4').getAttribute('aria-label')).toBe('e4, vazia, analisando')
  })

  it('announces check and replays the wave when the checked square changes', () => {
    const { container, update } = setup()
    expect(container.querySelector('.board-check')).toBeNull()
    update({ checkSquare: 'e1' })
    const firstWave = container.querySelector('.board-check-waves')
    expect(firstWave).not.toBeNull()
    expect(square('e1').getAttribute('aria-label')).toBe('e1, Rei branco, em xeque')
    update({ checkSquare: null })
    expect(container.querySelector('.board-check')).toBeNull()
    update({ checkSquare: 'e8' })
    const secondWave = container.querySelector('.board-check-waves')
    expect(secondWave).not.toBeNull()
    expect(secondWave).not.toBe(firstWave)
  })

  it('plays a checkmate as its finale: slow motion and one more, stronger wave', () => {
    const fools = ['f3', 'e5', 'g4']
    const { container, update } = setup({ pieces: after(fools) })
    update({ pieces: after([...fools, 'Qh4#']), lastMove: { from: 'd8', to: 'h4' }, checkSquare: 'e1', checkmate: true })
    expect(container.querySelector('.board')?.classList.contains('board--checkmate')).toBe(true)
    expect(container.querySelectorAll('.board-check-wave')).toHaveLength(3)
    // The Queen keeps its element: it slides (slowly, by the stylesheet) to h4.
    expect(spriteAt(container, 7, 4)?.classList.contains('board-piece--moving')).toBe(true)
    // A plain check has the usual two waves, and no finale.
    update({ pieces: after(fools), checkmate: false, checkSquare: null })
    update({ checkSquare: 'e1' })
    expect(container.querySelector('.board')?.classList.contains('board--checkmate')).toBe(false)
    expect(container.querySelectorAll('.board-check-wave')).toHaveLength(2)
  })

  it('renders hint arrows as an SVG layer', () => {
    const { container } = setup({ overlays: { arrows: [{ from: 'g1', to: 'f3', kind: 'hint' }] } })
    expect(container.querySelectorAll('.board-arrows .board-arrow--hint')).toHaveLength(1)
    expect(container.querySelector('.board-arrows')?.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('BoardView: piece identity and animation hooks', () => {
  it('keeps the same element when a piece moves, so it can slide', () => {
    const { container, update } = setup()
    const pawn = spriteAt(container, 4, 6) // e2
    expect(pawn).toBeDefined()
    update({ pieces: after(['e4']) })
    expect(spriteAt(container, 4, 4)).toBe(pawn) // same DOM node, now on e4
    expect(pawn?.classList.contains('board-piece--moving')).toBe(true)
  })

  it('keeps every piece element when the board is flipped', () => {
    const { container, update } = setup()
    const before = [...container.querySelectorAll<HTMLElement>('.board-piece')]
    const ids = before.map((el) => el.dataset.pieceId)
    update({ orientation: 'b' })
    const afterFlip = [...container.querySelectorAll<HTMLElement>('.board-piece')]
    expect(afterFlip.map((el) => el.dataset.pieceId)).toEqual(ids)
    expect(afterFlip[0]).toBe(before[0])
    // The white king (e1) is now drawn on the top row.
    const king = spriteAt(container, 3, 0)
    expect(king).toBeDefined()
  })

  it('lets a captured piece dissolve before removing it', () => {
    vi.useFakeTimers()
    const { container, update } = setup({ pieces: after(['e4', 'd5']) })
    update({ pieces: after(['e4', 'd5', 'exd5']) })
    expect(container.querySelectorAll('.board-piece--leaving')).toHaveLength(1)
    act(() => {
      vi.advanceTimersByTime(800)
    })
    expect(container.querySelectorAll('.board-piece--leaving')).toHaveLength(0)
    expect(container.querySelectorAll('.board-piece')).toHaveLength(31)
  })

  it('pops in a piece restored by an undo', () => {
    const { container, update } = setup({ pieces: after(['e4', 'd5', 'exd5']) })
    expect(container.querySelector('.board-piece-glyph--enter')).toBeNull()
    update({ pieces: after(['e4', 'd5']) })
    expect(container.querySelectorAll('.board-piece-glyph--enter')).toHaveLength(1)
  })
})

describe('BoardView: drag and drop', () => {
  const BOARD = 400

  function mockSurface(container: HTMLElement) {
    const surface = container.querySelector<HTMLElement>('.board-surface')!
    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: BOARD,
      height: BOARD,
      right: BOARD,
      bottom: BOARD,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    return surface
  }

  /** Center of a square in viewport pixels (white at the bottom). */
  function center(name: Square): { clientX: number; clientY: number } {
    const file = name.charCodeAt(0) - 97
    const rank = Number(name[1])
    const size = BOARD / 8
    return { clientX: file * size + size / 2, clientY: (8 - rank) * size + size / 2 }
  }

  const pointer = { pointerId: 7, isPrimary: true, button: 0, pointerType: 'mouse' }
  /** While its button is held, a mouse reports it on every event (`buttons`), as browsers do. */
  const press = { ...pointer, buttons: 1 }

  it('drags a piece to another square and reports the move', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(grid, { ...press, clientX: center('e2').clientX, clientY: center('e2').clientY - 20 })
    // Picking up an unselected piece selects it first.
    expect(props.onSquareActivate).toHaveBeenCalledWith('e2')
    expect(container.querySelector('.board-piece--dragging')).not.toBeNull()
    expect(container.querySelector('.board-piece--ghost')).not.toBeNull()
    fireEvent.pointerMove(grid, { ...press, ...center('e4') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('e4') })
    expect(props.onDragMove).toHaveBeenCalledWith('e2', 'e4')
    // The click that follows the drag must not activate a square.
    fireEvent.click(square('e4'))
    expect(props.onSquareActivate).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    // A later, real click works again.
    fireEvent.click(square('e4'))
    expect(props.onSquareActivate).toHaveBeenCalledTimes(2)
  })

  it('treats a press without movement as a click', () => {
    const { container, props } = setup()
    mockSurface(container)
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(square('e2'), { ...press, clientX: center('e2').clientX + 2, clientY: center('e2').clientY })
    fireEvent.pointerUp(square('e2'), { ...pointer, ...center('e2') })
    fireEvent.click(square('e2'))
    expect(props.onDragMove).not.toHaveBeenCalled()
    expect(props.onSquareActivate).toHaveBeenCalledTimes(1)
    expect(props.onSquareActivate).toHaveBeenCalledWith('e2')
  })

  it('cancels a drop outside the board or on the same square', () => {
    const { container, props } = setup({ selectedSquare: 'g1' })
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('g1'), { ...press, ...center('g1') })
    fireEvent.pointerMove(grid, { ...press, clientX: 600, clientY: 600 })
    fireEvent.pointerUp(grid, { ...pointer, clientX: 600, clientY: 600 })
    fireEvent.pointerDown(square('g1'), { ...press, ...center('g1') })
    fireEvent.pointerMove(grid, { ...press, clientX: center('g1').clientX + 10, clientY: center('g1').clientY })
    fireEvent.pointerUp(grid, { ...pointer, ...center('g1') })
    expect(props.onDragMove).not.toHaveBeenCalled()
    // Already selected: picking it up does not toggle the selection.
    expect(props.onSquareActivate).not.toHaveBeenCalled()
  })

  it('does not drag pieces of the other color, nor anything when the board is read-only', () => {
    const { container, props, update } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('e7'), { ...press, ...center('e7') })
    fireEvent.pointerMove(grid, { ...press, ...center('e5') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('e5') })
    update({ movableColor: null })
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(grid, { ...press, ...center('e4') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('e4') })
    expect(props.onDragMove).not.toHaveBeenCalled()
    expect(container.querySelector('.board-square--grab')).toBeNull()
  })

  it('puts the piece back when Escape is pressed mid-drag', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(grid, { ...press, ...center('e3') })
    expect(container.querySelector('.board-piece--dragging')).not.toBeNull()
    fireEvent.keyDown(square('e2'), { key: 'Escape' })
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    fireEvent.pointerUp(grid, { ...pointer, ...center('e4') })
    expect(props.onDragMove).not.toHaveBeenCalled()
  })

  it('forgets a press released off the board, so it never drags that piece later', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    // Press the g1 Knight at the board's edge and throw the pointer off the board at once:
    // the release lands on the page, not on the board.
    fireEvent.pointerDown(square('g1'), { ...press, clientX: center('g1').clientX, clientY: 397 })
    fireEvent.pointerMove(document.body, { ...press, clientX: center('g1').clientX, clientY: 430 })
    fireEvent.pointerUp(document.body, { ...pointer, clientX: center('g1').clientX, clientY: 430 })
    // Hovering over the board afterwards lifts nothing.
    fireEvent.pointerMove(grid, { ...pointer, ...center('c5') })
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    // The next drag moves the piece that was actually pressed.
    fireEvent.pointerDown(square('c2'), { ...press, ...center('c2') })
    fireEvent.pointerMove(grid, { ...press, ...center('c3') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('c3') })
    expect(props.onDragMove).toHaveBeenCalledTimes(1)
    expect(props.onDragMove).toHaveBeenCalledWith('c2', 'c3')
    expect(props.onSquareActivate).not.toHaveBeenCalledWith('g1')
  })

  it('drops a press whose release never arrived once the pointer moves with the button up', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('g1'), { ...press, ...center('g1') })
    // No pointerup at all (released outside the window); the mouse comes back with no button down.
    fireEvent.pointerMove(grid, { ...pointer, ...center('f3') })
    fireEvent.pointerMove(grid, { ...pointer, ...center('c5') })
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    expect(props.onSquareActivate).not.toHaveBeenCalled()
    // A later click elsewhere is a plain click, never a drop of the Knight.
    fireEvent.pointerDown(square('f3'), { ...press, ...center('f3') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('f3') })
    fireEvent.click(square('f3'))
    expect(props.onDragMove).not.toHaveBeenCalled()
    expect(props.onSquareActivate).toHaveBeenCalledWith('f3')
  })

  it('lets a new press replace one whose release was missed', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('g1'), { ...press, ...center('g1') })
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(grid, { ...press, ...center('e3') })
    expect(container.querySelector('.board-piece--dragging')).not.toBeNull()
    fireEvent.pointerMove(grid, { ...press, ...center('e4') })
    fireEvent.pointerUp(grid, { ...pointer, ...center('e4') })
    expect(props.onDragMove).toHaveBeenCalledTimes(1)
    expect(props.onDragMove).toHaveBeenCalledWith('e2', 'e4')
  })

  it('puts a lifted piece back when its release lands outside the board', () => {
    const { container, props } = setup()
    mockSurface(container)
    const grid = screen.getByRole('grid')
    fireEvent.pointerDown(square('e2'), { ...press, ...center('e2') })
    fireEvent.pointerMove(grid, { ...press, ...center('e3') })
    expect(container.querySelector('.board-piece--dragging')).not.toBeNull()
    // Without pointer capture the release can land on the page.
    fireEvent.pointerUp(document.body, { ...pointer, clientX: 600, clientY: 600 })
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    fireEvent.pointerMove(grid, { ...pointer, ...center('e4') })
    expect(container.querySelector('.board-piece--dragging')).toBeNull()
    expect(props.onDragMove).not.toHaveBeenCalled()
  })
})
