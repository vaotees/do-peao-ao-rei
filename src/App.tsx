import { useEffect } from 'react'
import { applyTheme, usePreferences } from './app/preferences'
import { useHashRoute, type RouteName } from './app/router'
import { TopBar } from './app/TopBar'
import { GameScreen } from './ui/screens/GameScreen'
import './app/App.css'

export default function App() {
  const route = useHashRoute()
  const { preferences } = usePreferences()

  // Keeps <html data-theme> in sync (first load, and changes made in another tab).
  useEffect(() => applyTheme(preferences.theme), [preferences.theme])

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true" />
      <TopBar />
      <main className="app-main">
        <Screen route={route} />
      </main>
    </div>
  )
}

function Screen({ route }: { route: RouteName }) {
  switch (route) {
    case 'home': // Stage 4: the home screen ("Aprenda xadrez jogando.") replaces the game here.
    case 'play':
      return <GameScreen />
  }
}
