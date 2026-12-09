/**
 * The computer opponent. When it is the computer's turn (and the game goes on), asks the
 * "opponent" engine for a move with the personality's strength (chooseComputerMove) and plays it
 * with moveFromNotation. Stockfish runs in a Web Worker, so the page never freezes meanwhile.
 *
 * - The engine starts loading as soon as a computer game starts, even if the human moves first,
 *   and gets "ucinewgame" at every new game (`gameId` changes).
 * - While it loads, `progress` says how much of the engine is downloaded, and `slowLoading` turns
 *   true after SLOW_LOADING_MS (the screen may then offer another way to play).
 * - A reply never comes faster than the personality's minThinkMs, so it does not feel instant.
 * - The search is aborted when the position changes (undo, new game), when the configuration
 *   changes and on unmount (callers that change the game outside React, like a new game, should
 *   also call cancel() first). A late answer is still checked against the live game before it is
 *   played: the very same move list (ChessGame replaces it on every move, undo and reset, so a new
 *   game at the same position does not pass), the same FEN and the same ply. A stale move can never
 *   land on another position or in another game.
 * - When the engine fails (it could not load, it crashed, or a search failed for any reason other
 *   than a cancel), the status becomes 'error'; retry() throws the engine away and starts a fresh
 *   one. Errors belong to one game: a new game starts clean.
 * - `failure` tells the two kinds of trouble apart: 'load' while the computer never got ready in
 *   this game (most likely the download), 'stopped' once it had been working in this game (its
 *   engine was ready) and failed afterwards, even if a retry's fresh engine then fails to load.
 * Only the "opponent" engine is used here: its Skill Level and randomness never reach the private
 * analysis engine.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getEngine, resetEngine } from '../../engine/engineService'
import { PERSONALITIES, chooseComputerMove, type PersonalityId } from '../../engine/personalities'
import { AbortError, isAbortError } from '../../engine/types'
import { useEngineLoadProgress, useEngineStatus } from '../../engine/useEngineStatus'
import type { Color, MoveRecord } from '../../game/types'
import type { ChessGameApi } from '../../game/useChessGame'

/** 'off': no computer in this game; 'loading': "Preparando o computador…". */
export type ComputerStatus = 'off' | 'loading' | 'ready' | 'error'

/**
 * Why the computer cannot play: it never got ready in this game ('load'), or it had been working
 * and then failed ('stopped': a crash, a search that never ended, a missing or illegal move).
 */
export type ComputerFailure = 'load' | 'stopped'

/** The part of the game API the computer needs. */
export type ComputerOpponentGame = Pick<ChessGameApi, 'snapshot' | 'game' | 'moveFromNotation'>

export interface ComputerOpponentOptions {
  /** The computer's personality; null = no computer (two friends on the same device). */
  personality: PersonalityId | null
  /** The color the computer plays; null = no computer. */
  color: Color | null
  /** Changes with every new game: the engine hears "ucinewgame" and any search stops. */
  gameId: number
  /** Called right after the computer played (sounds, narration). */
  onMove?: (record: MoveRecord) => void
}

/** Loading for this long counts as slow: the screen may offer to play with a friend meanwhile. */
export const SLOW_LOADING_MS = 10_000

export interface ComputerOpponent {
  status: ComputerStatus
  /** While the status is 'error': what went wrong (see ComputerFailure). Null otherwise. */
  failure: ComputerFailure | null
  /** While loading: how much of the engine is downloaded (0..1), or null when unknown. */
  progress: number | null
  /** Loading has lasted SLOW_LOADING_MS or more (only while the status is 'loading'). */
  slowLoading: boolean
  /** It is the computer's turn and it is choosing its move (the human cannot move). */
  thinking: boolean
  /** Stops the current search at once (e.g. right before "Desfazer"). */
  cancel: () => void
  /** After an error: recreates the engine and tries again ("Tentar de novo"). */
  retry: () => void
}

/** Resolves after `ms`, or rejects with an AbortError as soon as `signal` aborts. */
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new AbortError())
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new AbortError())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export function useComputerOpponent(api: ComputerOpponentGame, options: ComputerOpponentOptions): ComputerOpponent {
  const { personality, color, gameId, onMove } = options
  const enabled = personality !== null && color !== null
  const { snapshot } = api

  // A "run" is one game, or one retry within it. Failures are remembered per run.
  const [attempt, setAttempt] = useState(0)
  const [failedRun, setFailedRun] = useState<string | null>(null)
  const run = `${gameId}:${attempt}`
  const failed = enabled && failedRun === run
  const engineStatus = useEngineStatus('opponent', enabled)
  const loadProgress = useEngineLoadProgress('opponent', enabled)
  const thinking = enabled && !failed && snapshot.result === null && snapshot.turn === color

  // The game in which the engine was seen ready: from then on, a failure in that game means the
  // computer stopped, not that it never got ready.
  const [readyGame, setReadyGame] = useState<number | null>(null)
  if (enabled && engineStatus === 'ready' && readyGame !== gameId) setReadyGame(gameId)

  const latest = useRef({ api, onMove })
  useLayoutEffect(() => {
    latest.current = { api, onMove }
  })
  const searchRef = useRef<AbortController | null>(null)

  // New game (or retry): "ucinewgame", which also starts loading the engine right away. This
  // effect must stay before the search below: newGame() cancels every search already queued.
  useEffect(() => {
    if (!enabled) return
    const engine = getEngine('opponent')
    let active = true
    const fail = () => {
      if (active) setFailedRun(run)
    }
    const unsubscribe = engine.subscribeStatus((status) => {
      if (status === 'error') fail()
    })
    engine.newGame().catch((reason: unknown) => {
      if (!isAbortError(reason)) fail()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [enabled, run])

  // The computer's turn: think, then play on the very same position.
  useEffect(() => {
    if (!thinking || personality === null) return
    const controller = new AbortController()
    const { signal } = controller
    searchRef.current = controller
    const fen = snapshot.fen
    const ply = snapshot.history.length
    // The move list of this very game: replaced by every move, undo and reset (even a new game
    // that starts at the same position, which FEN and ply alone cannot tell apart).
    const moves = latest.current.api.game.history()
    const profile = PERSONALITIES[personality]
    const engine = getEngine('opponent')
    Promise.all([chooseComputerMove(engine, fen, profile, { signal }), delay(profile.minThinkMs, signal)]).then(
      ([move]) => {
        if (signal.aborted) return
        const { api: current, onMove: notify } = latest.current
        const live = current.game.history()
        if (live !== moves || live.length !== ply || current.game.fen() !== fen) return
        // No answer, or an illegal one, while the game goes on: treat it like a broken engine
        // rather than "thinking" forever.
        const record = move === null ? null : current.moveFromNotation(move)
        if (record) notify?.(record)
        else setFailedRun(run)
      },
      (reason: unknown) => {
        if (!signal.aborted && !isAbortError(reason)) setFailedRun(run)
      },
    )
    return () => {
      controller.abort()
      if (searchRef.current === controller) searchRef.current = null
    }
  }, [thinking, personality, snapshot, run])

  const cancel = useCallback(() => searchRef.current?.abort(), [])

  const retry = useCallback(() => {
    searchRef.current?.abort()
    resetEngine('opponent')
    setFailedRun(null)
    setAttempt((count) => count + 1)
  }, [])

  const status: ComputerStatus = !enabled
    ? 'off'
    : failed
      ? 'error'
      : engineStatus === 'ready'
        ? 'ready'
        : 'loading'

  // "Slow" is about this run's loading: a retry or a new game starts counting again.
  const loading = status === 'loading'
  const [slowRun, setSlowRun] = useState<string | null>(null)
  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setSlowRun(run), SLOW_LOADING_MS)
    return () => window.clearTimeout(timer)
  }, [loading, run])

  return {
    status,
    failure: failed ? (readyGame === gameId ? 'stopped' : 'load') : null,
    progress: loading ? loadProgress : null,
    slowLoading: loading && slowRun === run,
    thinking,
    cancel,
    retry,
  }
}
