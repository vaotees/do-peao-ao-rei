/**
 * Minimal top bar, on every screen: the app's name, "Do Peão ao Rei" (back to the home
 * screen), the sound switch and the theme toggle. Like the theme button, the sound button names
 * what it does ("Desligar sons" / "Ligar sons") and its icon shows the sound as it is now.
 */
import { useSoundToggle } from '../audio/useSoundPreference'
import { IconButton } from '../ui/components/IconButton'
import { PieceGlyph } from '../ui/pieces/PieceGlyph'
import { usePreferences } from './preferences'
import { hrefFor } from './router'
import { withViewTransition } from './viewTransition'
import './TopBar.css'

export function TopBar() {
  const { preferences, toggleTheme } = usePreferences()
  const { soundOn, toggleSound } = useSoundToggle()
  const isNight = preferences.theme === 'night'
  return (
    <header className="topbar">
      <a className="topbar-brand" href={hrefFor('home')}>
        <span className="topbar-mark" aria-hidden="true">
          <PieceGlyph type="n" color="w" />
        </span>
        <span className="topbar-wordmark">Do Peão ao Rei</span>
      </a>
      <div className="topbar-actions">
        <IconButton
          icon={soundOn ? 'sound-on' : 'sound-off'}
          label={soundOn ? 'Desligar sons' : 'Ligar sons'}
          variant="ghost"
          onClick={toggleSound}
        />
        <IconButton
          icon={isNight ? 'sun' : 'moon'}
          label={isNight ? 'Mudar para o tema Claro' : 'Mudar para o tema Noite'}
          variant="ghost"
          onClick={() => withViewTransition(toggleTheme)}
        />
      </div>
    </header>
  )
}
