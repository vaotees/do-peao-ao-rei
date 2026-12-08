/** React binding: the snapshot in state must always match the ChessGame controller. */
import { act, renderHook } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it } from 'vitest'
import { START_FEN } from './chessGame'
import type { MoveRecord } from './types'
import { useChessGame } from './useChessGame'

const PROMOTION_FEN = '8/4P3/8/8/8/8/k7/4K3 w - - 0 1'

describe('useChessGame', () => {
  it('starts from the initial position', () => {
    const { result } = renderHook(() => useChessGame())
    expect(result.current.snapshot).toMatchObject({ fen: START_FEN, turn: 'w', history: [], lastMove: null })
    expect(result.current.game.fen()).toBe(START_FEN)
  })

  it('can start from a given FEN', () => {
    const { result } = renderHook(() => useChessGame(PROMOTION_FEN))
    expect(result.current.snapshot.fen).toBe(PROMOTION_FEN)
    expect(result.current.isPromotion('e7', 'e8')).toBe(true)
  })

  it('a move updates the snapshot and returns the record', () => {
    const { result } = renderHook(() => useChessGame())
    const records: (MoveRecord | null)[] = []
    act(() => {
      records.push(result.current.move({ from: 'e2', to: 'e4' }))
    })
    expect(records[0]).toMatchObject({ san: 'e4', ply: 1 })
    const { snapshot } = result.current
    expect(snapshot.turn).toBe('b')
    expect(snapshot.lastMove).toEqual(records[0])
    expect(snapshot.history).toHaveLength(1)
    expect(snapshot.pieces).toContainEqual({ square: 'e4', type: 'p', color: 'w' })
    expect(snapshot.fen).toBe(result.current.game.fen())
  })

  it('an illegal move returns null and keeps the very same snapshot', () => {
    const { result } = renderHook(() => useChessGame())
    const before = result.current.snapshot
    const records: (MoveRecord | null)[] = []
    act(() => {
      records.push(result.current.move({ from: 'e2', to: 'e5' }))
      records.push(result.current.moveFromNotation('Nf6'))
    })
    expect(records).toEqual([null, null])
    expect(result.current.snapshot).toBe(before)
    expect(result.current.game.fen()).toBe(START_FEN)
  })

  it('moveFromNotation updates the snapshot (engine moves)', () => {
    const { result } = renderHook(() => useChessGame())
    act(() => {
      result.current.moveFromNotation('e2e4')
      result.current.moveFromNotation('c7c5')
    })
    expect(result.current.snapshot.history.map((r) => r.san)).toEqual(['e4', 'c5'])
    expect(result.current.snapshot.turn).toBe('w')
  })

  it('undo goes back and returns the undone records', () => {
    const { result } = renderHook(() => useChessGame())
    act(() => {
      result.current.move({ from: 'e2', to: 'e4' })
      result.current.move({ from: 'e7', to: 'e5' })
      result.current.move({ from: 'g1', to: 'f3' })
    })
    const undone: MoveRecord[][] = []
    act(() => {
      undone.push(result.current.undo(2))
    })
    expect(undone[0].map((r) => r.san)).toEqual(['Nf3', 'e5'])
    expect(result.current.snapshot).toMatchObject({ turn: 'b', history: [expect.objectContaining({ san: 'e4' })] })
    expect(result.current.snapshot.lastMove?.san).toBe('e4')

    act(() => {
      undone.push(result.current.undo())
    })
    expect(undone[1].map((r) => r.san)).toEqual(['e4'])
    expect(result.current.snapshot.fen).toBe(START_FEN)
  })

  it('undo with nothing to take back keeps the same snapshot', () => {
    const { result } = renderHook(() => useChessGame())
    const before = result.current.snapshot
    const undone: MoveRecord[][] = []
    act(() => {
      undone.push(result.current.undo())
    })
    expect(undone).toEqual([[]])
    expect(result.current.snapshot).toBe(before)
  })

  it('reset starts over, from the initial position or from a FEN', () => {
    const { result } = renderHook(() => useChessGame())
    act(() => {
      result.current.move({ from: 'e2', to: 'e4' })
    })
    act(() => {
      result.current.reset()
    })
    expect(result.current.snapshot).toMatchObject({ fen: START_FEN, history: [], lastMove: null })

    act(() => {
      result.current.reset(PROMOTION_FEN)
    })
    expect(result.current.snapshot.fen).toBe(PROMOTION_FEN)
    act(() => {
      result.current.move({ from: 'e7', to: 'e8' })
    })
    expect(result.current.snapshot.lastMove?.san).toBe('e8=Q')
  })

  it('legalTargets and isPromotion read the current position', () => {
    const { result } = renderHook(() => useChessGame())
    expect([...result.current.legalTargets('e2')].sort()).toEqual(['e3', 'e4'])
    act(() => {
      result.current.move({ from: 'e2', to: 'e4' })
    })
    expect(result.current.legalTargets('e2')).toEqual([])
    expect(result.current.legalTargets('e7').length).toBeGreaterThan(0)
    expect(result.current.isPromotion('e7', 'e5')).toBe(false)
  })

  it('keeps the same controller and callbacks between renders', () => {
    const { result } = renderHook(() => useChessGame())
    const first = result.current
    act(() => {
      result.current.move({ from: 'e2', to: 'e4' })
    })
    expect(result.current.snapshot).not.toBe(first.snapshot)
    expect(result.current.game).toBe(first.game)
    expect(result.current.move).toBe(first.move)
    expect(result.current.moveFromNotation).toBe(first.moveFromNotation)
    expect(result.current.undo).toBe(first.undo)
    expect(result.current.reset).toBe(first.reset)
    expect(result.current.legalTargets).toBe(first.legalTargets)
    expect(result.current.isPromotion).toBe(first.isPromotion)
  })

  it('stays consistent under StrictMode (the app renders inside it)', () => {
    const { result } = renderHook(() => useChessGame(), { wrapper: StrictMode })
    act(() => {
      result.current.move({ from: 'd2', to: 'd4' })
    })
    expect(result.current.snapshot.lastMove?.san).toBe('d4')
    expect(result.current.snapshot.fen).toBe(result.current.game.fen())
    expect(result.current.game.history()).toHaveLength(1)
  })
})
