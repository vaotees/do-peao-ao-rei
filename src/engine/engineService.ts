/**
 * Lazily created engines shared by the whole app. Created on first use only, so the
 * Stockfish download starts when a feature actually needs it.
 *  - "analysis": always full strength. Used only for the local player's private help
 *    (traffic light, hint, thermometer, warnings, narration). Its results never leave the device.
 *  - "opponent": plays the computer's moves with a limited Skill Level.
 */
import { createStockfishEngine } from './stockfish'
import type { Engine } from './types'

export type EngineRole = 'analysis' | 'opponent'
export type EngineFactory = (role: EngineRole) => Engine

const defaultFactory: EngineFactory = (role) => createStockfishEngine(role)
let factory: EngineFactory = defaultFactory
const instances = new Map<EngineRole, Engine>()
const changeListeners = new Set<() => void>()

function notifyChange(): void {
  for (const listener of [...changeListeners]) listener()
}

export function getEngine(role: EngineRole): Engine {
  let engine = instances.get(role)
  if (!engine) {
    engine = factory(role)
    instances.set(role, engine)
  }
  return engine
}

/**
 * Throws the engine of `role` away (e.g. "Tentar de novo" after it failed to load): its searches
 * are rejected and its worker is stopped. The next getEngine(role) creates a fresh one.
 */
export function resetEngine(role: EngineRole): void {
  const engine = instances.get(role)
  if (!engine) return
  instances.delete(role)
  engine.dispose()
  notifyChange()
}

/** Replaces the engine factory (tests, or a fallback engine). Disposes existing instances. */
export function setEngineFactory(next: EngineFactory | null): void {
  for (const engine of instances.values()) engine.dispose()
  instances.clear()
  factory = next ?? defaultFactory
  notifyChange()
}

/**
 * Called whenever engine instances are thrown away (resetEngine, setEngineFactory), so status
 * subscribers can follow the fresh instance. Returns an unsubscribe function.
 */
export function subscribeEngineChanges(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}
