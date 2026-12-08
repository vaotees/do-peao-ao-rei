import { useCallback, useEffect, useMemo, useState } from 'react'
import { applyTheme, usePreferences } from './app/preferences'
import { navigate, useHashLocation, type RouteName } from './app/router'
import { TopBar } from './app/TopBar'
import { parseGameConfig, serializeGameConfig, type GameConfig } from './game/config'
import { GameScreen } from './ui/screens/GameScreen'
import './app/App.css'

export default function App() {
  const { route, query } = useHashLocation()
  const { preferences } = usePreferences()

  // Keeps <html data-theme> in sync (first load, and changes made in another tab).
  useEffect(() => applyTheme(preferences.theme), [preferences.theme])

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true" />
      <TopBar />
      <main className="app-main">
        <Screen route={route} query={query} />
      </main>
    </div>
  )
}

function Screen({ route, query }: { route: RouteName; query: string }) {
  // Until stage 4's home screen exists, "#/" (the wordmark's link) shows the game being played
  // with its own configuration, so a tap on the wordmark never ends it. Opening "#/" first is
  // still a game between friends (an empty query).
  const [playQuery, setPlayQuery] = useState(query)
  if (route === 'play' && query !== playQuery) setPlayQuery(query)
  switch (route) {
    case 'home': // Stage 4: the home screen ("Aprenda xadrez jogando.") replaces the game here.
      return <PlayScreen query={playQuery} />
    case 'play':
      return <PlayScreen query={query} />
  }
}

/**
 * The game, configured by the URL ("#/jogar?contra=computador&nivel=calmo&cor=brancas"). A game
 * started from the screen with another configuration replaces the URL, so a reload keeps it.
 */
function PlayScreen({ query }: { query: string }) {
  const config = useMemo(() => parseGameConfig(query), [query])
  const keepInUrl = useCallback(
    (next: GameConfig) => navigate('play', serializeGameConfig(next), { replace: true }),
    [],
  )
  return <GameScreen config={config} onConfigChange={keepInUrl} />
}
