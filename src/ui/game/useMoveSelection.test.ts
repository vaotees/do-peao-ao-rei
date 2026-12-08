import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Square } from '../../game/types'
import { useChessGame } from '../../game/useChessGame'
import { useMoveSelection, type MoveSelectionOptions } from './useMoveSelection'

/** White pawn on e7 about to promote; kings far away. */
const WHITE_PROMOTION_FEN = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'
/** Black pawn on d2 about to promote. */
const BLACK_PROMOTION_FEN = '4k3/8/8/8/8/8/3p4/K7 b - - 0 1'

afterEach(cleanup)

function setup(options: MoveSelectionOptions = {}, fen?: string) {
  const hook = renderHook(
    ({ opts }: { opts: MoveSelectionOptions }) => {
      const api = useChessGame(fen)
      const selection = useMoveSelection(api, opts)
      return { api, selection }
    },
    { initialProps: { opts: options } },
  )
  const current = () => hook.result.current
  return {
    ...hook,
    current,
    activate: (square: Square) => act(() => current().selection.onSquareActivate(square)),
    drag: (from: Square, to: Square) => act(() => current().selection.onDragMove(from, to)),
    play: (...moves: string[]) =>
      act(() => {
        for (const move of moves) expect(current().api.moveFromNotation(move)).not.toBeNull()
      }),
  }
}

const sorted = (squares: readonly string[]) => [...squares].sort()

/** Lets pending promise callbacks run inside act(). */
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))

function deferred() {
  let resolve!: (value: boolean) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<boolean>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useMoveSelection: selecting and moving', () => {
  it('starts with nothing selected and White to move', () => {
    const t = setup()
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().selection.legalTargets).toEqual([])
    expect(t.current().selection.movableColor).toBe('w')
  })

  it('selects an own piece and exposes its legal targets', () => {
    const t = setup()
    t.activate('e2')
    expect(t.current().selection.selectedSquare).toBe('e2')
    expect(sorted(t.current().selection.legalTargets)).toEqual(['e3', 'e4'])
  })

  it('moves to a target and clears the selection', () => {
    const onMove = vi.fn()
    const t = setup({ onMove })
    t.activate('e2')
    t.activate('e4')
    const { api, selection } = t.current()
    expect(api.snapshot.history.map((m) => m.san)).toEqual(['e4'])
    expect(api.snapshot.turn).toBe('b')
    expect(selection.selectedSquare).toBeNull()
    expect(selection.legalTargets).toEqual([])
    expect(selection.movableColor).toBe('b')
    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove.mock.calls[0][0]).toMatchObject({ san: 'e4', from: 'e2', to: 'e4', color: 'w' })
  })

  it('captures by activating an enemy piece that is a target', () => {
    const t = setup()
    t.play('e4', 'd5')
    t.activate('e4')
    expect(t.current().selection.legalTargets).toContain('d5')
    t.activate('d5')
    const last = t.current().api.snapshot.lastMove
    expect(last?.san).toBe('exd5')
    expect(last?.captured).toBe('p')
  })

  it('reselects when another own piece is activated', () => {
    const t = setup()
    t.activate('e2')
    t.activate('g1')
    expect(t.current().selection.selectedSquare).toBe('g1')
    expect(sorted(t.current().selection.legalTargets)).toEqual(['f3', 'h3'])
  })

  it('deselects when the same piece is activated again', () => {
    const t = setup()
    t.activate('e2')
    t.activate('e2')
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().selection.legalTargets).toEqual([])
  })

  it('deselects on a square that is not a target (empty or enemy)', () => {
    const t = setup()
    t.activate('e2')
    t.activate('e5')
    expect(t.current().selection.selectedSquare).toBeNull()
    t.activate('g1')
    t.activate('g8')
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().api.snapshot.history).toHaveLength(0)
  })

  it('lets a piece without moves be selected, with no targets', () => {
    const t = setup()
    t.activate('a1')
    expect(t.current().selection.selectedSquare).toBe('a1')
    expect(t.current().selection.legalTargets).toEqual([])
  })

  it('never selects the pieces of the side that is not to move', () => {
    const t = setup()
    t.activate('e7')
    expect(t.current().selection.selectedSquare).toBeNull()
    t.play('e4')
    t.activate('e4')
    expect(t.current().selection.selectedSquare).toBeNull()
    t.activate('e7')
    expect(t.current().selection.selectedSquare).toBe('e7')
  })

  it('resets the selection when the position changes (undo, new game)', () => {
    const t = setup()
    t.play('e4')
    t.activate('e7')
    expect(t.current().selection.selectedSquare).toBe('e7')
    act(() => {
      t.current().api.undo()
    })
    expect(t.current().selection.selectedSquare).toBeNull()
    t.activate('d2')
    act(() => t.current().api.reset())
    expect(t.current().selection.selectedSquare).toBeNull()
  })
})

describe('useMoveSelection: drag and drop', () => {
  it('plays a legal drag directly', () => {
    const t = setup()
    t.drag('g1', 'f3')
    expect(t.current().api.snapshot.lastMove?.san).toBe('Nf3')
  })

  it('ignores an illegal drag and clears the selection', () => {
    const t = setup()
    t.activate('e2')
    t.drag('g1', 'g3')
    expect(t.current().api.snapshot.history).toHaveLength(0)
    expect(t.current().selection.selectedSquare).toBeNull()
  })

  it('ignores drags of the opponent pieces', () => {
    const t = setup()
    t.drag('e7', 'e5')
    expect(t.current().api.snapshot.history).toHaveLength(0)
  })

  it('selects the piece when it is dropped back on its own square', () => {
    const t = setup()
    t.drag('b1', 'b1')
    expect(t.current().selection.selectedSquare).toBe('b1')
    expect(sorted(t.current().selection.legalTargets)).toEqual(['a3', 'c3'])
  })
})

describe('useMoveSelection: promotion', () => {
  it('opens the promotion choice instead of moving, then underpromotes to a knight', () => {
    const onMove = vi.fn()
    const t = setup({ onMove }, WHITE_PROMOTION_FEN)
    t.activate('e7')
    expect(t.current().selection.legalTargets).toEqual(['e8'])
    t.activate('e8')

    const waiting = t.current()
    expect(waiting.selection.pendingPromotion).toEqual({ from: 'e7', to: 'e8', color: 'w' })
    expect(waiting.selection.movableColor).toBeNull()
    expect(waiting.selection.selectedSquare).toBe('e7')
    expect(waiting.api.snapshot.history).toHaveLength(0)
    expect(onMove).not.toHaveBeenCalled()

    act(() => t.current().selection.choosePromotion('n'))
    const after = t.current()
    expect(after.selection.pendingPromotion).toBeNull()
    expect(after.api.snapshot.lastMove).toMatchObject({ san: 'e8=N', promotion: 'n' })
    expect(after.api.snapshot.pieces).toContainEqual({ square: 'e8', type: 'n', color: 'w' })
    expect(onMove).toHaveBeenCalledTimes(1)
  })

  it('also asks for the piece after a drag, for Black too', () => {
    const t = setup({}, BLACK_PROMOTION_FEN)
    t.drag('d2', 'd1')
    expect(t.current().selection.pendingPromotion).toEqual({ from: 'd2', to: 'd1', color: 'b' })
    act(() => t.current().selection.choosePromotion('q'))
    expect(t.current().api.snapshot.pieces).toContainEqual({ square: 'd1', type: 'q', color: 'b' })
  })

  it('cancelling keeps the pawn selected and plays nothing', () => {
    const t = setup({}, WHITE_PROMOTION_FEN)
    t.activate('e7')
    t.activate('e8')
    act(() => t.current().selection.cancelPromotion())
    const { selection, api } = t.current()
    expect(selection.pendingPromotion).toBeNull()
    expect(selection.selectedSquare).toBe('e7')
    expect(selection.movableColor).toBe('w')
    expect(api.snapshot.history).toHaveLength(0)
  })

  it('ignores board input while the promotion choice is open', () => {
    const t = setup({}, WHITE_PROMOTION_FEN)
    t.activate('e7')
    t.activate('e8')
    t.activate('e1')
    t.drag('e1', 'd1')
    expect(t.current().selection.pendingPromotion).not.toBeNull()
    expect(t.current().api.snapshot.history).toHaveLength(0)
  })
})

describe('useMoveSelection: who may move', () => {
  it('allows nothing once the game is over', () => {
    const t = setup()
    t.play('f3', 'e5', 'g4', 'Qh4#')
    expect(t.current().api.snapshot.result).toEqual({ winner: 'b', reason: 'checkmate' })
    expect(t.current().selection.movableColor).toBeNull()
    t.activate('e2')
    t.drag('e2', 'e4')
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().api.snapshot.history).toHaveLength(4)
  })

  it('restricts input to playerColors (e.g. the human against the computer)', () => {
    const t = setup({ playerColors: ['w'] })
    t.drag('e2', 'e4')
    expect(t.current().selection.movableColor).toBeNull()
    t.activate('e7')
    t.drag('e7', 'e5')
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().api.snapshot.history).toHaveLength(1)
  })

  it('locks the board while disabled and drops the selection', () => {
    const t = setup()
    t.activate('e2')
    t.rerender({ opts: { disabled: true } })
    expect(t.current().selection.selectedSquare).toBeNull()
    expect(t.current().selection.movableColor).toBeNull()
    t.activate('d2')
    expect(t.current().selection.selectedSquare).toBeNull()
  })
})

describe('useMoveSelection: beforeMove (mentor warning hook)', () => {
  it('a synchronous veto plays nothing and keeps the piece selected', () => {
    const beforeMove = vi.fn(() => false)
    const t = setup({ beforeMove })
    t.activate('e2')
    t.activate('e4')
    expect(beforeMove).toHaveBeenCalledWith({ from: 'e2', to: 'e4' })
    const { selection, api } = t.current()
    expect(api.snapshot.history).toHaveLength(0)
    expect(selection.selectedSquare).toBe('e2')
    expect(sorted(selection.legalTargets)).toEqual(['e3', 'e4'])
  })

  it('a synchronous approval plays the move', () => {
    const beforeMove = vi.fn(() => true)
    const t = setup({ beforeMove })
    t.drag('e2', 'e4')
    expect(t.current().api.snapshot.lastMove?.san).toBe('e4')
  })

  it('receives the chosen promotion piece', () => {
    const beforeMove = vi.fn(() => true)
    const t = setup({ beforeMove }, WHITE_PROMOTION_FEN)
    t.activate('e7')
    t.activate('e8')
    expect(beforeMove).not.toHaveBeenCalled()
    act(() => t.current().selection.choosePromotion('n'))
    expect(beforeMove).toHaveBeenCalledWith({ from: 'e7', to: 'e8', promotion: 'n' })
    expect(t.current().api.snapshot.lastMove?.san).toBe('e8=N')
  })

  it('waits for an async answer with input locked, then plays when approved', async () => {
    const answer = deferred()
    const beforeMove = vi.fn(() => answer.promise)
    const t = setup({ beforeMove })
    t.activate('e2')
    t.activate('e4')

    const waiting = t.current().selection
    expect(waiting.pendingMove).toEqual({ from: 'e2', to: 'e4' })
    expect(waiting.movableColor).toBeNull()
    expect(waiting.legalTargets).toEqual([])
    t.activate('d2')
    expect(t.current().api.snapshot.history).toHaveLength(0)

    answer.resolve(true)
    await flush()
    expect(t.current().api.snapshot.lastMove?.san).toBe('e4')
    expect(t.current().selection.pendingMove).toBeNull()
  })

  it('an async veto ("Escolher outro lance") keeps the piece selected', async () => {
    const answer = deferred()
    const t = setup({ beforeMove: () => answer.promise })
    t.activate('g1')
    t.activate('f3')
    answer.resolve(false)
    await flush()
    const { selection, api } = t.current()
    expect(api.snapshot.history).toHaveLength(0)
    expect(selection.pendingMove).toBeNull()
    expect(selection.selectedSquare).toBe('g1')
    expect(selection.movableColor).toBe('w')
  })

  it('a failing check never blocks the game', async () => {
    const answer = deferred()
    const t = setup({ beforeMove: () => answer.promise })
    t.drag('d2', 'd4')
    answer.reject(new Error('engine crashed'))
    await flush()
    expect(t.current().api.snapshot.lastMove?.san).toBe('d4')

    const throwing = setup({
      beforeMove: () => {
        throw new Error('boom')
      },
    })
    throwing.drag('d2', 'd4')
    expect(throwing.current().api.snapshot.lastMove?.san).toBe('d4')
  })

  it('ignores a late answer when the position changed meanwhile', async () => {
    const answer = deferred()
    const t = setup({ beforeMove: () => answer.promise })
    t.activate('e2')
    t.activate('e4')
    act(() => t.current().api.reset())
    expect(t.current().selection.pendingMove).toBeNull()
    expect(t.current().selection.movableColor).toBe('w')
    answer.resolve(true)
    await flush()
    expect(t.current().api.snapshot.history).toHaveLength(0)
  })

  it('clearSelection drops a move waiting for an answer', async () => {
    const answer = deferred()
    const t = setup({ beforeMove: () => answer.promise })
    t.drag('e2', 'e4')
    act(() => t.current().selection.clearSelection())
    expect(t.current().selection.pendingMove).toBeNull()
    answer.resolve(true)
    await flush()
    expect(t.current().api.snapshot.history).toHaveLength(0)
  })
})
