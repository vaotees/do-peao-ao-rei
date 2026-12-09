/**
 * The app shell: the top bar and the screen of the current route (see app/router.ts).
 *   '#/'              HomeScreen ("Continuar partida" when a game is in progress)
 *   '#/nova-partida'  SetupScreen (two steps; "Começar a partida" starts a new game and, with a
 *                     game in progress, says next to it that the current one will end)
 *   '#/jogar?…'       GameScreen, configured by the query
 *   '#/pecas'         PiecesGuideScreen ("Como as peças andam")
 *   '#/sobre'         AboutScreen
 * Once a game exists it stays mounted, hidden while another screen shows (app/useGameHost.ts),
 * so navigation never ends it. Every screen is a direct child of <main>, as the screens expect.
 * On each route change the document title follows and the focus moves to the new screen's h1
 * (the game: its own entry point, the board or what covers it). The sound preference (the top
 * bar's switch) reaches the game's sounds here, and any gesture unlocks audio.
 */
import { useCallback, useEffect, useRef } from 'react'
import { applyTheme, usePreferences } from './app/preferences'
import { focusScreenHeading, useRouteFocus, useRouteTitle } from './app/routeChrome'
import { navigate, navigateBack, useHashLocation, type RouteName } from './app/router'
import { TopBar } from './app/TopBar'
import { useGameHost } from './app/useGameHost'
import { useSoundPreference } from './audio/useSoundPreference'
import { AboutScreen } from './ui/screens/AboutScreen'
import { GameScreen, type GameScreenHandle } from './ui/screens/GameScreen'
import { HomeScreen } from './ui/screens/HomeScreen'
import { PiecesGuideScreen } from './ui/screens/PiecesGuideScreen'
import { SetupScreen } from './ui/setup/SetupScreen'
import './app/App.css'

// "Voltar" (setup step 1, the guide, Sobre): a step back to the home screen when the app came
// from it, so the browser's Back never opens the screen just left again (router.ts).
const backHome = () => navigateBack('home')
const goToSetup = () => navigate('setup')
const goToGuide = () => navigate('guide')
const goToAbout = () => navigate('about')

export default function App() {
  const { route, query } = useHashLocation()
  const { preferences } = usePreferences()
  const host = useGameHost(route, query)
  const mainRef = useRef<HTMLElement>(null)
  const gameRef = useRef<GameScreenHandle>(null)

  // Keeps <html data-theme> in sync (first load, and changes made in another tab).
  useEffect(() => applyTheme(preferences.theme), [preferences.theme])
  useSoundPreference()

  useRouteTitle(route)
  const focusScreen = useCallback((next: RouteName) => {
    if (next === 'play') gameRef.current?.focusEntry()
    else focusScreenHeading(mainRef.current)
  }, [])
  useRouteFocus(route, focusScreen)

  return (
    <div className="app">
      <div className="ambient" aria-hidden="true" />
      <TopBar />
      <main ref={mainRef} className="app-main">
        {route === 'home' && (
          <HomeScreen
            onStart={goToSetup}
            onContinue={host.resumable ? host.resume : undefined}
            onOpenGuide={goToGuide}
            onOpenAbout={goToAbout}
          />
        )}
        {route === 'setup' && (
          <SetupScreen
            initialComputer={host.lastComputer ?? undefined}
            endsCurrentGame={host.setupEndsGame}
            onBack={backHome}
            onStart={host.startNew}
          />
        )}
        {route === 'guide' && <PiecesGuideScreen onBack={backHome} onStart={goToSetup} />}
        {route === 'about' && <AboutScreen onBack={backHome} />}
        {host.game && (
          <GameScreen
            key={host.game.key}
            ref={gameRef}
            config={host.game.config}
            onConfigChange={host.changeConfig}
            privateSetupDone={host.game.privateSetup}
            onProgressChange={host.setInProgress}
            hidden={route !== 'play'}
          />
        )}
      </main>
    </div>
  )
}
