import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getEngine, resetEngine, setEngineFactory, subscribeEngineChanges } from './engineService'
import { installFakeEngines, type FakeEngines } from './FakeEngine'
import { useEngineLoadProgress, useEngineStatus } from './useEngineStatus'

let fakes: FakeEngines | null = null

afterEach(() => {
  cleanup()
  fakes?.restore()
  fakes = null
})

describe('engine service', () => {
  it('creates one engine per role, on first use', () => {
    fakes = installFakeEngines()
    expect(fakes.created.opponent).toHaveLength(0)
    const opponent = getEngine('opponent')
    expect(getEngine('opponent')).toBe(opponent)
    expect(getEngine('analysis')).not.toBe(opponent)
    expect(fakes.created.opponent).toEqual([opponent])
  })

  it('resetEngine disposes the engine and the next call creates a fresh one', () => {
    fakes = installFakeEngines()
    const first = getEngine('opponent')
    const analysis = getEngine('analysis')
    const onChange = vi.fn()
    const unsubscribe = subscribeEngineChanges(onChange)
    resetEngine('opponent')
    unsubscribe()
    expect(fakes.created.opponent[0].disposed).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
    const second = getEngine('opponent')
    expect(second).not.toBe(first)
    // The other role is left alone.
    expect(getEngine('analysis')).toBe(analysis)
    expect(fakes.created.analysis[0].disposed).toBe(false)
  })

  it('resetEngine does nothing for an engine that was never created', () => {
    fakes = installFakeEngines()
    const onChange = vi.fn()
    const unsubscribe = subscribeEngineChanges(onChange)
    resetEngine('opponent')
    unsubscribe()
    expect(onChange).not.toHaveBeenCalled()
    expect(fakes.created.opponent).toHaveLength(0)
  })

  it('setEngineFactory disposes every engine and notifies', () => {
    fakes = installFakeEngines()
    getEngine('opponent')
    const onChange = vi.fn()
    const unsubscribe = subscribeEngineChanges(onChange)
    setEngineFactory(null)
    unsubscribe()
    expect(fakes.created.opponent[0].disposed).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})

describe('useEngineStatus', () => {
  it('reports the status and follows a fresh engine after resetEngine', () => {
    fakes = installFakeEngines((engine) => {
      engine.autoLoad = false
    })
    const { result } = renderHook(() => useEngineStatus('opponent'))
    expect(result.current).toBe('idle')
    const first = fakes.latest('opponent')!
    act(() => {
      void first.init().catch(() => {})
    })
    expect(result.current).toBe('loading')
    act(() => first.failLoading())
    expect(result.current).toBe('error')

    act(() => resetEngine('opponent'))
    expect(result.current).toBe('idle')
    const second = fakes.latest('opponent')!
    expect(second).not.toBe(first)
    act(() => {
      void second.init()
      second.finishLoading()
    })
    expect(result.current).toBe('ready')
  })

  it('does not create the engine while disabled', () => {
    fakes = installFakeEngines()
    const { result } = renderHook(() => useEngineStatus('opponent', false))
    expect(result.current).toBe('idle')
    expect(fakes.created.opponent).toHaveLength(0)
  })
})

describe('useEngineLoadProgress', () => {
  it('reports how much is downloaded and follows a fresh engine after resetEngine', () => {
    fakes = installFakeEngines((engine) => {
      engine.autoLoad = false
    })
    const { result } = renderHook(() => useEngineLoadProgress('opponent'))
    expect(result.current).toBeNull()
    const first = fakes.latest('opponent')!
    act(() => first.reportProgress(0.45))
    expect(result.current).toBe(0.45)
    act(() => resetEngine('opponent'))
    expect(result.current).toBeNull()
    act(() => fakes!.latest('opponent')!.reportProgress(0.1))
    expect(result.current).toBe(0.1)
  })

  it('stays null and creates nothing while disabled', () => {
    fakes = installFakeEngines()
    const { result } = renderHook(() => useEngineLoadProgress('opponent', false))
    expect(result.current).toBeNull()
    expect(fakes.created.opponent).toHaveLength(0)
  })
})
