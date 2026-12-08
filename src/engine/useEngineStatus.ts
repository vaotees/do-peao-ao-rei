/**
 * React hooks: current status of an engine role, for the "Preparando o mentor..." indicator, and
 * how much of its download is done while it loads. Both follow the fresh instance when the engine
 * is reset (resetEngine) or the factory changes.
 */
import { useCallback, useSyncExternalStore } from 'react'
import { getEngine, subscribeEngineChanges, type EngineRole } from './engineService'
import type { Engine, EngineStatus } from './types'

const noSubscription = () => {}

/** One value read from the current engine of `role`, kept in sync with `watch`. */
function useEngineValue<T>(
  role: EngineRole,
  enabled: boolean,
  fallback: T,
  read: (engine: Engine) => T,
  watch: (engine: Engine, onChange: () => void) => () => void,
): T {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!enabled) return noSubscription
      let engine = getEngine(role)
      let unwatch = watch(engine, onChange)
      const unsubscribeChanges = subscribeEngineChanges(() => {
        const next = getEngine(role)
        if (next === engine) return
        unwatch()
        engine = next
        unwatch = watch(engine, onChange)
        onChange()
      })
      return () => {
        unsubscribeChanges()
        unwatch()
      }
    },
    // `watch` and `read` are module-level functions (stable): they never resubscribe.
    [role, enabled, watch],
  )
  const getSnapshot = useCallback(
    (): T => (enabled ? read(getEngine(role)) : fallback),
    [role, enabled, fallback, read],
  )
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

const readStatus = (engine: Engine): EngineStatus => engine.status()
const watchStatus = (engine: Engine, onChange: () => void) => engine.subscribeStatus(() => onChange())
const readProgress = (engine: Engine): number | null => engine.loadProgress?.() ?? null
const watchProgress = (engine: Engine, onChange: () => void) =>
  engine.subscribeLoadProgress?.(() => onChange()) ?? noSubscription

export function useEngineStatus(role: EngineRole, enabled = true): EngineStatus {
  return useEngineValue<EngineStatus>(role, enabled, 'idle', readStatus, watchStatus)
}

/**
 * How much of the engine's download is done (0..1) while it loads, or null when unknown (or when
 * `enabled` is false). Only meaningful while useEngineStatus says 'loading'.
 */
export function useEngineLoadProgress(role: EngineRole, enabled = true): number | null {
  return useEngineValue<number | null>(role, enabled, null, readProgress, watchProgress)
}
