/**
 * The game the app keeps alive across screens. '#/jogar' shows it; while another screen shows,
 * the game screen stays mounted but hidden, so leaving it (the wordmark, the browser's Back, any
 * link) never ends it: the position, the moves, the computer, the mentor and the hot-seat state
 * all wait for the player to come back.
 *
 * Which game '#/jogar?…' shows (playRouteAction):
 * - no game yet: a new one with the URL's configuration (a direct link, a reload);
 * - the URL's configuration is the game's: that game, as it was left;
 * - another configuration while coming from another screen with a game in progress (the
 *   browser's Back to an older '#/jogar?…'): the game in progress stays and the URL is put
 *   right (replaced), because navigation never destroys a game in progress;
 * - otherwise (the URL changed by hand on the game screen, or nothing in progress to lose): a
 *   new game with the URL's configuration, as on a fresh load.
 * The setup screen always starts a NEW game (startNew), even with the same configuration, and
 * replaces its own history entry, so Back from the game goes to the screen before the setup.
 * With a game in progress when it opens, it says the current game will end (setupEndsGame).
 */
import { useCallback, useEffect, useState } from 'react'
import {
  parseGameConfig,
  sameGameConfig,
  serializeGameConfig,
  type ComputerGameConfig,
  type GameConfig,
} from '../game/config'
import type { PrivateSetupDone } from '../ui/setup/SetupScreen'
import { navigate, type RouteName } from './router'

export interface HostedGame {
  /** A new value for every game started on the setup screen: the game screen mounts anew. */
  key: number
  config: GameConfig
  /** Two friends went through the private setup on the setup screen (for this game only). */
  privateSetup: PrivateSetupDone | null
}

/** What the play route does with the URL's configuration. */
export type PlayRouteAction = 'create' | 'keep' | 'follow' | 'correct-url'

export function playRouteAction(
  game: GameConfig | null,
  urlConfig: GameConfig,
  fromAnotherScreen: boolean,
  inProgress: boolean,
): PlayRouteAction {
  if (game === null) return 'create'
  if (sameGameConfig(game, urlConfig)) return 'keep'
  return fromAnotherScreen && inProgress ? 'correct-url' : 'follow'
}

export interface GameHost {
  /** The game kept alive (null until one is started). */
  game: HostedGame | null
  /** The home screen offers "Continuar partida" (decided when the home screen opens). */
  resumable: boolean
  /**
   * The setup screen's "Começar a partida" ends a game in progress, and says so (decided when the
   * setup screen opens, so its text never changes under the player).
   */
  setupEndsGame: boolean
  /** The last computer game of this session (the setup screen preselects it). */
  lastComputer: ComputerGameConfig | null
  /** Back to the game being played. */
  resume: () => void
  /** The setup screen's "Começar a partida": a new game, replacing the one in progress. */
  startNew: (config: GameConfig, privateSetup?: PrivateSetupDone) => void
  /** The game screen started a game with another configuration: keep it in the URL. */
  changeConfig: (config: GameConfig) => void
  /** The game screen reports whether a game is being played (started and not over). */
  setInProgress: (inProgress: boolean) => void
}

export function useGameHost(route: RouteName, query: string): GameHost {
  const [game, setGame] = useState<HostedGame | null>(() =>
    route === 'play' ? { key: 1, config: parseGameConfig(query), privateSetup: null } : null,
  )
  const [inProgress, setInProgress] = useState(false)
  const [resumable, setResumable] = useState(false)
  const [setupEndsGame, setSetupEndsGame] = useState(false)
  const [lastComputer, setLastComputer] = useState<ComputerGameConfig | null>(null)

  // Each new location is looked at once (adjusting state while rendering, no extra commit).
  const [seen, setSeen] = useState({ route, query })
  if (seen.route !== route || seen.query !== query) {
    setSeen({ route, query })
    // Decided when the home screen opens, so its buttons never change under a finger (the
    // computer may still finish the game meanwhile; "Continuar partida" then shows the end).
    if (route === 'home') setResumable(game !== null && inProgress)
    if (route === 'setup') setSetupEndsGame(game !== null && inProgress)
    if (route === 'play') {
      const urlConfig = parseGameConfig(query)
      const action = playRouteAction(game?.config ?? null, urlConfig, seen.route !== 'play', inProgress)
      if (action === 'create') setGame({ key: 1, config: urlConfig, privateSetup: null })
      if (action === 'follow' && game) setGame({ ...game, config: urlConfig, privateSetup: null })
    }
  }

  if (game?.config.opponent === 'computer' && (lastComputer === null || !sameGameConfig(lastComputer, game.config))) {
    setLastComputer(game.config)
  }

  // The URL shows another configuration than the game kept on the play route: put it right.
  const gameConfig = game?.config ?? null
  useEffect(() => {
    if (route !== 'play' || gameConfig === null) return
    if (!sameGameConfig(parseGameConfig(query), gameConfig)) {
      navigate('play', serializeGameConfig(gameConfig), { replace: true })
    }
  }, [route, query, gameConfig])

  const resume = useCallback(() => {
    if (gameConfig) navigate('play', serializeGameConfig(gameConfig))
  }, [gameConfig])

  const startNew = useCallback((config: GameConfig, privateSetup?: PrivateSetupDone) => {
    setGame((current) => ({ key: (current?.key ?? 0) + 1, config, privateSetup: privateSetup ?? null }))
    setInProgress(false)
    navigate('play', serializeGameConfig(config), { replace: true })
  }, [])

  const changeConfig = useCallback((config: GameConfig) => {
    setGame((current) => (current ? { ...current, config, privateSetup: null } : current))
    navigate('play', serializeGameConfig(config), { replace: true })
  }, [])

  return { game, resumable, setupEndsGame, lastComputer, resume, startNew, changeConfig, setInProgress }
}
